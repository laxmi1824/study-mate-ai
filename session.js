async function requireStudyMateUser() {
    const response = await fetch("/api/auth/me");
    if (response.status === 401) {
        window.location.replace("login.html");
        return null;
    }
    if (!response.ok) {
        throw new Error("Unable to verify your account. Please try again.");
    }

    const result = await response.json();
    return result.user;
}

document.querySelectorAll(".logout").forEach((link) => {
    link.addEventListener("click", async (event) => {
        event.preventDefault();
        try {
            const response = await fetch("/api/auth/logout", { method: "POST" });
            if (!response.ok) {
                throw new Error("Unable to sign out. Please try again.");
            }
            window.location.assign("login.html");
        } catch (error) {
            window.alert(error.message);
        }
    });
});
