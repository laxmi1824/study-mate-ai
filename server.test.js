const assert = require("node:assert/strict");
const { once } = require("node:events");
const test = require("node:test");
const { createDatabase } = require("./db");
const { createApp } = require("./server");

test("authentication API registers, authenticates, and ends user sessions", async () => {
    const db = createDatabase(":memory:");
    const server = createApp({ db }).listen(0);
    await once(server, "listening");
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
        const healthResponse = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthResponse.status, 200);
        assert.deepEqual(await healthResponse.json(), { status: "ok" });

        const invalidResponse = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Ada Lovelace",
                email: "not-an-email",
                password: "a-secure-password"
            })
        });
        assert.equal(invalidResponse.status, 400);

        const registerResponse = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Ada Lovelace",
                email: "ADA@example.com",
                password: "a-secure-password"
            })
        });
        assert.equal(registerResponse.status, 201);
        const registered = await registerResponse.json();
        assert.deepEqual(registered.user, {
            id: registered.user.id,
            fullName: "Ada Lovelace",
            email: "ada@example.com"
        });

        const registerCookie = registerResponse.headers.get("set-cookie");
        assert.match(registerCookie, /HttpOnly/i);
        const storedUser = db.prepare(
            "SELECT password_hash FROM users WHERE id = ?"
        ).get(registered.user.id);
        assert.notEqual(storedUser.password_hash, "a-secure-password");

        const sessionResponse = await fetch(`${baseUrl}/api/auth/me`, {
            headers: { Cookie: registerCookie.split(";", 1)[0] }
        });
        assert.equal(sessionResponse.status, 200);
        assert.deepEqual((await sessionResponse.json()).user, registered.user);

        const duplicateResponse = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Ada Lovelace",
                email: "ada@example.com",
                password: "a-secure-password"
            })
        });
        assert.equal(duplicateResponse.status, 409);

        const failedLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: "ada@example.com",
                password: "incorrect-password"
            })
        });
        assert.equal(failedLoginResponse.status, 401);

        const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: "ADA@example.com",
                password: "a-secure-password"
            })
        });
        assert.equal(loginResponse.status, 200);
        const loginCookie = loginResponse.headers.get("set-cookie");
        assert.ok(loginCookie);

        const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST",
            headers: { Cookie: loginCookie.split(";", 1)[0] }
        });
        assert.equal(logoutResponse.status, 204);

        const expiredSessionResponse = await fetch(`${baseUrl}/api/auth/me`, {
            headers: { Cookie: loginCookie.split(";", 1)[0] }
        });
        assert.equal(expiredSessionResponse.status, 401);

        assert.equal((await fetch(`${baseUrl}/login.html`)).status, 200);
        assert.equal((await fetch(`${baseUrl}/server.js`)).status, 404);
    } finally {
        server.close();
        server.closeAllConnections();
        db.close();
    }
});

test("chat API validates questions and returns grounded answer metadata", async () => {
    const db = createDatabase(":memory:");
    const receivedQuestions = [];
    const server = createApp({
        db,
        chatService: async (question) => {
            receivedQuestions.push(question);
            return {
                answer: "A grounded explanation.",
                citations: [{ title: "Example source", url: "https://example.com" }],
                searchSuggestions: ["<a href=\"https://google.com\">Search</a>"]
            };
        }
    }).listen(0);
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        const invalidResponse = await fetch(`${baseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: "  " })
        });
        assert.equal(invalidResponse.status, 400);
        assert.deepEqual(receivedQuestions, []);

        const chatResponse = await fetch(`${baseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: "  Explain photosynthesis  " })
        });
        assert.equal(chatResponse.status, 200);
        assert.equal(receivedQuestions[0], "Explain photosynthesis");
        assert.deepEqual(await chatResponse.json(), {
            answer: "A grounded explanation.",
            citations: [{ title: "Example source", url: "https://example.com" }],
            searchSuggestions: ["<a href=\"https://google.com\">Search</a>"]
        });
    } finally {
        server.close();
        server.closeAllConnections();
        db.close();
    }
});

