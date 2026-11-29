// Posts the markdown report as a pull request comment, updating the same
// comment on later pushes instead of adding a new one each time.
// Usage: node comment.mjs <report.md> <key>
import { readFileSync } from "node:fs";

const [file, key = "specguard"] = process.argv.slice(2);
const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_EVENT_PATH, GITHUB_API_URL = "https://api.github.com" } = process.env;

const event = JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8"));
const number = event.pull_request?.number;
if (!number) {
  console.log("not a pull request, no comment posted");
  process.exit(0);
}

const marker = `<!-- specguard:${key} -->`;
const body = `${marker}\n${readFileSync(file, "utf8")}`;
const api = (path, init = {}) =>
  fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "x-github-api-version": "2022-11-28",
    },
  });

let existing;
for (let page = 1; !existing; page++) {
  const res = await api(`/issues/${number}/comments?per_page=100&page=${page}`);
  if (!res.ok) break;
  const list = await res.json();
  existing = list.find((c) => c.body?.startsWith(marker));
  if (list.length < 100) break;
}

const res = existing
  ? await api(`/issues/comments/${existing.id}`, { method: "PATCH", body: JSON.stringify({ body }) })
  : await api(`/issues/${number}/comments`, { method: "POST", body: JSON.stringify({ body }) });

if (res.ok) {
  console.log(`${existing ? "updated" : "posted"} pull request comment`);
} else {
  // Pull requests from forks get a read-only token; the check itself still runs.
  console.log(`::warning title=SpecGuard::could not comment on the pull request (HTTP ${res.status}); give the job "pull-requests: write"`);
}
