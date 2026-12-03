const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
require("dotenv").config();
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createDatabase } = require("./db");
const {
    GeminiConfigurationError,
    GeminiRequestError,
    generateWebAnswer
} = require("./gemini");
const {
    ResourceSearchError,
    SUBJECT_LABELS,
    searchWikipedia
} = require("./resources");

const SESSION_COOKIE = "studymate_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const STATIC_DIRECTORY = __dirname;
const RESTRICTED_STATIC_PATHS = new Set([
    "/db.js",
    "/gemini.js",
    "/gemini.test.js",
    "/package-lock.json",
    "/package.json",
    "/resources.js",
    "/resources.test.js",
    "/server.js",
    "/server.test.js"
]);

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function readSessionToken(req) {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) {
        return null;
    }

    const cookiePrefix = `${SESSION_COOKIE}=`;
    const sessionCookie = cookieHeader
        .split(";")
        .map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith(cookiePrefix));

    return sessionCookie ? sessionCookie.slice(cookiePrefix.length) : null;
}

function createSessionToken() {
    return crypto.randomBytes(32).toString("base64url");
}

function setSessionCookie(res, token) {
    res.cookie(SESSION_COOKIE, token, {
        httpOnly: true,
        maxAge: SESSION_DURATION_MS,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production"
    });
}

