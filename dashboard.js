const plannerTasks = document.getElementById("plannerTasks");
const taskCount = document.getElementById("goalCount");
const goalMessage = document.getElementById("goalMessage");
const goalProgress = document.getElementById("goalProgress");
const subjectCount = document.getElementById("subjectCount");
const quizCount = document.getElementById("quizCount");
const studyTimeCount = document.getElementById("studyTimeCount");
const plannedStudyTime = document.getElementById("plannedStudyTime");
const progressPercent = document.getElementById("progressPercent");
const progressTitle = document.getElementById("progressTitle");
const progressMessage = document.getElementById("progressMessage");

function formatDuration(totalSeconds, includeSeconds = false) {
    if (includeSeconds && totalSeconds > 0 && totalSeconds < 60) {
        return `${totalSeconds}s`;
    }

    const totalMinutes = Math.floor(totalSeconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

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
    const [tasksResponse, metricsResponse] = await Promise.all([
        fetch("/api/study/tasks"),
        fetch("/api/dashboard/metrics")
    ]);
    if (tasksResponse.status === 401 || metricsResponse.status === 401) {
        window.location.replace("login.html");
        return;
    }
    if (!tasksResponse.ok || !metricsResponse.ok) {
        throw new Error("Unable to load your dashboard.");
    }

    const [taskResult, metrics] = await Promise.all([
        tasksResponse.json(),
        metricsResponse.json()
    ]);
    subjectCount.textContent = metrics.subjects;
    quizCount.textContent = metrics.quizzesCompleted;
    studyTimeCount.textContent = formatDuration(metrics.actualStudySeconds, true);
    plannedStudyTime.textContent =
        `Planned ${formatDuration(metrics.plannedStudyMinutes * 60)}`;
    renderTasks(taskResult.tasks);
    renderProgress(taskResult.tasks);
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
