const subjectInput = document.getElementById("subject");
const taskInput = document.getElementById("task");
const timeInput = document.getElementById("studyTime");
const addTaskButton = document.getElementById("addTaskBtn");
const taskList = document.getElementById("taskList");
const taskCount = document.getElementById("taskCount");
const taskMessage = document.getElementById("taskMessage");
let tasks = [];
let activeSession = null;

function showTaskMessage(message, isError = false) {
    taskMessage.textContent = message;
    taskMessage.classList.toggle("error", isError);
}

async function readApiResponse(response) {
    const result = await response.json();
    if (response.status === 401) {
        window.location.replace("login.html");
        throw new Error("Please sign in again.");
    }
    if (!response.ok) {
        throw new Error(result.error || "Unable to update your study plan.");
    }
    return result;
}

function updateTaskCount() {
    const completed = tasks.filter((task) => task.completed).length;
    taskCount.textContent = tasks.length
        ? `${completed}/${tasks.length} Completed`
        : "0 Tasks";
}

function formatElapsed(seconds) {
    const totalMinutes = Math.floor(seconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const remainingSeconds = seconds % 60;
    if (hours) {
        return `${hours}h ${minutes}m ${remainingSeconds}s`;
    }
    if (minutes) {
        return `${minutes}m ${remainingSeconds}s`;
    }
    return `${seconds}s`;
}

function updateActiveSessionElapsed() {
    if (!activeSession) {
        return;
    }

    const elapsedElement = document.getElementById("activeSessionElapsed");
    if (elapsedElement) {
        const elapsedSeconds = Math.max(
            0,
            Math.floor((Date.now() - activeSession.startedAt) / 1000)
        );
        elapsedElement.textContent = `In progress · ${formatElapsed(elapsedSeconds)}`;
    }
}

function displayTasks() {
    taskList.replaceChildren();

    if (tasks.length === 0) {
        const emptyState = document.createElement("div");
        emptyState.classList.add("empty-plan");
        const icon = document.createElement("div");
        icon.textContent = "📚";
        const message = document.createElement("p");
        message.textContent = "No study tasks yet.";
        const hint = document.createElement("span");
        hint.textContent = "Add your first task above!";
        emptyState.append(icon, message, hint);
        taskList.appendChild(emptyState);
        updateTaskCount();
        return;
    }

    tasks.forEach((task) => {
        const card = document.createElement("div");
        card.classList.add("task-card");
        if (task.completed) {
            card.classList.add("completed");
        }

        const info = document.createElement("div");
        info.classList.add("task-info");
        const icon = document.createElement("div");
        icon.classList.add("task-icon");
        icon.textContent = "📚";
        const details = document.createElement("div");
        const subject = document.createElement("h3");
        subject.textContent = task.subject;
        const topic = document.createElement("p");
        topic.textContent = task.task;
        details.append(subject, topic);
        info.append(icon, details);

        const time = document.createElement("div");
        time.classList.add("task-time");
        time.textContent = `⏰ ${task.studyTime}`;

        const sessionStatus = document.createElement("small");
        sessionStatus.classList.add("session-status");
        if (activeSession?.taskId === task.id) {
            sessionStatus.id = "activeSessionElapsed";
        }

        const sessionButton = document.createElement("button");
        sessionButton.classList.add("session-btn");
        sessionButton.type = "button";
        sessionButton.textContent = activeSession?.taskId === task.id
            ? "Stop Session"
            : "Start Session";
        sessionButton.disabled = Boolean(
            activeSession && activeSession.taskId !== task.id
        );
        sessionButton.addEventListener("click", () => toggleStudySession(task));

        const completeButton = document.createElement("button");
        completeButton.classList.add("complete-btn");
        completeButton.type = "button";
        completeButton.textContent = task.completed
            ? "✓ Completed"
            : "Mark Complete";
        completeButton.addEventListener("click", () => toggleTask(task));

        card.append(info, time, sessionStatus, sessionButton, completeButton);
        taskList.appendChild(card);
    });

    updateTaskCount();
    updateActiveSessionElapsed();
}

async function toggleStudySession(task) {
    try {
        if (activeSession?.taskId === task.id) {
            const response = await fetch(
                `/api/study/sessions/${encodeURIComponent(activeSession.id)}/stop`,
                { method: "POST" }
            );
            const result = await readApiResponse(response);
            activeSession = null;
            displayTasks();
            showTaskMessage(
                `Study session saved: ${formatElapsed(result.session.durationSeconds)}.`
            );
            return;
        }

        if (activeSession) {
            showTaskMessage("Stop your current study session before starting another.", true);
            return;
        }

        const response = await fetch("/api/study/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskId: task.id })
        });
        const result = await readApiResponse(response);
        activeSession = result.session;
        showTaskMessage(`Study session started for ${task.subject}.`);
        displayTasks();
    } catch (error) {
        showTaskMessage(error.message, true);
    }
}

async function toggleTask(task) {
    try {
        const response = await fetch(`/api/study/tasks/${encodeURIComponent(task.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ completed: !task.completed })
        });
        const result = await readApiResponse(response);
        tasks = tasks.map((item) =>
            item.id === result.task.id ? result.task : item
        );
        showTaskMessage("");
        displayTasks();
    } catch (error) {
        showTaskMessage(error.message, true);
    }
}

addTaskButton.addEventListener("click", async () => {
    const subject = subjectInput.value.trim();
    const task = taskInput.value.trim();
    const studyTime = timeInput.value;

    if (!subject || !task || !studyTime) {
        showTaskMessage("Please fill in all fields.", true);
        return;
    }

    addTaskButton.disabled = true;
    try {
        const response = await fetch("/api/study/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subject, task, studyTime })
        });
        const result = await readApiResponse(response);
        tasks.unshift(result.task);
        subjectInput.value = "";
        taskInput.value = "";
        timeInput.value = "";
        showTaskMessage("Study task added.");
        displayTasks();
    } catch (error) {
        showTaskMessage(error.message, true);
    } finally {
        addTaskButton.disabled = false;
    }
});

async function loadTasks() {
    try {
        const [tasksResponse, activeSessionResponse] = await Promise.all([
            fetch("/api/study/tasks"),
            fetch("/api/study/sessions/active")
        ]);
        const [taskResult, sessionResult] = await Promise.all([
            readApiResponse(tasksResponse),
            readApiResponse(activeSessionResponse)
        ]);
        tasks = taskResult.tasks;
        activeSession = sessionResult.session;
        displayTasks();
    } catch (error) {
        showTaskMessage(error.message, true);
    }
}

requireStudyMateUser()
    .then((user) => {
        if (user) {
            return loadTasks();
        }
        return null;
    })
    .catch((error) => showTaskMessage(error.message, true));

window.setInterval(updateActiveSessionElapsed, 1000);