test("study tasks and saved resources start empty and remain account-specific", async () => {
    const db = createDatabase(":memory:");
    const searches = [];
    const server = createApp({
        db,
        resourceSearchService: async (query, subject) => {
            searches.push({ query, subject });
            return [{
                pageId: 123,
                title: "Calculus",
                url: "https://en.wikipedia.org/?curid=123",
                source: "Wikipedia"
            }];
        }
    }).listen(0);
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function register(email) {
        const response = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Study User",
                email,
                password: "a-secure-password"
            })
        });
        assert.equal(response.status, 201);
        return response.headers.get("set-cookie").split(";", 1)[0];
    }

    try {
        const firstCookie = await register("first@example.com");
        const unauthenticatedTasks = await fetch(`${baseUrl}/api/study/tasks`);
        assert.equal(unauthenticatedTasks.status, 401);

        const firstTasksResponse = await fetch(`${baseUrl}/api/study/tasks`, {
            headers: { Cookie: firstCookie }
        });
        assert.deepEqual((await firstTasksResponse.json()).tasks, []);

        const searchResponse = await fetch(
            `${baseUrl}/api/resources/search?subject=math&q=calculus`,
            { headers: { Cookie: firstCookie } }
        );
        assert.equal(searchResponse.status, 200);
        assert.deepEqual(searches, [{ query: "calculus", subject: "math" }]);
        const searchResult = (await searchResponse.json()).results[0];

        const saveResponse = await fetch(`${baseUrl}/api/resources`, {
            method: "POST",
            headers: {
                Cookie: firstCookie,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ ...searchResult, subject: "math" })
        });
        assert.equal(saveResponse.status, 201);
        const savedResource = (await saveResponse.json()).resource;

        const taskResponse = await fetch(`${baseUrl}/api/study/tasks`, {
            method: "POST",
            headers: {
                Cookie: firstCookie,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                subject: "Mathematics",
                task: "Review derivatives",
                studyTime: "14:30"
            })
        });
        assert.equal(taskResponse.status, 201);
        const task = (await taskResponse.json()).task;

        const secondCookie = await register("second@example.com");
        const secondTasks = await fetch(`${baseUrl}/api/study/tasks`, {
            headers: { Cookie: secondCookie }
        });
        assert.deepEqual((await secondTasks.json()).tasks, []);

        const secondResources = await fetch(`${baseUrl}/api/resources`, {
            headers: { Cookie: secondCookie }
        });
        assert.deepEqual((await secondResources.json()).resources, []);

        const deniedTaskUpdate = await fetch(
            `${baseUrl}/api/study/tasks/${task.id}`,
            {
                method: "PATCH",
                headers: {
                    Cookie: secondCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ completed: true })
            }
        );
        assert.equal(deniedTaskUpdate.status, 404);

        const deniedResourceDelete = await fetch(
            `${baseUrl}/api/resources/${savedResource.id}`,
            { method: "DELETE", headers: { Cookie: secondCookie } }
        );
        assert.equal(deniedResourceDelete.status, 404);

        const completeTask = await fetch(
            `${baseUrl}/api/study/tasks/${task.id}`,
            {
                method: "PATCH",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ completed: true })
            }
        );
        assert.equal((await completeTask.json()).task.completed, true);

        const invalidUrl = await fetch(`${baseUrl}/api/resources`, {
            method: "POST",
            headers: {
                Cookie: firstCookie,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                subject: "math",
                title: "Unsafe link",
                url: "javascript:alert(1)"
            })
        });
        assert.equal(invalidUrl.status, 400);
    } finally {
        server.close();
        server.closeAllConnections();
        db.close();
    }
});

