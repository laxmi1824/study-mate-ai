const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function createDatabase(databasePath) {
    if (databasePath !== ":memory:") {
        fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
    }

    const db = new Database(databasePath);
    db.pragma("foreign_keys = ON");
    db.pragma("journal_mode = WAL");
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS sessions_expires_at_idx
            ON sessions(expires_at);

        CREATE TABLE IF NOT EXISTS study_tasks (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            subject TEXT NOT NULL,
            task TEXT NOT NULL,
            study_time TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS study_tasks_user_id_idx
            ON study_tasks(user_id, created_at);

        CREATE TABLE IF NOT EXISTS study_sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            task_id TEXT NOT NULL REFERENCES study_tasks(id) ON DELETE CASCADE,
            started_at INTEGER NOT NULL,
            stopped_at INTEGER,
            duration_seconds INTEGER
        );

        CREATE INDEX IF NOT EXISTS study_sessions_user_id_idx
            ON study_sessions(user_id, stopped_at);

        CREATE UNIQUE INDEX IF NOT EXISTS study_sessions_one_active_per_user_idx
            ON study_sessions(user_id)
            WHERE stopped_at IS NULL;

        CREATE TABLE IF NOT EXISTS quiz_completions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            attempt_key TEXT NOT NULL,
            quiz_id TEXT NOT NULL,
            score INTEGER NOT NULL CHECK (score >= 0),
            total_questions INTEGER NOT NULL CHECK (total_questions > 0),
            completed_at INTEGER NOT NULL,
            UNIQUE (user_id, attempt_key)
        );

        CREATE INDEX IF NOT EXISTS quiz_completions_user_id_idx
            ON quiz_completions(user_id, completed_at);

        CREATE TABLE IF NOT EXISTS saved_resources (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            subject TEXT NOT NULL,
            title TEXT NOT NULL,
            url TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (user_id, url)
        );

        CREATE INDEX IF NOT EXISTS saved_resources_user_id_idx
            ON saved_resources(user_id, created_at);
    `);

    return db;
}

module.exports = { createDatabase };
