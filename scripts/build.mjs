// Builds the site's CSS and JavaScript from src/ into docs/, which
// GitHub Pages serves as-is: the readable, commented sources live in
// src/, and docs/ gets minified copies under the same names. Each page
// links them with ?v=<content hash>, so a browser (or the service
// worker) can keep a copy for as long as it likes - a change to either
// file changes its URL.
//
//   npm run build          rebuild docs/ from src/
//   npm run build -- --check  exit 1 if docs/ is out of date (CI)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { transform } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const docs = join(root, 'docs');
const check = process.argv.includes('--check');

const assets = [
  { src: 'src/styles.css', out: 'styles.css', loader: 'css' },
  { src: 'src/script.js', out: 'script.js', loader: 'js' },
];

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);
const outputs = new Map(); // docs path -> expected contents
const versions = {};

for (const { src, out, loader } of assets) {
  const source = readFileSync(join(root, src), 'utf8');
  const { code } = await transform(source, {
    loader,
    minify: true,
    // No target: the sources already use only what current browsers
    // support, so nothing is rewritten, only shortened.
    banner: `/*! Built from ${src} by npm run build - edit that file, not this one. */`,
  });
  outputs.set(join(docs, out), code);
  versions[out] = hash(code);
}

// The Writing page's list (docs/writing/index.html) and its RSS feed
// (docs/writing/feed.xml), made from the Writing list on Home - which
// posts, in what order, under what title and topic - and each post's
// own page: its summary, month and length. Publishing a post means adding
// it to Home and running the build.
const SITE = 'https://xeoul.github.io';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", middot: '\u00b7', rarr: '\u2192', larr: '\u2190', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', mdash: '\u2014', ndash: '\u2013', nbsp: '\u00a0', hellip: '\u2026' };
const decode = (html) => html.replace(/&(#x?[0-9a-f]+|\w+);/gi, (entity, name) => {
  if (name[0] !== '#') return ENTITIES[name] ?? entity;
  return String.fromCodePoint(name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
});
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const homeHtml = readFileSync(join(docs, 'index.html'), 'utf8');
const posts = [...homeHtml.matchAll(/<a class="writing-link" href="([^"]+)">\s*<span class="writing-title">([\s\S]*?)<\/span>\s*<span class="writing-meta">([\s\S]*?)<\/span>/g)].map(([, path, title, meta]) => {
  const html = readFileSync(join(docs, path, 'index.html'), 'utf8');
  const field = (pattern) => {
    const match = html.match(pattern);
    if (!match) throw new Error(`${path}: no ${pattern}`);
    return match[1];
  };
  const [year, month] = field(/<p class="case-kicker">[\s\S]*?<time datetime="(\d{4}-\d{2})">/).split('-').map(Number);
  const article = field(/<article[^>]*>([\s\S]*?)<\/article>/);
  const words = decode(article.replace(/<[^>]+>/g, ' ')).split(/\s+/).filter(Boolean).length;
  return {
    path,
    topic: decode(meta.split('&middot;')[0].trim()),
    title: decode(title.trim()),
    summary: decode(field(/<meta name="description" content="([^"]*)"/)),
    month: `${MONTHS[month - 1]} ${year}`,
    // Dated the 1st: the posts give only the month.
    published: new Date(Date.UTC(year, month - 1, 1)).toUTCString(),
    minutes: Math.max(1, Math.round(words / 230)),
  };
});

const writingPath = join(docs, 'writing', 'index.html');
const indent = '                    ';
const items = posts.map((post) => `${indent}    <li>
${indent}        <a class="post-link" href="${post.path}">
${indent}            <span class="post-date">${post.month}</span>
${indent}            <span class="post-title">${escape(post.title)}</span>
${indent}            <p class="post-summary">${escape(post.summary)}</p>
${indent}            <span class="post-meta">${escape(post.topic)} &middot; ${post.minutes} min read</span>
${indent}        </a>
${indent}    </li>
`).join('');
outputs.set(writingPath, readFileSync(writingPath, 'utf8')
  .replace(/(<p class="case-kicker">Writing &middot; )\d+ posts?/, `$1${posts.length} post${posts.length === 1 ? '' : 's'}`)
  .replace(/(<ul class="post-list">\n)[\s\S]*?<\/ul>/, (_, start) => `${start}${items}${indent}</ul>`));

const feedItems = posts.map((post) => `    <item>
      <title>${escape(post.title)}</title>
      <link>${SITE}${post.path}</link>
      <guid>${SITE}${post.path}</guid>
      <pubDate>${post.published}</pubDate>
      <category>${escape(post.topic)}</category>
      <description>${escape(post.summary)}</description>
    </item>
`).join('');
outputs.set(join(docs, 'writing', 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written by npm run build (see scripts/build.mjs) - edit the posts, not this file. -->
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Vincent Lam - Writing</title>
    <link>${SITE}/writing/</link>
    <atom:link href="${SITE}/writing/feed.xml" rel="self" type="application/rss+xml"/>
    <description>How I built things, what broke, and what I learned fixing it.</description>
    <language>en-us</language>
    <lastBuildDate>${posts.map((post) => post.published).sort((a, b) => new Date(b) - new Date(a))[0]}</lastBuildDate>
${feedItems}  </channel>
</rss>
`);

// href="styles.css", href="/styles.css?v=...", src="script.js" ... in
// every page; prose mentioning the file names is left alone.
for (const file of htmlFiles(docs)) {
  const html = outputs.get(file) ?? readFileSync(file, 'utf8');
  const updated = html.replace(/((?:href|src)="\/?)(styles\.css|script\.js)(?:\?v=[0-9a-f]+)?"/g,
    (_, start, name) => `${start}${name}?v=${versions[name]}"`);
  outputs.set(file, updated.replace(/((?:src|srcset)="\/?)(images\/[^"?]+)(?:\?v=[0-9a-f]+)?"/g, (_, start, name) => {
    // Pictures too: replacing one under the same name changes its URL,
    // so returning visitors never see the copy saved from last time.
    versions[name] ??= hash(readFileSync(join(docs, name)));
    return `${start}${name}?v=${versions[name]}"`;
  }));
}

// The service worker caches by URL; its cache name carries the versions
// so a new build replaces the old cache (see docs/sw.js).
const swPath = join(docs, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
outputs.set(swPath, sw
  .replace(/const VERSION = '[^']*';/, `const VERSION = '${hash(Object.values(versions).sort().join())}';`)
  .replace(/const STYLES = '[^']*';/, `const STYLES = '/styles.css?v=${versions['styles.css']}';`)
  .replace(/const SCRIPT = '[^']*';/, `const SCRIPT = '/script.js?v=${versions['script.js']}';`));

const stale = [];
for (const [file, expected] of outputs) {
  let current = null;
  try { current = readFileSync(file, 'utf8'); } catch {}
  if (current === expected) continue;
  stale.push(relative(root, file));
  if (!check) writeFileSync(file, expected);
}

if (check && stale.length) {
  console.error(`docs/ is out of date with src/ - run npm run build. Stale:\n  ${stale.join('\n  ')}`);
  process.exit(1);
}
console.log(stale.length ? `${check ? 'Stale' : 'Wrote'}: ${stale.join(', ')}` : 'docs/ is up to date.');
