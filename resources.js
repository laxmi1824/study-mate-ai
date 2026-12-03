const WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php";
const SUBJECT_LABELS = Object.freeze({
    math: "Mathematics",
    cs: "Computer Science",
    python: "Python",
    web: "Web Development",
    dbms: "Database management systems",
    other: "Other subjects"
});

class ResourceSearchError extends Error {
    constructor(message) {
        super(message);
        this.name = "ResourceSearchError";
    }
}

async function searchWikipedia(query, subject, fetchImpl = globalThis.fetch) {
    const subjectLabel = SUBJECT_LABELS[subject];
    if (!subjectLabel) {
        throw new TypeError("Unsupported subject.");
    }

    const searchQuery = subject === "other"
        ? query
        : `${subjectLabel} ${query}`;
    const url = new URL(WIKIPEDIA_API_URL);
    url.search = new URLSearchParams({
        action: "query",
        format: "json",
        formatversion: "2",
        list: "search",
        srlimit: "8",
        srsearch: searchQuery
    });

    let response;
    try {
        response = await fetchImpl(url, {
            headers: {
                Accept: "application/json",
                "User-Agent": "StudyMateAI/1.0 (https://github.com/laxmi1824/study-mate-ai)"
            },
            signal: AbortSignal.timeout(10000)
        });
    } catch {
        throw new ResourceSearchError("Unable to reach Wikipedia search.");
    }

    if (!response.ok) {
        throw new ResourceSearchError(
            `Wikipedia returned HTTP ${response.status}.`
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        throw new ResourceSearchError("Wikipedia returned an invalid response.");
    }

    const results = data.query && Array.isArray(data.query.search)
        ? data.query.search
        : [];
    return results
        .filter((result) =>
            Number.isSafeInteger(result.pageid) &&
            typeof result.title === "string"
        )
        .map((result) => ({
            pageId: result.pageid,
            title: result.title,
            url: `https://en.wikipedia.org/?curid=${result.pageid}`,
            source: "Wikipedia"
        }));
}

module.exports = {
    ResourceSearchError,
    SUBJECT_LABELS,
    searchWikipedia
};
