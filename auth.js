const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

function setMessage(element, message, type) {
    element.textContent = message;
    element.classList.toggle("error", type === "error");
    element.classList.toggle("success", type === "success");
}

function bindPasswordToggle(passwordInputs, toggleButton) {
    if (!toggleButton) {
        return;
    }

    toggleButton.addEventListener("click", () => {
        const showPassword = passwordInputs[0].type === "password";
        passwordInputs.forEach((input) => {
            input.type = showPassword ? "text" : "password";
        });
        toggleButton.textContent = showPassword ? "Hide" : "Show";
    });
}

const passwordInput = document.getElementById("password");
const confirmPassword = document.getElementById("confirmPassword");
if (passwordInput) {
    bindPasswordToggle(
        confirmPassword ? [passwordInput, confirmPassword] : [passwordInput],
        document.getElementById("togglePassword")
    );
}

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const message = document.getElementById("loginMessage");
        const button = loginForm.querySelector('button[type="submit"]');
        const originalLabel = button.textContent;
        button.disabled = true;
        setMessage(message, "Signing in...", "");

        try {
            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: document.getElementById("email").value,
                    password: document.getElementById("password").value
                })
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || "Unable to sign in.");
            }
            window.location.assign("dashboard.html");
        } catch (error) {
            const text = error instanceof TypeError
                ? "Unable to reach the server. Please try again."
                : error.message;
            setMessage(message, text || "Unable to sign in.", "error");
        } finally {
            button.disabled = false;
            button.textContent = originalLabel;
        }
    });

    document.getElementById("forgotPassword")
        .addEventListener("click", (event) => {
            event.preventDefault();
            setMessage(
                document.getElementById("loginMessage"),
                "Password recovery is not available yet.",
                ""
            );
        });
}

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const message = document.getElementById("registerMessage");
        const password = document.getElementById("password").value;
        if (password !== confirmPassword.value) {
            setMessage(message, "Passwords do not match. Please try again.", "error");
            return;
        }

        const button = registerForm.querySelector('button[type="submit"]');
        const originalLabel = button.textContent;
        button.disabled = true;
        setMessage(message, "Creating your account...", "");

        try {
            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    fullName: document.getElementById("fullName").value,
                    email: document.getElementById("email").value,
                    password
                })
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || "Unable to create your account.");
            }
            window.location.assign("dashboard.html");
        } catch (error) {
            const text = error instanceof TypeError
                ? "Unable to reach the server. Please try again."
                : error.message;
            setMessage(message, text || "Unable to create your account.", "error");
        } finally {
            button.disabled = false;
            button.textContent = originalLabel;
        }
    });
}
