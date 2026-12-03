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
