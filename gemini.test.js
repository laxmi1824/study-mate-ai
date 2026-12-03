const assert = require("node:assert/strict");
const test = require("node:test");
const {
    GeminiConfigurationError,
    GeminiRequestError,
    generateWebAnswer
} = require("./gemini");

test("Gemini request uses Google Search and returns cited answer metadata", async () => {
    let requestUrl;
    let requestOptions;
    const answer = await generateWebAnswer("Who won the latest tournament?", {
        apiKey: "test-key-not-real",
        model: "test-model",
        fetchImpl: async (url, options) => {
            requestUrl = url;
            requestOptions = options;
            return {
                ok: true,
                async json() {
                    return {
                        steps: [
                            {
                                type: "google_search_result",
                                result: [{
                                    search_suggestions: "<a>Google suggestion</a>"
                                }]
                            },
                            {
                                type: "model_output",
                                content: [{
                                    type: "text",
                                    text: "The winner was Team A.",
                                    annotations: [
                                        {
                                            type: "url_citation",
                                            title: "Official result",
                                            url: "https://example.com/result"
                                        },
                                        {
                                            type: "url_citation",
                                            title: "Insecure result",
                                            url: "http://example.com/insecure"
                                        }
                                    ]
                                }]
                            }
                        ]
                    };
                }
            };
        }
    });

    assert.equal(
        requestUrl,
        "https://generativelanguage.googleapis.com/v1beta/interactions"
    );
    assert.equal(requestOptions.headers["x-goog-api-key"], "test-key-not-real");
    const body = JSON.parse(requestOptions.body);
    assert.equal(body.model, "test-model");
    assert.deepEqual(body.tools, [{ type: "google_search" }]);
    assert.equal(body.store, false);
    assert.match(body.input, /Who won the latest tournament\?/);
    assert.deepEqual(answer, {
        answer: "The winner was Team A.",
        citations: [{
            title: "Official result",
            url: "https://example.com/result"
        }],
        searchSuggestions: ["<a>Google suggestion</a>"]
    });
});

test("Gemini requests fail clearly when configuration is missing", async () => {
    await assert.rejects(
        generateWebAnswer("What is a database?", { apiKey: "" }),
        GeminiConfigurationError
    );
});

test("Gemini quota errors are reported as temporary service failures", async () => {
    await assert.rejects(
        generateWebAnswer("What is a database?", {
            apiKey: "test-key-not-real",
            fetchImpl: async () => ({ ok: false, status: 429 })
        }),
        (error) => error instanceof GeminiRequestError &&
            error.statusCode === 503
    );
});
