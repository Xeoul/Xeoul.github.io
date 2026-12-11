// Saves the GitHub API answers the Home page asks for into
// docs/github.json, so the commit list and the repo list still show
// when a visitor's own requests hit GitHub's limit of 60 an hour.
// The page tries the API first and only falls back to this copy (see
// fetchGitHub in src/script.js), so it's never staler than the last run.
// Run nightly by .github/workflows/snapshot.yml with its token; it works
// without one too, just against the same 60-an-hour limit.
//
// Only the fields the page reads are kept, and this site's own repo is
// left out: the nightly commit of this file would otherwise change it
// every run, and the page never lists the site itself.
//
//   node scripts/snapshot-github.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'docs', 'github.json');
// Same user and limits as the page (data-github-user, NOW_STALE_MS).
const user = readFileSync(join(root, 'docs', 'index.html'), 'utf8').match(/data-github-user="([^"]+)"/)[1];
const siteRepo = `${user}.github.io`.toLowerCase();
const ACTIVE_MS = 60 * 24 * 60 * 60 * 1000;

async function api(path) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API error ${res.status} for ${path}`);
  return res.json();
}

// The keys are the exact paths the page requests.
const reposPath = `/users/${user}/repos?sort=pushed&per_page=30`;
const repos = (await api(reposPath))
  .filter(r => r.name.toLowerCase() !== siteRepo)
  .map(r => ({
    name: r.name, fork: r.fork, archived: r.archived, pushed_at: r.pushed_at,
    html_url: r.html_url, language: r.language, stargazers_count: r.stargazers_count,
  }));
const responses = { [reposPath]: repos };

for (const repo of repos) {
  if (repo.fork || repo.archived || Date.now() - new Date(repo.pushed_at) > ACTIVE_MS) continue;
  const path = `/repos/${user}/${encodeURIComponent(repo.name)}/commits?per_page=10`;
  responses[path] = (await api(path)).map(c => ({
    html_url: c.html_url,
    commit: { message: c.commit.message, committer: { date: c.commit.committer.date } },
  }));
}

writeFileSync(out, `${JSON.stringify({ responses }, null, 1)}\n`);
console.log(`Saved ${Object.keys(responses).length} responses to docs/github.json`);
