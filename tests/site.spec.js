// Smoke tests for the portfolio site (docs/). They load the real pages in
// Chromium at desktop and phone sizes and check the things a broken
// change would most likely take out: script errors, navigation, missing
// files, the project catalog, and the 404 page.
const { test, expect } = require('@playwright/test');

const { mockGitHub, watchErrors, navLink, expectSettled } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await mockGitHub(page);
});

test('home loads without errors and the hero becomes visible', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page).toHaveTitle('Vincent Lam - Portfolio');
  await expect(page.locator('#home.panel.active')).toBeVisible();
  // The entrance animation ends fully opaque.
  await expect(page.locator('#home .hero-title')).toHaveCSS('opacity', '1', { timeout: 5000 });
  await expect(page.locator('#home .hero-now')).toHaveCSS('opacity', '1', { timeout: 5000 });
  await expect(page.locator('.wave-canvas').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('every panel is reachable from the navigation', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  for (const id of ['about', 'projects', 'contact', 'home']) {
    await navLink(page, isMobile, id).click();
    await expect(page.locator(`#${id}.panel.active`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(navLink(page, isMobile, id)).toHaveAttribute('aria-current', 'page');
    // Panels that slid away can't be tabbed into.
    const inertOthers = await page.evaluate((active) =>
      [...document.querySelectorAll('.panel')].filter((p) => p.id !== active).every((p) => p.inert), id);
    expect(inertOthers).toBe(true);
  }
  await page.goBack();
  await expect(page.locator('#contact.panel.active')).toBeVisible();
  expect(errors).toEqual([]);
});

test('every local file the pages reference exists', async ({ page, request }) => {
  const pages = ['/', '/404.html', '/writing/', '/writing/cedar-in-the-browser/', '/writing/ai-agent-on-my-nas/', '/writing/iphone-backup/', '/writing/homelab/', ...['aegis', 'kumo', 'nano', 'naze', 'installous', 'nagare', 'privacy-blocker', 'sous-chef'].map((slug) => `/projects/${slug}/`)];
  for (const pagePath of pages) {
    await page.goto(pagePath);
    // Scripts, styles, images, and every same-site link (case studies,
    // the contact card, the case studies' pager).
    const refs = await page.evaluate(() => [
      ...[...document.querySelectorAll('[src]')].map((el) => el.getAttribute('src')),
      ...[...document.querySelectorAll('link[href], a[href]')].map((el) => el.getAttribute('href')),
    ]);
    const local = [...new Set(refs)].filter((ref) => ref && !/^(https?:|mailto:|data:|#|\/#)/.test(ref));
    expect(local.length).toBeGreaterThan(0);
    for (const ref of local) {
      const res = await request.get(new URL(ref, `http://127.0.0.1${pagePath}`).pathname);
      expect(res.status(), `${ref} (referenced from ${pagePath})`).toBe(200);
    }
  }
});

test('every page has one h1 and a link-preview image that sharing sites can show', async ({ page, request }) => {
  const pages = ['/', '/writing/', '/writing/cedar-in-the-browser/', '/writing/ai-agent-on-my-nas/', '/writing/iphone-backup/', '/writing/homelab/', ...['aegis', 'kumo', 'nano', 'naze', 'installous', 'nagare', 'privacy-blocker', 'sous-chef'].map((slug) => `/projects/${slug}/`)];
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator('h1'), path).toHaveCount(1);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    // LinkedIn and others don't reliably show WebP previews.
    expect(image, path).toMatch(/^https:\/\/xeoul\.github\.io\/.+\.(png|jpe?g)(\?v=\d+)?$/);
    const local = new URL(image).pathname;
    expect((await request.get(local)).status(), `${path} -> ${local}`).toBe(200);
  }
});

test('the catalog shows every project as a card at once, previews loaded', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await navLink(page, isMobile, 'projects').click();
  await expect(page.locator('#projects .project-card')).toHaveCount(9);
  for (const slug of ['aegis', 'kumo', 'nano', 'naze', 'installous', 'nagare', 'privacy-blocker', 'sous-chef', 'iphone-backup']) {
    await expect(page.locator(`.project-card[data-slug="${slug}"] .project-title`)).toBeVisible();
  }
  // Aegis leads, as the featured card, with its numbers.
  await expect(page.locator('.projects-grid > .project-card').first()).toHaveAttribute('data-slug', 'aegis');
  await expect(page.locator('.project-featured .project-stats li')).toHaveCount(16);
  const preview = page.locator('.project-card[data-slug="installous"] img.project-preview');
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  // Nothing sticks out of the panel sideways at either size.
  const wide = await page.evaluate(() => [...document.querySelectorAll('#projects .project-card')]
    .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length);
  expect(wide).toBe(0);
  expect(errors).toEqual([]);
});

test('a tap anywhere on a card opens its case study', async ({ page, isMobile }) => {
  await page.goto('/');
  await navLink(page, isMobile, 'projects').click();
  // Measured mid-slide, the card's box is off where it ends up.
  await expectSettled(page, 'projects');
  const card = page.locator('.project-card[data-slug="privacy-blocker"]');
  await card.scrollIntoViewIfNeeded();
  // Not on the title itself: the title's link covers the whole card.
  const box = await card.boundingBox();
  await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12);
  await expect(page).toHaveURL(/\/projects\/privacy-blocker\/$/);
});