test("dashboard metrics track planned time, study sessions, and completed quizzes per user", async () => {
    const db = createDatabase(":memory:");
    const server = createApp({ db }).listen(0);
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function register(email) {
        const response = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Metrics User",
                email,
                password: "a-secure-password"
            })
        });
        assert.equal(response.status, 201);
        return response.headers.get("set-cookie").split(";", 1)[0];
    }

    async function addTask(cookie) {
        const response = await fetch(`${baseUrl}/api/study/tasks`, {
            method: "POST",
            headers: {
                Cookie: cookie,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                subject: "Mathematics",
                task: "Review algebra",
                studyTime: "01:30"
            })
        });
        assert.equal(response.status, 201);
        return (await response.json()).task;
    }

    try {
        const firstCookie = await register("metrics-first@example.com");
        const secondCookie = await register("metrics-second@example.com");
        const task = await addTask(firstCookie);

        const unauthenticatedMetrics = await fetch(
            `${baseUrl}/api/dashboard/metrics`
        );
        assert.equal(unauthenticatedMetrics.status, 401);

        const initialMetricsResponse = await fetch(
            `${baseUrl}/api/dashboard/metrics`,
            { headers: { Cookie: firstCookie } }
        );
        assert.deepEqual(await initialMetricsResponse.json(), {
            subjects: 6,
            quizzesCompleted: 0,
            quizAverageScore: 0,
            plannedStudyMinutes: 90,
            actualStudySeconds: 0,
            completedTasks: 0,
            totalTasks: 1,
            subjectProgress: [{
                subject: "Mathematics",
                totalTasks: 1,
                completedTasks: 0
            }]
        });

        const startResponse = await fetch(`${baseUrl}/api/study/sessions`, {
            method: "POST",
            headers: {
                Cookie: firstCookie,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ taskId: task.id })
        });
        assert.equal(startResponse.status, 201);
        const session = (await startResponse.json()).session;

        db.prepare("UPDATE study_sessions SET started_at = ? WHERE id = ?")
            .run(Date.now() - 65000, session.id);
        const runningMetrics = await fetch(
            `${baseUrl}/api/dashboard/metrics`,
            { headers: { Cookie: firstCookie } }
        ).then((response) => response.json());
        assert.ok(runningMetrics.actualStudySeconds >= 65);

        const duplicateSessionResponse = await fetch(
            `${baseUrl}/api/study/sessions`,
            {
                method: "POST",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ taskId: task.id })
            }
        );
        assert.equal(duplicateSessionResponse.status, 409);

        const stopResponse = await fetch(
            `${baseUrl}/api/study/sessions/${session.id}/stop`,
            { method: "POST", headers: { Cookie: firstCookie } }
        );
        assert.equal(stopResponse.status, 200);
        assert.ok((await stopResponse.json()).session.durationSeconds >= 65);

        const attemptKey = "3b12f1df-5232-4804-897e-917bf397618a";
        const quizPayload = {
            attemptKey,
            quizId: "math",
            score: 4,
            totalQuestions: 5
        };
        const invalidQuizResponse = await fetch(
            `${baseUrl}/api/quizzes/completions`,
            {
                method: "POST",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ ...quizPayload, score: 6 })
            }
        );
        assert.equal(invalidQuizResponse.status, 400);

        const unauthenticatedQuizResponse = await fetch(
            `${baseUrl}/api/quizzes/completions`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(quizPayload)
            }
        );
        assert.equal(unauthenticatedQuizResponse.status, 401);

        const completionResponse = await fetch(
            `${baseUrl}/api/quizzes/completions`,
            {
                method: "POST",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(quizPayload)
            }
        );
        assert.equal(completionResponse.status, 201);

        const duplicateCompletionResponse = await fetch(
            `${baseUrl}/api/quizzes/completions`,
            {
                method: "POST",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(quizPayload)
            }
        );
        assert.equal(duplicateCompletionResponse.status, 201);

        const completeTaskResponse = await fetch(
            `${baseUrl}/api/study/tasks/${task.id}`,
            {
                method: "PATCH",
                headers: {
                    Cookie: firstCookie,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ completed: true })
            }
        );
        assert.equal(completeTaskResponse.status, 200);

        const updatedMetrics = await fetch(`${baseUrl}/api/dashboard/metrics`, {
            headers: { Cookie: firstCookie }
        }).then((response) => response.json());
        assert.equal(updatedMetrics.quizzesCompleted, 1);
        assert.equal(updatedMetrics.quizAverageScore, 80);
        assert.equal(updatedMetrics.completedTasks, 1);
        assert.equal(updatedMetrics.totalTasks, 1);
        assert.equal(updatedMetrics.plannedStudyMinutes, 90);

        const secondMetrics = await fetch(`${baseUrl}/api/dashboard/metrics`, {
            headers: { Cookie: secondCookie }
        }).then((response) => response.json());
        assert.equal(secondMetrics.quizzesCompleted, 0);
        assert.equal(secondMetrics.plannedStudyMinutes, 0);
        assert.equal(secondMetrics.actualStudySeconds, 0);

        const deniedStopResponse = await fetch(
            `${baseUrl}/api/study/sessions/${session.id}/stop`,
            { method: "POST", headers: { Cookie: secondCookie } }
        );
        assert.equal(deniedStopResponse.status, 404);
    } finally {
        server.close();
        server.closeAllConnections();
        db.close();
    }
});