function getCurrentUser(db, req) {
    const token = readSessionToken(req);
    if (!token) {
        return null;
    }

    const user = db.prepare(`
        SELECT users.id, users.full_name AS fullName, users.email
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashToken(token), Date.now());

    return user || null;
}

function requireAuthentication(db) {
    return (req, res, next) => {
        const user = getCurrentUser(db, req);
        if (!user) {
            return res.status(401).json({ error: "Authentication required." });
        }
        req.authenticatedUser = user;
        return next();
    };
}

function isValidStudyTime(value) {
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        return false;
    }
    return true;
}

function createApp({
    db,
    chatService = generateWebAnswer,
    resourceSearchService = searchWikipedia
} = {}) {
    if (!db) {
        throw new TypeError("createApp requires an initialized SQLite database.");
    }

    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "20kb" }));
    const chatRateLimit = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 20,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        handler: (req, res) => res.status(429).json({
            error: "Too many questions. Please wait a few minutes and try again."
        })
    });

    app.get("/api/health", (req, res) => {
        db.prepare("SELECT 1").get();
        res.json({ status: "ok" });
    });

    app.post("/api/auth/register", async (req, res) => {
        const body = req.body || {};
        const fullName = typeof body.fullName === "string"
            ? body.fullName.trim()
            : "";
        const email = typeof body.email === "string"
            ? body.email.trim().toLowerCase()
            : "";
        const password = typeof body.password === "string"
            ? body.password
            : "";

        if (!fullName || fullName.length > 100) {
            return res.status(400).json({
                error: "Enter a name between 1 and 100 characters."
            });
        }

        if (
            email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            return res.status(400).json({ error: "Enter a valid email address." });
        }

        if (
            password.length < 8 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                error: "Password must be at least 8 characters and no more than 72 bytes."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const userId = crypto.randomUUID();
        const token = createSessionToken();
        const expiresAt = Date.now() + SESSION_DURATION_MS;

        try {
            db.transaction(() => {
                db.prepare(`
                    INSERT INTO users (id, full_name, email, password_hash)
                    VALUES (?, ?, ?, ?)
                `).run(userId, fullName, email, passwordHash);
                db.prepare("DELETE FROM sessions WHERE expires_at <= ?")
                    .run(Date.now());
                db.prepare(`
                    INSERT INTO sessions (token_hash, user_id, expires_at)
                    VALUES (?, ?, ?)
                `).run(hashToken(token), userId, expiresAt);
            })();
        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    error: "An account with that email already exists."
                });
            }
            throw error;
        }

        setSessionCookie(res, token);
        return res.status(201).json({
            user: { id: userId, fullName, email }
        });
    });

    app.post("/api/auth/login", async (req, res) => {
        const body = req.body || {};
        const email = typeof body.email === "string"
            ? body.email.trim().toLowerCase()
            : "";
        const password = typeof body.password === "string"
            ? body.password
            : "";

        const user = db.prepare(`
            SELECT id, full_name AS fullName, email, password_hash AS passwordHash
            FROM users
            WHERE email = ?
        `).get(email);

        if (
            !user ||
            Buffer.byteLength(password, "utf8") > 72 ||
            !(await bcrypt.compare(password, user.passwordHash))
        ) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const token = createSessionToken();
        db.prepare("DELETE FROM sessions WHERE expires_at <= ?")
            .run(Date.now());
        db.prepare(`
            INSERT INTO sessions (token_hash, user_id, expires_at)
            VALUES (?, ?, ?)
        `).run(hashToken(token), user.id, Date.now() + SESSION_DURATION_MS);

        setSessionCookie(res, token);
        return res.json({
            user: { id: user.id, fullName: user.fullName, email: user.email }
        });
    });

    app.post("/api/auth/logout", (req, res) => {
        const token = readSessionToken(req);
        if (token) {
            db.prepare("DELETE FROM sessions WHERE token_hash = ?")
                .run(hashToken(token));
        }

        res.clearCookie(SESSION_COOKIE, {
            httpOnly: true,
            path: "/",
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production"
        });
        return res.sendStatus(204);
    });

    app.get("/api/auth/me", (req, res) => {
        const user = getCurrentUser(db, req);
        if (!user) {
            return res.status(401).json({ error: "Authentication required." });
        }
        return res.json({ user });
    });

    const requireUser = requireAuthentication(db);

    app.get("/api/study/tasks", requireUser, (req, res) => {
        const tasks = db.prepare(`
            SELECT id, subject, task, study_time AS studyTime,
                   completed, created_at AS createdAt
            FROM study_tasks
            WHERE user_id = ?
            ORDER BY created_at DESC, rowid DESC
        `).all(req.authenticatedUser.id).map((task) => ({
            ...task,
            completed: Boolean(task.completed)
        }));
        return res.json({ tasks });
    });

    app.post("/api/study/tasks", requireUser, (req, res) => {
        const body = req.body || {};
        const subject = typeof body.subject === "string"
            ? body.subject.trim()
            : "";
        const task = typeof body.task === "string"
            ? body.task.trim()
            : "";
        const studyTime = body.studyTime;

        if (!subject || subject.length > 100 || !task || task.length > 500) {
            return res.status(400).json({
                error: "Enter a subject and study topic within the allowed lengths."
            });
        }
        if (!isValidStudyTime(studyTime)) {
            return res.status(400).json({ error: "Enter a valid study time." });
        }

        const id = crypto.randomUUID();
        db.prepare(`
            INSERT INTO study_tasks (id, user_id, subject, task, study_time)
            VALUES (?, ?, ?, ?, ?)
        `).run(id, req.authenticatedUser.id, subject, task, studyTime);

        const createdTask = db.prepare(`
            SELECT id, subject, task, study_time AS studyTime,
                   completed, created_at AS createdAt
            FROM study_tasks
            WHERE id = ? AND user_id = ?
        `).get(id, req.authenticatedUser.id);
        return res.status(201).json({
            task: { ...createdTask, completed: Boolean(createdTask.completed) }
        });
    });

    app.patch("/api/study/tasks/:id", requireUser, (req, res) => {
        if (typeof req.body?.completed !== "boolean") {
            return res.status(400).json({
                error: "Completed must be true or false."
            });
        }

        const result = db.prepare(`
            UPDATE study_tasks
            SET completed = ?
            WHERE id = ? AND user_id = ?
        `).run(
            Number(req.body.completed),
            req.params.id,
            req.authenticatedUser.id
        );
        if (result.changes === 0) {
            return res.status(404).json({ error: "Study task not found." });
        }

        const task = db.prepare(`
            SELECT id, subject, task, study_time AS studyTime,
                   completed, created_at AS createdAt
            FROM study_tasks
            WHERE id = ? AND user_id = ?
        `).get(req.params.id, req.authenticatedUser.id);
        return res.json({ task: { ...task, completed: Boolean(task.completed) } });
    });

    app.get("/api/dashboard/metrics", requireUser, (req, res) => {
        const userId = req.authenticatedUser.id;
        const taskMetrics = db.prepare(`
            SELECT
                COUNT(*) AS totalTasks,
                COALESCE(SUM(completed), 0) AS completedTasks,
                COALESCE(SUM(
                    CAST(substr(study_time, 1, 2) AS INTEGER) * 60 +
                    CAST(substr(study_time, 4, 2) AS INTEGER)
                ), 0) AS plannedStudyMinutes
            FROM study_tasks
            WHERE user_id = ?
        `).get(userId);
        const completedStudySeconds = db.prepare(`
            SELECT COALESCE(SUM(duration_seconds), 0) AS totalSeconds
            FROM study_sessions
            WHERE user_id = ? AND stopped_at IS NOT NULL
        `).get(userId).totalSeconds;
        const activeSession = db.prepare(`
            SELECT started_at AS startedAt
            FROM study_sessions
            WHERE user_id = ? AND stopped_at IS NULL
        `).get(userId);
        const activeSeconds = activeSession
            ? Math.max(0, Math.floor((Date.now() - activeSession.startedAt) / 1000))
            : 0;
        const quizStats = db.prepare(`
            SELECT COUNT(*) AS count,
                   COALESCE(AVG(score * 100.0 / total_questions), 0) AS averageScore
            FROM quiz_completions
            WHERE user_id = ?
        `).get(userId);
        const subjectProgress = db.prepare(`
            SELECT subject,
                   COUNT(*) AS totalTasks,
                   COALESCE(SUM(completed), 0) AS completedTasks
            FROM study_tasks
            WHERE user_id = ?
            GROUP BY subject
            ORDER BY subject COLLATE NOCASE
        `).all(userId);

        return res.json({
            subjects: Object.keys(SUBJECT_LABELS).length,
            quizzesCompleted: quizStats.count,
            quizAverageScore: quizStats.averageScore,
            plannedStudyMinutes: taskMetrics.plannedStudyMinutes,
            actualStudySeconds: completedStudySeconds + activeSeconds,
            completedTasks: taskMetrics.completedTasks,
            totalTasks: taskMetrics.totalTasks,
            subjectProgress
        });
    });

    app.get("/api/study/sessions/active", requireUser, (req, res) => {
        const session = db.prepare(`
            SELECT id, task_id AS taskId, started_at AS startedAt
            FROM study_sessions
            WHERE user_id = ? AND stopped_at IS NULL
        `).get(req.authenticatedUser.id);
        return res.json({ session: session || null });
    });

    app.post("/api/study/sessions", requireUser, (req, res) => {
        const taskId = typeof req.body?.taskId === "string"
            ? req.body.taskId
            : "";
        if (!taskId) {
            return res.status(400).json({ error: "Choose a study task." });
        }

        const task = db.prepare(`
            SELECT id
            FROM study_tasks
            WHERE id = ? AND user_id = ?
        `).get(taskId, req.authenticatedUser.id);
        if (!task) {
            return res.status(404).json({ error: "Study task not found." });
        }

        const activeSession = db.prepare(`
            SELECT id
            FROM study_sessions
            WHERE user_id = ? AND stopped_at IS NULL
        `).get(req.authenticatedUser.id);
        if (activeSession) {
            return res.status(409).json({
                error: "Stop your current study session before starting another."
            });
        }

        const id = crypto.randomUUID();
        const startedAt = Date.now();
        try {
            db.prepare(`
                INSERT INTO study_sessions (id, user_id, task_id, started_at)
                VALUES (?, ?, ?, ?)
            `).run(id, req.authenticatedUser.id, taskId, startedAt);
        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({
                    error: "Stop your current study session before starting another."
                });
            }
            throw error;
        }

        return res.status(201).json({
            session: { id, taskId, startedAt }
        });
    });

    app.post("/api/study/sessions/:id/stop", requireUser, (req, res) => {
        const session = db.prepare(`
            SELECT id, task_id AS taskId, started_at AS startedAt, stopped_at AS stoppedAt
            FROM study_sessions
            WHERE id = ? AND user_id = ?
        `).get(req.params.id, req.authenticatedUser.id);
        if (!session) {
            return res.status(404).json({ error: "Study session not found." });
        }
        if (session.stoppedAt !== null) {
            return res.status(409).json({ error: "Study session is already stopped." });
        }

        const stoppedAt = Date.now();
        const durationSeconds = Math.max(
            0,
            Math.floor((stoppedAt - session.startedAt) / 1000)
        );
        const stopResult = db.prepare(`
            UPDATE study_sessions
            SET stopped_at = ?, duration_seconds = ?
            WHERE id = ? AND user_id = ? AND stopped_at IS NULL
        `).run(stoppedAt, durationSeconds, session.id, req.authenticatedUser.id);
        if (stopResult.changes === 0) {
            return res.status(409).json({ error: "Study session is already stopped." });
        }

        return res.json({
            session: {
                id: session.id,
                taskId: session.taskId,
                startedAt: session.startedAt,
                stoppedAt,
                durationSeconds
            }
        });
    });

    app.post("/api/quizzes/completions", requireUser, (req, res) => {
        const { attemptKey, quizId, score, totalQuestions } = req.body || {};
        if (
            typeof attemptKey !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptKey) ||
            quizId !== "math" ||
            !Number.isSafeInteger(score) ||
            !Number.isSafeInteger(totalQuestions) ||
            score < 0 ||
            totalQuestions < 1 ||
            totalQuestions > 100 ||
            score > totalQuestions
        ) {
            return res.status(400).json({ error: "Enter a valid completed quiz result." });
        }

        const id = crypto.randomUUID();
        db.prepare(`
            INSERT OR IGNORE INTO quiz_completions
                (id, user_id, attempt_key, quiz_id, score, total_questions, completed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
            id,
            req.authenticatedUser.id,
            attemptKey,
            quizId,
            score,
            totalQuestions,
            Date.now()
        );
        const completion = db.prepare(`
            SELECT id, quiz_id AS quizId, score, total_questions AS totalQuestions,
                   completed_at AS completedAt
            FROM quiz_completions
            WHERE user_id = ? AND attempt_key = ?
        `).get(req.authenticatedUser.id, attemptKey);
        return res.status(201).json({ completion });
    });

    app.get("/api/resources/search", requireUser, async (req, res) => {
        const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
        const subject = typeof req.query.subject === "string"
            ? req.query.subject
            : "";
        if (!query || query.length > 100) {
            return res.status(400).json({
                error: "Enter a search term between 1 and 100 characters."
            });
        }
        if (!Object.hasOwn(SUBJECT_LABELS, subject)) {
            return res.status(400).json({ error: "Choose a valid subject." });
        }

        try {
            const results = await resourceSearchService(query, subject);
            return res.json({ results });
        } catch (error) {
            if (error instanceof ResourceSearchError) {
                console.error("Resource search failed:", error.message);
                return res.status(502).json({
                    error: "Resource search is unavailable. Please try again."
                });
            }
            console.error("Resource search failed:", error);
            return res.status(500).json({ error: "Unable to search resources." });
        }
    });

    app.get("/api/resources", requireUser, (req, res) => {
        const subject = req.query.subject;
        if (
            subject !== undefined &&
            (typeof subject !== "string" || !Object.hasOwn(SUBJECT_LABELS, subject))
        ) {
            return res.status(400).json({ error: "Choose a valid subject." });
        }

        const resources = subject
            ? db.prepare(`
                SELECT id, subject, title, url, created_at AS createdAt
                FROM saved_resources
                WHERE user_id = ? AND subject = ?
                ORDER BY created_at DESC, rowid DESC
            `).all(req.authenticatedUser.id, subject)
            : db.prepare(`
                SELECT id, subject, title, url, created_at AS createdAt
                FROM saved_resources
                WHERE user_id = ?
                ORDER BY created_at DESC, rowid DESC
            `).all(req.authenticatedUser.id);
        return res.json({ resources });
    });

    app.post("/api/resources", requireUser, (req, res) => {
        const body = req.body || {};
        const subject = typeof body.subject === "string" ? body.subject : "";
        const title = typeof body.title === "string" ? body.title.trim() : "";
        const rawUrl = typeof body.url === "string" ? body.url.trim() : "";

        if (!Object.hasOwn(SUBJECT_LABELS, subject)) {
            return res.status(400).json({ error: "Choose a valid subject." });
        }
        if (!title || title.length > 200) {
            return res.status(400).json({
                error: "Enter a resource title under 200 characters."
            });
        }
        if (rawUrl.length > 2048) {
            return res.status(400).json({ error: "The resource URL is too long." });
        }

        let url;
        try {
            url = new URL(rawUrl);
        } catch {
            return res.status(400).json({ error: "Enter a valid HTTPS URL." });
        }
        if (
            url.protocol !== "https:" ||
            !url.hostname ||
            url.username ||
            url.password
        ) {
            return res.status(400).json({ error: "Enter a valid HTTPS URL." });
        }

        const id = crypto.randomUUID();
        const insert = db.prepare(`
            INSERT INTO saved_resources (id, user_id, subject, title, url)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id, url) DO NOTHING
        `).run(id, req.authenticatedUser.id, subject, title, url.href);
        const resource = db.prepare(`
            SELECT id, subject, title, url, created_at AS createdAt
            FROM saved_resources
            WHERE user_id = ? AND url = ?
        `).get(req.authenticatedUser.id, url.href);
        return res.status(insert.changes ? 201 : 200).json({ resource });
    });

    app.delete("/api/resources/:id", requireUser, (req, res) => {
        const result = db.prepare(`
            DELETE FROM saved_resources
            WHERE id = ? AND user_id = ?
        `).run(req.params.id, req.authenticatedUser.id);
        if (result.changes === 0) {
            return res.status(404).json({ error: "Saved resource not found." });
        }
        return res.sendStatus(204);
    });

    app.post("/api/chat", chatRateLimit, async (req, res) => {
        const body = req.body || {};
        const message = typeof body.message === "string"
            ? body.message.trim()
            : "";

        if (!message || message.length > 2000) {
            return res.status(400).json({
                error: "Enter a question between 1 and 2,000 characters."
            });
        }

        try {
            const result = await chatService(message);
            return res.json(result);
        } catch (error) {
            if (error instanceof GeminiConfigurationError) {
                return res.status(503).json({ error: error.message });
            }
            if (error instanceof GeminiRequestError) {
                console.error("Gemini request failed:", error.message);
                return res.status(error.statusCode).json({
                    error: error.statusCode === 504
                        ? "The answer took too long. Please try again."
                        : "The web answer service is unavailable. Please try again."
                });
            }
            console.error("Chat service failed:", error);
            return res.status(500).json({ error: "Unable to answer this question." });
        }
    });

    app.use("/api", (req, res) => {
        res.status(404).json({ error: "API endpoint not found." });
    });

    const staticFiles = express.static(STATIC_DIRECTORY, {
        dotfiles: "deny",
        index: "index.html"
    });
    app.use((req, res, next) => {
        if (
            req.path.startsWith("/node_modules/") ||
            RESTRICTED_STATIC_PATHS.has(req.path)
        ) {
            return res.sendStatus(404);
        }
        return staticFiles(req, res, next);
    });

    app.use((error, req, res, next) => {
        if (res.headersSent) {
            return next(error);
        }

        console.error(error);
        const status = Number.isInteger(error.status) ? error.status : 500;
        return res.status(status).json({
            error: status === 400
                ? "Invalid request body."
                : "Internal server error."
        });
    });

    return app;
}

if (require.main === module) {
    const databasePath = process.env.DATABASE_PATH ||
        path.join(os.homedir(), ".studymate-ai", "studymate.sqlite");
    const port = Number(process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("PORT must be a valid TCP port.");
    }

    const db = createDatabase(databasePath);
    const host = process.env.HOST || "127.0.0.1";
    const server = createApp({ db }).listen(port, host, () => {
        console.log(`StudyMate AI is running at http://localhost:${port}`);
        console.log(`SQLite database: ${databasePath}`);
    });

    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.on(signal, () => {
            server.close(() => {
                db.close();
                process.exit(0);
            });
        });
    }
}

module.exports = { createApp };
