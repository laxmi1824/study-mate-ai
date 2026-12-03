# StudyMate AI

## Run locally

Requires Node.js 20 or newer.

```powershell
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). To use another port in
PowerShell, set `PORT` before starting the server:

```powershell
$env:PORT = "8000"
npm start
```

The SQLite database is created at
`%USERPROFILE%\.studymate-ai\studymate.sqlite` by default. Set
`DATABASE_PATH` to use a different file.

## Web-grounded AI assistant

The chat endpoint uses Gemini with Google Search grounding. Copy `.env.example`
to `.env`, add a Gemini API key from
[Google AI Studio](https://aistudio.google.com/apikey), and restart the server:

```powershell
Copy-Item .env.example .env
```

Set `GEMINI_API_KEY` in `.env`. The default model is `gemini-4-hydrogen`; set
`GEMINI_MODEL` to use a different supported model. Keep `.env` private and
never put the API key in browser code. Search grounding can incur usage charges
under Google's current pricing and quotas. Questions are sent to Google; do not
submit sensitive information.
Google's current API terms require users to be at least 18; this integration is
for an adults-only audience. Review
[Google's terms](https://aistudio.google.com/docs/terms#age-requirements) before
deployment.

## Account workspace and free resources

Each account starts with an empty study plan and saved-resource list. Study
tasks and resource links are stored per user in SQLite; one account cannot read
or change another account's records. Tasks from the old, shared browser
`localStorage` are not automatically assigned to an account.

Dashboard statistics are account-specific. The Study Planner records planned
task time and provides start/stop study-session tracking for actual time. The
Mathematics Quiz saves completed attempts and scores; these totals are shown on
the dashboard and Progress page.

The Study Material page searches Wikipedia for links across all current
subjects. You can also save an HTTPS link from another website. The app saves
titles and URLs, not copied page text; check source licenses before reusing
content.

## Authentication API

- `POST /api/auth/register` — create an account with `fullName`, `email`, and
  `password`; successful registration signs the user in.
- `POST /api/auth/login` — authenticate with `email` and `password`.
- `POST /api/auth/logout` — end the current session.
- `GET /api/auth/me` — return the signed-in user.
- `GET /api/study/tasks` and `POST /api/study/tasks` — list or add account tasks.
- `PATCH /api/study/tasks/:id` — update a task's completion state.
- `GET /api/dashboard/metrics` — read account-scoped study and quiz metrics.
- `GET /api/study/sessions/active`, `POST /api/study/sessions`, and
  `POST /api/study/sessions/:id/stop` — track actual study time.
- `POST /api/quizzes/completions` — save a completed mathematics quiz attempt.
- `GET /api/resources/search?subject=math&q=...` — search Wikipedia links.
- `GET/POST /api/resources` and `DELETE /api/resources/:id` — manage saved links.
- `POST /api/chat` — answer a `message` using web grounding; response includes
  `answer` and cited `citations`.
- `GET /api/health` — check that the server and database are available.

Passwords are hashed before storage. Sessions use a random, HTTP-only cookie
and expire after seven days. The chat endpoint is limited to 20 requests per
IP every 15 minutes. The server binds to localhost by default;
configure a shared rate limiter and other deployment protections before
exposing it publicly.
