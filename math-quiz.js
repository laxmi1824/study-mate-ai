const questions = [
    {
        question: "What is 5 + 7?",
        options: ["10", "12", "15", "20"],
        answer: "12"
    },
    {
        question: "What is 9 × 6?",
        options: ["45", "54", "63", "56"],
        answer: "54"
    },
    {
        question: "What is 100 ÷ 4?",
        options: ["20", "25", "40", "50"],
        answer: "25"
    },
    {
        question: "What is 15²?",
        options: ["125", "200", "225", "250"],
        answer: "225"
    },
    {
        question: "What is √81?",
        options: ["7", "8", "9", "10"],
        answer: "9"
    }
];

let currentQuestion = 0;
let score = 0;
let answered = false;
let attemptKey = crypto.randomUUID();

const nextButton = document.getElementById("nextBtn");
const completionMessage = document.getElementById("completionMessage");

nextButton.addEventListener("click", nextQuestion);
document.getElementById("backBtn").addEventListener("click", () => {
    window.location.assign("math-material.html");
});

function loadQuestion() {
    const q = questions[currentQuestion];

    document.getElementById("question").textContent = q.question;
    document.getElementById("feedback").textContent = "";
    document.getElementById("nextBtn").hidden = true;

    const optionsBox = document.getElementById("options");
    optionsBox.innerHTML = "";

    answered = false;

    q.options.forEach(option => {
        const button = document.createElement("button");
        button.textContent = option;

        button.addEventListener("click", () => {
            checkAnswer(option);
        });

        optionsBox.appendChild(button);
    });
}

function checkAnswer(selectedAnswer) {
    if (answered) return;

    answered = true;

    const correctAnswer = questions[currentQuestion].answer;
    const feedback = document.getElementById("feedback");

    const buttons = document.querySelectorAll("#options button");

    buttons.forEach(button => {
        button.disabled = true;

        if (button.textContent === correctAnswer) {
            button.classList.add("correct");
        }

        if (
            button.textContent === selectedAnswer &&
            selectedAnswer !== correctAnswer
        ) {
            button.classList.add("incorrect");
        }
    });

    if (selectedAnswer === correctAnswer) {
        score++;

        feedback.textContent = "🎉 Correct answer! Great job!";
        feedback.className = "correct-feedback";
    } else {
        feedback.textContent = `❌ Not quite! Correct answer: ${correctAnswer}`;
        feedback.className = "incorrect-feedback";
    }

    document.getElementById("score").textContent =
        `Score: ${score}/${questions.length}`;

    document.getElementById("nextBtn").hidden = false;

    if (currentQuestion === questions.length - 1) {
        document.getElementById("nextBtn").textContent =
            "See Results 🏆";
    }
}

function nextQuestion() {
    if (currentQuestion < questions.length - 1) {
        currentQuestion++;
        loadQuestion();
    } else {
        showResults();
    }
}

function showResults() {
    const quizBox = document.getElementById("quizBox");

    let title;
    let message;

    if (score === questions.length) {
        title = "🏆 Perfect Score!";
        message = "Incredible! You got every answer right!";
    } else if (score >= 3) {
        title = "🎉 Amazing Work!";
        message = "Great effort! Keep learning and growing.";
    } else {
        title = "💜 Keep Practising!";
        message = "Every question teaches you something new. Try again!";
    }

    quizBox.classList.add("result-card");

    quizBox.innerHTML = `
        <div style="font-size: 58px; margin-bottom: 15px;">🏆</div>

        <h2>${title}</h2>

        <p>${message}</p>

        <div class="result-score">
            <span>Your Final Score</span>
            <strong>${score}/${questions.length}</strong>
        </div>

        <p>✨ Every attempt makes you better!</p>

        <p id="saveResultMessage" aria-live="polite">Saving your result...</p>
        <button id="retrySaveBtn" type="button" hidden>Retry saving result</button>
        <button id="playAgainBtn" type="button" disabled>🔄 Play Again</button>
    `;

    document.getElementById("retrySaveBtn")
        .addEventListener("click", saveQuizCompletion);
    document.getElementById("playAgainBtn")
        .addEventListener("click", restartQuiz);
    saveQuizCompletion();
}

async function saveQuizCompletion() {
    const saveMessage = document.getElementById("saveResultMessage");
    const retryButton = document.getElementById("retrySaveBtn");
    const playAgainButton = document.getElementById("playAgainBtn");
    retryButton.hidden = true;
    retryButton.disabled = true;
    saveMessage.textContent = "Saving your result...";

    try {
        const response = await fetch("/api/quizzes/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                attemptKey,
                quizId: "math",
                score,
                totalQuestions: questions.length
            })
        });
        const result = await response.json();
        if (response.status === 401) {
            window.location.replace("login.html");
            return;
        }
        if (!response.ok) {
            throw new Error(result.error || "Unable to save your quiz result.");
        }

        saveMessage.textContent = "Your result was saved to your account.";
        playAgainButton.disabled = false;
    } catch (error) {
        saveMessage.textContent = error.message;
        retryButton.hidden = false;
        retryButton.disabled = false;
    }
}

function restartQuiz() {
    currentQuestion = 0;
    score = 0;
    attemptKey = crypto.randomUUID();
    completionMessage.textContent = "";

    document.getElementById("quizBox").classList.remove("result-card");

    document.getElementById("quizBox").innerHTML = `
        <h2 id="question"></h2>

        <div id="options"></div>

        <p id="feedback"></p>

        <button id="nextBtn" onclick="nextQuestion()" hidden>
            Next Question →
        </button>
    `;

    document.getElementById("score").textContent =
        `Score: 0/${questions.length}`;

    loadQuestion();
}

requireStudyMateUser()
    .then((user) => {
        if (user) {
            loadQuestion();
        }
    })
    .catch((error) => {
        completionMessage.textContent = error.message;
    });