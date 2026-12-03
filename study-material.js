const searchForm = document.getElementById("resourceSearchForm");
const manualForm = document.getElementById("manualResourceForm");
const subjectSelect = document.getElementById("resourceSubject");
const queryInput = document.getElementById("resourceQuery");
const searchResults = document.getElementById("searchResults");
const savedResources = document.getElementById("savedResources");
const resourceMessage = document.getElementById("resourceMessage");
const subjectNames = new Map(
    Array.from(subjectSelect.options, (option) => [option.value, option.textContent])
);

function showResourceMessage(message, isError = false) {
    resourceMessage.textContent = message;
    resourceMessage.classList.toggle("error", isError);
}

async function requestJson(url, options) {
    let response;
    try {
        response = await fetch(url, options);
    } catch {
        throw new Error("Unable to reach the server. Please try again.");
    }

    const result = response.status === 204 ? {} : await response.json();
    if (response.status === 401) {
        window.location.replace("login.html");
        throw new Error("Please sign in again.");
    }
    if (!response.ok) {
        throw new Error(result.error || "Unable to complete that request.");
    }
    return result;
}

function createResourceLink(url, title) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = title;
    return link;
}

async function saveResource(resource, subject) {
    return requestJson("/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            subject,
            title: resource.title,
            url: resource.url
        })
    });
}

function renderSearchResults(results, subject) {
    searchResults.replaceChildren();
    if (results.length === 0) {
        const emptyState = document.createElement("p");
        emptyState.textContent = "No matching resources found. Try different keywords.";
        searchResults.appendChild(emptyState);
        return;
    }

    results.forEach((resource) => {
        const card = document.createElement("article");
        card.classList.add("resource-result-card");
        const info = document.createElement("div");
        const title = document.createElement("h3");
        title.textContent = resource.title;
        const link = createResourceLink(resource.url, "Open Wikipedia article");
        const source = document.createElement("p");
        source.textContent = "Wikipedia · article licensing is listed on the page";
        info.append(title, link, source);

        const saveButton = document.createElement("button");
        saveButton.type = "button";
        saveButton.textContent = "Save link";
        saveButton.addEventListener("click", async () => {
            saveButton.disabled = true;
            try {
                await saveResource(resource, subject);
                await loadSavedResources();
                showResourceMessage("Resource link saved to your account.");
            } catch (error) {
                showResourceMessage(error.message, true);
            } finally {
                saveButton.disabled = false;
            }
        });

        card.append(info, saveButton);
        searchResults.appendChild(card);
    });
}

async function searchResources(query, subject) {
    const params = new URLSearchParams({ q: query, subject });
    const result = await requestJson(`/api/resources/search?${params}`);
    renderSearchResults(result.results, subject);
}

async function loadSavedResources() {
    const result = await requestJson("/api/resources");
    savedResources.replaceChildren();

    if (result.resources.length === 0) {
        const emptyState = document.createElement("p");
        emptyState.textContent = "No saved resource links yet.";
        savedResources.appendChild(emptyState);
        return;
    }

    result.resources.forEach((resource) => {
        const card = document.createElement("article");
        card.classList.add("saved-resource-card");
        const info = document.createElement("div");
        const title = document.createElement("h4");
        title.textContent = resource.title;
        const link = createResourceLink(resource.url, resource.url);
        const details = document.createElement("p");
        details.textContent = subjectNames.get(resource.subject) || "Other Subjects";
        info.append(title, link, details);

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.addEventListener("click", async () => {
            removeButton.disabled = true;
            try {
                await requestJson(
                    `/api/resources/${encodeURIComponent(resource.id)}`,
                    { method: "DELETE" }
                );
                await loadSavedResources();
                showResourceMessage("Saved link removed.");
            } catch (error) {
                showResourceMessage(error.message, true);
                removeButton.disabled = false;
            }
        });

        card.append(info, removeButton);
        savedResources.appendChild(card);
    });
}

searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = queryInput.value.trim();
    const subject = subjectSelect.value;
    if (!query) {
        return;
    }

    const searchButton = searchForm.querySelector('button[type="submit"]');
    searchButton.disabled = true;
    showResourceMessage("Searching Wikipedia...");
    try {
        await searchResources(query, subject);
        showResourceMessage("Search complete. Save links to keep them in your account.");
    } catch (error) {
        searchResults.replaceChildren();
        showResourceMessage(error.message, true);
    } finally {
        searchButton.disabled = false;
    }
});

manualForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const saveButton = manualForm.querySelector('button[type="submit"]');
    saveButton.disabled = true;
    try {
        await saveResource({
            title: document.getElementById("resourceTitle").value.trim(),
            url: document.getElementById("resourceUrl").value.trim()
        }, subjectSelect.value);
        manualForm.reset();
        await loadSavedResources();
        showResourceMessage("Resource link saved to your account.");
    } catch (error) {
        showResourceMessage(error.message, true);
    } finally {
        saveButton.disabled = false;
    }
});

async function initializeResourceLibrary() {
    const user = await requireStudyMateUser();
    if (!user) {
        return;
    }

    await loadSavedResources();
    const params = new URLSearchParams(window.location.search);
    const requestedSubject = params.get("subject");
    if (subjectNames.has(requestedSubject)) {
        subjectSelect.value = requestedSubject;
    }
    const requestedQuery = params.get("query");
    if (requestedQuery && requestedQuery.length <= 100) {
        queryInput.value = requestedQuery;
        searchForm.requestSubmit();
    }
}

initializeResourceLibrary().catch((error) => {
    showResourceMessage(error.message, true);
});
