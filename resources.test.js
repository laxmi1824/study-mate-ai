const assert = require("node:assert/strict");
const test = require("node:test");
const { searchWikipedia } = require("./resources");

test("Wikipedia resource search scopes queries by subject and returns links only", async () => {
    let requestUrl;
    let userAgent;
    const results = await searchWikipedia("derivatives", "math", async (url, options) => {
        requestUrl = new URL(url);
        userAgent = options.headers["User-Agent"];
        return {
            ok: true,
            async json() {
                return {
                    query: {
                        search: [{
                            pageid: 456,
                            title: "Derivative",
                            snippet: "ignored page content"
                        }]
                    }
                };
            }
        };
    });

    assert.equal(requestUrl.hostname, "en.wikipedia.org");
    assert.equal(requestUrl.searchParams.get("srsearch"), "Mathematics derivatives");
    assert.match(userAgent, /^StudyMateAI\//);
    assert.deepEqual(results, [{
        pageId: 456,
        title: "Derivative",
        url: "https://en.wikipedia.org/?curid=456",
        source: "Wikipedia"
    }]);
});

test("Wikipedia search rejects unsupported subjects and bad upstream responses", async () => {
    await assert.rejects(searchWikipedia("loops", "unknown"), TypeError);
    await assert.rejects(
        searchWikipedia("loops", "python", async () => ({
            ok: false,
            status: 503
        })),
        /Wikipedia returned HTTP 503/
    );
});