test('school projects are a plain list under the cards', async ({ page, isMobile }) => {
  await page.goto('/');
  await navLink(page, isMobile, 'projects').click();
  const school = page.locator('.school-list .project');
  await expect(page.locator('.project-group-title')).toHaveText(['School projects', /^Writing\s+All writing/]);
  await expect(school).toHaveCount(2);
  await expect(school.first()).toHaveAttribute('data-slug', 'wemu');
  await expect(school.first().locator('.project-title')).toBeVisible();
  // The write-ups are kept for printing only.
  await expect(school.first().locator('.project-description')).toBeHidden();
});

test('GitHub data renders, excluding featured and hidden repos', async ({ page, isMobile }) => {
  await page.goto('/');
  await navLink(page, isMobile, 'projects').click();
  const moreRepos = page.locator('.more-repos');
  await expect(moreRepos).toBeVisible();
  if (!isMobile) {
    // Installous and Aegis are featured above, AgentApply is excluded, forks and the
    // site's own repo and old-stuff (no push in a year) are skipped - which
    // leaves just side-project.
    await expect(page.locator('.repo-link .repo-name')).toHaveText(['side-project']);
  }
  await navLink(page, isMobile, 'contact').click();
  await expect(page.locator('.last-updated')).toBeVisible();
  await expect(page.locator('.last-updated time')).toHaveAttribute('datetime', '2026-09-27T18:53:40Z');
});

test('contact cards show a label and value, and the email has Send and Copy', async ({ page }) => {
  await page.goto('/#contact');
  const linkedin = page.getByRole('link', { name: /^LinkedIn vincentlam812/ });
  await expect(linkedin).toBeVisible();
  await expect(linkedin.locator('.contact-label')).toBeVisible();
  await expect(page.getByRole('link', { name: /^X @X30UL/ })).toHaveAttribute('href', 'https://x.com/X30UL');
  await expect(page.getByRole('link', { name: 'Send email' })).toHaveAttribute('href', 'mailto:v812.io@gmail.com');
  await expect(page.getByRole('button', { name: 'Copy email address' })).toBeVisible();
});

test('the 404 page renders in the site style and links back home', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/404.html');
  await expect(page).toHaveTitle('Page not found - Vincent Lam');
  await expect(page.locator('.hero-title .name')).toHaveText('404');
  await expect(page.locator('.hero-actions')).toBeVisible();
  await page.locator('.hero-actions a', { hasText: 'Back to home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#home.panel.active')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('desktop keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'keyboard shortcuts are a desktop feature');

  test('arrow keys and number keys switch panels', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#about.panel.active')).toBeVisible();
    await page.keyboard.press('4');
    await expect(page.locator('#contact.panel.active')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#projects.panel.active')).toBeVisible();
  });

  test('the command menu opens with Ctrl+K and runs a command', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Control+k');
    const menu = page.locator('dialog.cmdk');
    await expect(menu).toBeVisible();
    await page.keyboard.type('contact');
    await expect(page.locator('.cmdk-item').first()).toHaveText(/Go to Contact/);
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(page.locator('#contact.panel.active')).toBeVisible();
  });
});

test('contact footer shows the visitor count', async ({ page }) => {
  await page.route('https://abacus.jasoncameron.dev/**', route => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ value: route.request().url().includes('visitors') ? 1234 : 5678 }),
  }));
  await page.goto('/#contact');
  await expect(page.locator('#contact .visit-count')).toHaveText('5,678 total views · 1,234 unique views');
});

test('visitor count stays hidden when the counter fails', async ({ page }) => {
  await page.route('https://abacus.jasoncameron.dev/**', route => route.fulfill({ status: 500, body: '' }));
  await page.goto('/#contact');
  await expect(page.locator('#contact .visit-count')).toBeHidden();
});
