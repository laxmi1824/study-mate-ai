const overallProgressPercent = document.getElementById("overallProgressPercent");
const overallProgressMessage = document.getElementById("overallProgressMessage");
const subjectCount = document.getElementById("progressSubjectCount");
const quizCount = document.getElementById("progressQuizCount");
const studyTime = document.getElementById("progressStudyTime");
const subjectProgressList = document.getElementById("subjectProgressList");
const quizProgressLabel = document.getElementById("quizProgressLabel");
const quizAverageCircle = document.getElementById("quizAverageCircle");
const quizResultsTitle = document.getElementById("quizResultsTitle");
const quizResultsMessage = document.getElementById("quizResultsMessage");
const quizCompletedCount = document.getElementById("quizCompletedCount");
const quizAverageScore = document.getElementById("quizAverageScore");
const quizPendingCount = document.getElementById("quizPendingCount");
const weeklyGoalMessage = document.getElementById("weeklyGoalMessage");
const weeklyGoalFill = document.getElementById("weeklyGoalFill");
const weeklyGoalPercent = document.getElementById("weeklyGoalPercent");

function formatDuration(seconds) {
    if (seconds > 0 && seconds < 60) {
        return `${seconds}s`;
    }

    const totalMinutes = Math.floor(seconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function renderSubjectProgress(subjects) {
    subjectProgressList.replaceChildren();
    if (subjects.length === 0) {
        const emptyMessage = document.createElement("p");
        emptyMessage.textContent = "Add study tasks to track subject progress.";
        subjectProgressList.appendChild(emptyMessage);
        return;
    }

    subjects.forEach((subject) => {
        const percentage = Math.round(
            (subject.completedTasks / subject.totalTasks) * 100
        );
        const row = document.createElement("div");
        row.classList.add("subject-row");
        const info = document.createElement("div");
        info.classList.add("subject-info");
        const label = document.createElement("span");
        label.textContent = subject.subject;
        const value = document.createElement("strong");
        value.textContent = `${percentage}%`;
        info.append(label, value);

        const bar = document.createElement("div");
        bar.classList.add("progress-bar");
        const fill = document.createElement("div");
        fill.classList.add("progress-fill");
        fill.style.width = `${percentage}%`;
        bar.appendChild(fill);

        row.append(info, bar);
        subjectProgressList.appendChild(row);
    });
}

async function loadProgress() {
    const response = await fetch("/api/dashboard/metrics");
    if (response.status === 401) {
        window.location.replace("login.html");
        return;
    }
    if (!response.ok) {
        throw new Error("Unable to load your progress.");
    }

    const metrics = await response.json();
    const taskProgress = metrics.totalTasks
        ? Math.round((metrics.completedTasks / metrics.totalTasks) * 100)
        : 0;
    const progressText = `${taskProgress}%`;
    const averageScore = Math.round(metrics.quizAverageScore);

    overallProgressPercent.textContent = progressText;
    overallProgressMessage.textContent = metrics.totalTasks
        ? `${metrics.completedTasks} of ${metrics.totalTasks} study tasks completed.`
        : "Add study tasks to start tracking your progress.";
    subjectCount.textContent = metrics.subjects;
    quizCount.textContent = metrics.quizzesCompleted;
    studyTime.textContent = formatDuration(metrics.actualStudySeconds);
    renderSubjectProgress(metrics.subjectProgress);

    quizProgressLabel.textContent = metrics.quizzesCompleted
        ? `${metrics.quizzesCompleted} completed`
        : "No results yet";
    quizAverageCircle.textContent = `${averageScore}%`;
    quizResultsTitle.textContent = metrics.quizzesCompleted
        ? "Quiz results saved"
        : "No quiz results yet";
    quizResultsMessage.textContent = metrics.quizzesCompleted
        ? "Your completed mathematics quizzes are included."
        : "Complete a mathematics quiz to see your results here.";
    quizCompletedCount.textContent = metrics.quizzesCompleted;
    quizAverageScore.textContent = `${averageScore}%`;
    quizPendingCount.textContent = "0";

    weeklyGoalMessage.textContent = metrics.totalTasks
        ? `${metrics.completedTasks} of ${metrics.totalTasks} study tasks completed.`
        : "Add study tasks to start building your weekly plan.";
    weeklyGoalFill.style.width = progressText;
    weeklyGoalPercent.textContent = progressText;
}

requireStudyMateUser()
    .then((user) => {
        if (user) {
            return loadProgress();
        }
        return null;
    })
    .catch((error) => {
        overallProgressMessage.textContent = error.message;
        weeklyGoalMessage.textContent = error.message;
    });
