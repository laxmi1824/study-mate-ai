const plannerTasks = document.getElementById("plannerTasks");
const taskCount = document.getElementById("goalCount");
const goalMessage = document.getElementById("goalMessage");
const goalProgress = document.getElementById("goalProgress");
const progressPercent = document.getElementById("progressPercent");
const progressTitle = document.getElementById("progressTitle");
const progressMessage = document.getElementById("progressMessage");

function renderTasks(tasks) {
    plannerTasks.replaceChildren();

    if (tasks.length === 0) {
        const emptyMessage = document.createElement("p");
        emptyMessage.textContent = "No study tasks added yet.";
        plannerTasks.appendChild(emptyMessage);
        return;
    }

    tasks.slice(0, 4).forEach((item) => {
        const task = document.createElement("div");
        task.classList.add("planner-task");

        const subject = document.createElement("strong");
        subject.textContent = item.subject;
        const topic = document.createElement("span");
        topic.textContent = item.task;
        const details = document.createElement("small");
        details.textContent = `⏰ ${item.studyTime} ${
            item.completed ? "• Completed" : "• Pending"
        }`;

        task.append(subject, topic, details);
        plannerTasks.appendChild(task);
    });
}

function renderProgress(tasks) {
    const completed = tasks.filter((task) => task.completed).length;
    const progress = tasks.length
        ? Math.round((completed / tasks.length) * 100)
        : 0;
    const progressText = `${progress}%`;

    taskCount.textContent = `${completed}/${tasks.length}`;
    goalProgress.textContent = progressText;
    progressPercent.textContent = progressText;

    if (tasks.length === 0) {
        goalMessage.textContent = "Add a study task to start tracking goals.";
        progressTitle.textContent = "A fresh start";
        progressMessage.textContent = "Your study progress will appear here.";
        return;
    }

    goalMessage.textContent = `${completed} of ${tasks.length} study tasks completed.`;
    progressTitle.textContent = completed === tasks.length
        ? "Plan complete!"
        : "Keep building your study habit.";
    progressMessage.textContent =
        `${completed} of ${tasks.length} tasks completed this plan.`;
}

async function loadDashboard() {
    const response = await fetch("/api/study/tasks");
    if (response.status === 401) {
        window.location.replace("login.html");
        return;
    }
    if (!response.ok) {
        throw new Error("Unable to load your study plan.");
    }

    const result = await response.json();
    renderTasks(result.tasks);
    renderProgress(result.tasks);
}

requireStudyMateUser()
    .then((user) => {
        if (user) {
            return loadDashboard();
        }
        return null;
    })
    .catch((error) => {
        goalMessage.textContent = error.message;
        progressMessage.textContent = error.message;
    });
