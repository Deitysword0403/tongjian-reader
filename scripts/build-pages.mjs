#!/usr/bin/env node
/**
 * Generate crawlable per-volume entry pages from the root index.html shell
 * and refresh sitemap.xml. No dependencies; run from anywhere with:
 *   node scripts/build-pages.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const SITE = 'https://www.tongjianshufang.cn';

const context = { window: {} };
vm.createContext(context);
for (const file of fs.readdirSync(dataDir).filter((name) => /^vol\d+\.js$/.test(name)).sort()) {
  vm.runInContext(fs.readFileSync(path.join(dataDir, file), 'utf8'), context, { filename: file });
}
const volumes = context.window.TONGJIAN_VOLUME_LIST || [];
if (!volumes.length) throw new Error('No volumes found in data/');

const template = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceMeta(html, attribute, value) {
  const re = new RegExp(`(<meta ${escapeRegExp(attribute)} content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`Meta tag not found: ${attribute}`);
  return html.replace(re, (_, start, end) => `${start}${value}${end}`);
}

function volumeNumber(volume) {
  return volume.id.replace(/^vol-/, '');
}

function volumePagePath(volume) {
  return volume.id === 'vol-001' ? '/' : `/juan/${volumeNumber(volume)}/`;
}

function volumeTitle(volume) {
  const juan = volume.juan.hans;
  const ji = volume.ji.hans;
  return `通鉴书房 · 资治通鉴${juan}·${ji}音注竖排双行夹注在线阅读`;
}

function volumeDescription(volume) {
  const juan = volume.juan.hans;
  const ji = volume.ji.hans;
  return `通鉴书房专注仿古籍乌丝栏、朱丝栏竖排右起排版，原汁原味呈现《资治通鉴》${juan}${ji}正文与胡三省双行夹注。支持繁简切换、胡注显隐、宣纸护眼与书摘卡片导出。`;
}

function renderVolumePage(volume) {
  const juan = volume.juan.hans;
  const ji = volume.ji.hans;
  const pageUrl = `${SITE}${volumePagePath(volume)}`;
  const sharedTitle = `通鉴书房 · 资治通鉴${juan}${ji}音注竖排双行夹注`;
  const sharedDescription = `像翻阅纸本胡注本一样读《资治通鉴》${juan}${ji}：竖排右起、双行小字夹注、乌丝栏/朱丝栏切换。`;
  const coverage = volume.coverage === 'full' ? '全文' : '节选样本';
  const sourceText =
    (volume.sourceNote && volume.sourceNote.hans) ||
    `本页为《资治通鉴》${juan}（${ji}）${coverage}。正文与胡三省音注均属公有领域古籍；本站仅取原文与旧注，未采用底本的现代译文或校勘记。标点、分段与繁简对应为试行整理版，尚待以古刻本影像复核。`;

  let html = template;

  const volumeAttr = `data-default-volume="vol-001"`;
  if (!html.includes(volumeAttr)) throw new Error('Root template is missing data-default-volume="vol-001"');
  html = html.replace(volumeAttr, `data-default-volume="${volume.id}"`);

  const charsetTag = '<meta charset="UTF-8" />';
  if (!html.includes(charsetTag)) throw new Error('Root template is missing charset meta');
  html = html.replace(charsetTag, `${charsetTag}\n  <base href="../../" />`);

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${volumeTitle(volume)}</title>`);
  html = replaceMeta(html, 'name="description"', volumeDescription(volume));
  html = html.replace(
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${pageUrl}" />`
  );
  html = replaceMeta(html, 'property="og:url"', pageUrl);
  html = replaceMeta(html, 'property="og:title"', sharedTitle);
  html = replaceMeta(html, 'property="og:description"', sharedDescription);
  html = replaceMeta(html, 'name="twitter:title"', sharedTitle);
  html = replaceMeta(html, 'name="twitter:description"', sharedDescription);

  html = html.replace(
    /<span class="brand-sub" id="brand-sub">[\s\S]*?<\/span>/,
    `<span class="brand-sub" id="brand-sub">资治通鉴 · ${juan} · ${ji}</span>`
  );
  html = html.replace(
    /<div class="bx-juan" id="bx-juan">[\s\S]*?<\/div>/,
    `<div class="bx-juan" id="bx-juan">${juan} · ${ji}</div>`
  );
  html = html.replace(
    /<h2 id="drawer-heading">[\s\S]*?<\/h2>/,
    `<h2 id="drawer-heading">通鉴书房 · ${juan}目录</h2>`
  );
  html = html.replace(
    /<p id="source-text">[\s\S]*?<\/p>/,
    `<p id="source-text">\n          ${sourceText}\n        </p>`
  );

  return html;
}

const generated = [];
for (const volume of volumes) {
  if (volume.id === 'vol-001') continue;
  const num = volumeNumber(volume);
  const outDir = path.join(root, 'juan', num);
  const relativeRoot = path.relative(outDir, root).replace(/\\/g, '/');
  if (relativeRoot !== '../..') {
    throw new Error(`Unexpected page depth for ${volume.id}: ${relativeRoot}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  const html = renderVolumePage(volume);
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  generated.push(`juan/${num}/index.html`);
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...volumes.map((volume) => {
    const priority = volume.id === 'vol-001' ? '1.0' : '0.8';
    return [
      '  <url>',
      `    <loc>${SITE}${volumePagePath(volume)}</loc>`,
      `    <lastmod>${today}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      `    <priority>${priority}</priority>`,
      '  </url>'
    ].join('\n');
  }),
  '</urlset>',
  ''
].join('\n');
fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemap, 'utf8');

function collectLocalResources(html) {
  const urls = new Set();
  const patterns = [/<link[^>]+href="([^"]+)"/g, /<script[^>]+src="([^"]+)"/g];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html))) {
      const href = match[1];
      if (!href || /^(?:[a-z]+:)?\/\//i.test(href) || href.startsWith('data:')) continue;
      urls.add(href.startsWith('/') ? href : `/${href}`);
    }
  }
  return [...urls];
}

const precache = new Set();
for (const volume of volumes) precache.add(volumePagePath(volume));
collectLocalResources(template).forEach((url) => precache.add(url));
for (const name of fs.readdirSync(path.join(root, 'assets'))) {
  if (/\.(?:jpe?g|png|svg)$/i.test(name)) precache.add(`/assets/${name}`);
}
const fontsDir = path.join(root, 'assets', 'fonts');
if (fs.existsSync(fontsDir)) {
  for (const name of fs.readdirSync(fontsDir)) {
    if (/\.(?:woff2|css)$/i.test(name)) precache.add(`/assets/fonts/${name}`);
  }
}
precache.add('/manifest.webmanifest');

const versionMatch = template.match(/app\.js\?v=([^"']+)/);
const swVersion = versionMatch ? versionMatch[1] : String(Date.now());
const precacheList = [...precache].filter((url) => !url.startsWith('/assets/raw/')).sort();
const swSource = `/* Generated by scripts/build-pages.mjs. */
const CACHE_VERSION = ${JSON.stringify(swVersion)};
const CACHE_NAME = \`tongjian-shufang-\${CACHE_VERSION}\`;
const PRECACHE_URLS = ${JSON.stringify(precacheList, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE_URLS.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (error) {
        /* A single unavailable asset should not prevent offline reading. */
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('tongjian-shufang-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) cache.put(request, fresh.clone());
        return fresh;
      } catch (error) {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        const fallback = await cache.match('/');
        if (fallback) return fallback;
        return new Response('离线状态，且该页面尚未缓存。', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      return new Response('', { status: 504 });
    }
  })());
});
`;
fs.writeFileSync(path.join(root, 'sw.js'), swSource, 'utf8');

console.log(`Generated ${generated.length} volume page(s): ${generated.join(', ')}`);
console.log(`Updated sitemap.xml (${volumes.length} URLs, lastmod ${today})`);
console.log(`Updated sw.js (cache version ${swVersion}, ${precacheList.length} precached URLs)`);
