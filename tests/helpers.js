// Shared setup for the Playwright tests.

// The site calls the public GitHub API for its repo list.
// It's answered locally so tests are fast, deterministic and never
// spend the API's unauthenticated rate limit.
const today = new Date().toISOString();
const GITHUB_FIXTURES = {
  repos: [
    { name: 'Xeoul.github.io', fork: false, archived: false, html_url: 'https://github.com/Xeoul/Xeoul.github.io', language: 'CSS', stargazers_count: 1, pushed_at: '2026-09-27T18:53:40Z' },
    { name: 'Installous', fork: false, archived: false, html_url: 'https://github.com/Xeoul/Installous', language: 'TypeScript', stargazers_count: 0, pushed_at: today },
    { name: 'aegis', fork: false, archived: false, html_url: 'https://github.com/Xeoul/aegis', language: 'Python', stargazers_count: 0, pushed_at: today },
    { name: 'AgentApply', fork: false, archived: false, html_url: 'https://github.com/Xeoul/AgentApply', language: 'Python', stargazers_count: 0, pushed_at: today },
    { name: 'some-fork', fork: true, archived: false, html_url: 'https://github.com/Xeoul/some-fork', language: 'Go', stargazers_count: 0, pushed_at: today },
    { name: 'side-project', fork: false, archived: false, html_url: 'https://github.com/Xeoul/side-project', language: 'Java', stargazers_count: 3, pushed_at: today },
    // Not pushed to in over a year, so left off the list.
    { name: 'old-stuff', fork: false, archived: false, html_url: 'https://github.com/Xeoul/old-stuff', language: 'C++', stargazers_count: 1, pushed_at: '2021-03-10T02:59:40Z' },
  ],
  // Newest first, as GitHub lists them; the Home activity list skips
  // the merge and the bump.
  commits: {
    Installous: [commit('Installous', 'Add a fund button', 1)],
    aegis: [commit('aegis', 'Merge pull request #46 from Xeoul/x', 0), commit('aegis', 'Bump cedar from 4.1 to 4.2', 0), commit('aegis', 'README: 188 tests (#45)\n\nLonger body.', 0)],
    'side-project': [commit('side-project', 'First commit', 20)],
  },
};

function commit(repo, message, daysAgo) {
  return {
    sha: `${repo}${daysAgo}${message.length}`,
    html_url: `https://github.com/Xeoul/${repo}/commit/${message.length}`,
    commit: { message, committer: { date: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString() } },
  };
}

// The nightly copy of the same answers (docs/github.json), keyed by the
// exact paths the page requests.
const GITHUB_SNAPSHOT = {
  responses: {
    '/users/Xeoul/repos?sort=pushed&per_page=30': GITHUB_FIXTURES.repos,
    ...Object.fromEntries(Object.entries(GITHUB_FIXTURES.commits)
      .map(([repo, list]) => [`/repos/Xeoul/${encodeURIComponent(repo)}/commits?per_page=10`, list])),
  },
};

// status: answer every GitHub call with this HTTP status instead (e.g.
// 403 to simulate the rate limit). Returns a counter of calls made.
// snapshot: what /github.json answers with when the API fails; by
// default it's missing (404), so only the live API is tested.
async function mockGitHub(page, { status = 200, snapshot = null } = {}) {
  const calls = { count: 0 };
  await page.route('**/github.json', (route) => (snapshot
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snapshot) })
    : route.fulfill({ status: 404, body: '' })));
  await page.route('https://api.github.com/**', (route) => {
    calls.count++;
    if (status !== 200) {
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ message: 'API rate limit exceeded' }) });
    }
    const url = new URL(route.request().url());
    const commits = url.pathname.match(/^\/repos\/Xeoul\/([^/]+)\/commits$/);
    const body = commits ? GITHUB_FIXTURES.commits[decodeURIComponent(commits[1])] || []
      : url.pathname.endsWith('/repos') ? GITHUB_FIXTURES.repos : { message: 'Not Found' };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  // The visitor counter (script.js) is the other outside request; answer it too so tests never reach the network.
  await page.route("https://abacus.jasoncameron.dev/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ value: 42 }) }));
  // The visitor counter (script.js) is the other outside request; answer it too so tests never reach the network.
  await page.route("https://abacus.jasoncameron.dev/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ value: 42 }) }));
  return calls;
}

// Collects anything the page logs as an error, so a test can assert the
// page stayed clean. ignore: patterns for errors a test expects.
function watchErrors(page, { ignore = [] } = {}) {
  const errors = [];
  const keep = (text) => !ignore.some((re) => re.test(text));
  page.on('pageerror', (err) => { if (keep(err.message)) errors.push(`pageerror: ${err.message}`); });
  page.on('console', (msg) => { if (msg.type() === 'error' && keep(msg.text())) errors.push(`console: ${msg.text()}`); });
  return errors;
}

// Phones navigate with the bottom tab bar, desktop with the header nav.
function navLink(page, isMobile, id) {
  return page.locator(isMobile ? `.tab-bar a[href="#${id}"]` : `.in-menu a[href="#${id}"]`);
}

// Where each panel sits relative to the view, in px (0 = on screen).
function panelOffsets(page) {
  return page.evaluate(() => {
    const v = document.querySelector('.view').getBoundingClientRect();
    return Object.fromEntries([...document.querySelectorAll('.panel')]
      .map((p) => [p.id, Math.round(p.getBoundingClientRect().left - v.left)]));
  });
}

// Waits until no panel is mid-fade, then checks the resting layout: one
// active panel showing and every other one faded out, all in place.
// showPanel() starts a switch two frames after it's called, so those
// frames are waited out first.
async function expectSettled(page, activeId) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForFunction(() => document.getAnimations().every((a) =>
    !(a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('panel'))));
  const state = await page.evaluate(() => {
    const v = document.querySelector('.view').getBoundingClientRect();
    return {
      scrolled: document.querySelector('.view').scrollLeft,
      panels: [...document.querySelectorAll('.panel')].map((p) => ({
        id: p.id,
        active: p.classList.contains('active'),
        offset: Math.round(p.getBoundingClientRect().left - v.left),
        opacity: getComputedStyle(p).opacity,
      })),
    };
  });
  const dump = JSON.stringify(state);
  if (state.scrolled !== 0) throw new Error(`view is scrolled sideways: ${dump}`);
  const active = state.panels.filter((p) => p.active);
  if (active.length !== 1) throw new Error(`expected one active panel, got ${dump}`);
  if (activeId && active[0].id !== activeId) throw new Error(`expected #${activeId} active, got ${dump}`);
  for (const p of state.panels) {
    const ok = p.offset === 0 && p.opacity === (p.active ? '1' : '0');
    if (!ok) throw new Error(`panel not at rest: ${dump}`);
  }
}

module.exports = { GITHUB_FIXTURES, GITHUB_SNAPSHOT, mockGitHub, watchErrors, navLink, panelOffsets, expectSettled };
