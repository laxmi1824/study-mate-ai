const input = document.querySelector(".chat-input input");
const sendButton = document.querySelector(".send-btn");
const chatMessages = document.querySelector(".chat-messages");
const suggestionButtons = document.querySelectorAll(".suggestions button");
let isSending = false;

function appendMessage(role, text, citations = [], searchSuggestions = []) {
    const message = document.createElement("div");
    const isUser = role === "user";
    message.classList.add("message", isUser ? "user-message" : "ai-message");

    if (!isUser) {
        const avatar = document.createElement("div");
        avatar.classList.add("avatar");
        avatar.textContent = "🤖";
        message.appendChild(avatar);
    }

    const content = document.createElement("div");
    content.classList.add("message-content");
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    content.appendChild(paragraph);

    if (citations.length > 0) {
        const sources = document.createElement("div");
        sources.classList.add("sources");
        const label = document.createElement("strong");
        label.textContent = "Sources";
        sources.appendChild(label);

        const list = document.createElement("ul");
        citations.forEach((citation) => {
            const item = document.createElement("li");
            const link = document.createElement("a");
            link.href = citation.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = citation.title;
            item.appendChild(link);
            list.appendChild(item);
        });
        sources.appendChild(list);
        content.appendChild(sources);
    }

    searchSuggestions.forEach((suggestion) => {
        const searchWidget = document.createElement("iframe");
        searchWidget.classList.add("search-suggestion");
        searchWidget.title = "Google Search suggestions";
        searchWidget.setAttribute(
            "sandbox",
            "allow-popups allow-popups-to-escape-sandbox"
        );
        searchWidget.srcdoc = suggestion;
        content.appendChild(searchWidget);
    });

    message.appendChild(content);
    if (isUser) {
        const avatar = document.createElement("div");
        avatar.classList.add("avatar");
        avatar.textContent = "👩‍🎓";
        message.appendChild(avatar);
    }

    chatMessages.appendChild(message);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return message;
}

async function sendMessage() {
    if (isSending) {
        return;
    }

    const message = input.value.trim();
    if (!message) {
        return;
    }

    appendMessage("user", message);
    input.value = "";
    isSending = true;
    sendButton.disabled = true;
    sendButton.setAttribute("aria-busy", "true");
    const loadingMessage = appendMessage("assistant", "Searching the web...");

    try {
        const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message })
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.error || "Unable to answer this question.");
        }

        loadingMessage.remove();
        appendMessage(
            "assistant",
            result.answer,
            result.citations,
            result.searchSuggestions
        );
    } catch (error) {
        loadingMessage.remove();
        const errorMessage = error instanceof TypeError
            ? "Unable to connect to the web answer service. Please try again."
            : error.message;
        appendMessage(
            "assistant",
            errorMessage || "Unable to answer this question. Please try again."
        );
    } finally {
        isSending = false;
        sendButton.disabled = false;
        sendButton.removeAttribute("aria-busy");
        input.focus();
    }
}

sendButton.addEventListener("click", sendMessage);

input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        sendMessage();
    }
});

suggestionButtons.forEach((button) => {
    button.addEventListener("click", () => {
        input.value = button.textContent.trim();
        input.focus();
    });
});
