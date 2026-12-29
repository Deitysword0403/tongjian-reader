#!/usr/bin/env node
/**
 * Zero-dependency site build. Reads data/vol*.js and regenerates every derived
 * artifact, so adding a volume only needs this command (no manual edits to
 * app.js or index.html):
 *   node scripts/build-pages.mjs
 *
 * Outputs:
 *   data/catalog.js       lightweight volume/section/year metadata loaded at startup
 *   data/search-index*.js  two legacy scroll reader indexes
 *   data/find/*.js        lazy paged reader indexes, with a small shared folding table
 *   juan/NNN/index.html   crawlable per-volume entry pages
 *   sitemap.xml           one URL per volume
 *   sw.js                 app-shell precache + runtime caching (version from index.html)
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const SITE = 'https://www.tongjianshufang.cn';
const SEARCH_TYPES = ['标题', '正文', '胡注', '辅读', '纪年', '史论'];

const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const template = fs.readFileSync(path.join(root, 'scroll.html'), 'utf8');
const versionMatch = home.match(/reader\.js\?v=([^"']+)/);
if (!versionMatch) {
  throw new Error('index.html must reference reader.js?v=<release>.');
}
const RELEASE_VERSION = versionMatch[1];
await import('./build-find.mjs');
for (const match of (home + template).matchAll(/\?v=([^"'&\s]+)/g)) {
  if (match[1] !== RELEASE_VERSION) {
    throw new Error(`Inconsistent version in index.html or scroll.html: ?v=${match[1]} (expected ${RELEASE_VERSION}).`);
  }
}

const context = { window: {} };
vm.createContext(context);
const dataFiles = fs.readdirSync(dataDir).filter((name) => /^vol\d+\.js$/.test(name)).sort();
if (!dataFiles.length) throw new Error('No volume data files found in data/');
for (const file of dataFiles) {
  vm.runInContext(fs.readFileSync(path.join(dataDir, file), 'utf8'), context, { filename: file });
}
const volumes = context.window.TONGJIAN_VOLUME_LIST || [];
if (!volumes.length) throw new Error('No volumes found in data/');
const seenIds = new Set();
for (const volume of volumes) {
  if (!volume || typeof volume.id !== 'string' || seenIds.has(volume.id)) {
    throw new Error(`Invalid or duplicate volume id: ${volume && volume.id}`);
  }
  seenIds.add(volume.id);
  const book = path.join(root, 'book', Number(volumeNumber(volume)) + '.js');
  if (!fs.existsSync(book)) throw new Error('Missing paginated edition: ' + book);
}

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

/* ============================ 分卷入口页 ============================ */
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

/* ============================ sitemap.xml ============================ */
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

/* ============================ 轻量目录 catalog.js ============================
 * Everything the drawer, TOC, search result headers and notes list need without
 * loading any volume body: volume labels, section ids/labels and year labels.
 */
function sectionYears(section) {
  const years = [];
  section.blocks.forEach((block, index) => {
    if (block.type === 'year' && block.text) years.push({ index, text: block.text });
  });
  return years;
}

const catalog = {
  schema: 1,
  version: RELEASE_VERSION,
  volumes: volumes.map((volume) => ({
    id: volume.id,
    number: volumeNumber(volume),
    juan: volume.juan,
    ji: volume.ji,
    span: volume.span,
    title: volume.title,
    coverage: volume.coverage,
    sourceNote: volume.sourceNote,
    sections: volume.sections.map((section) => ({
      id: section.id,
      label: section.label,
      years: sectionYears(section)
    }))
  }))
};
const catalogSource = [
  `/* Generated by scripts/build-pages.mjs from data/vol*.js (release ${RELEASE_VERSION}). Do not edit by hand. */`,
  `window.TONGJIAN_CATALOG = ${JSON.stringify(catalog)};`,
  ''
].join('\n');
fs.writeFileSync(path.join(dataDir, 'catalog.js'), catalogSource, 'utf8');

/* ============================ 独立搜索索引 search-index.js ============================
 * Same entries as the original in-app buildSearchIndex(), grouped by volume and
 * section and stored as [typeIndex, hans, hantOrEmpty] tuples. Deterministic:
 * no timestamps, volume/section/entry order follows sorted data/vol*.js.
 * app.js turns each entry back into { volumeId, sectionId, type, hans, hant,
 * haystack } so grouping, labels, snippets and cross-volume jumps stay identical.
 */
function buildSearchIndex(sourceVolumes) {
  const grouped = {};
  let entryCount = 0;
  const push = (sections, sectionId, type, textPair) => {
    if (!textPair) return;
    const hans = textPair.hans || '';
    const hant = textPair.hant || hans;
    if (!hans && !hant) return;
    const typeIndex = SEARCH_TYPES.indexOf(type);
    if (typeIndex < 0) throw new Error(`Unknown search entry type: ${type}`);
    if (!sections[sectionId]) sections[sectionId] = [];
    sections[sectionId].push([typeIndex, hans, hant === hans ? '' : hant]);
    entryCount += 1;
  };
  for (const volume of sourceVolumes) {
    const sections = {};
    for (const section of volume.sections) {
      push(sections, section.id, '标题', section.label);
      for (const block of section.blocks) {
        if (block.text) {
          const type =
            block.type === 'title' || block.type === 'subtitle'
              ? '标题'
              : block.type === 'king' || block.type === 'year'
                ? '纪年'
                : '正文';
          push(sections, section.id, type, block.text);
        }
        if (block.gloss) push(sections, section.id, '辅读', block.gloss);
        for (const segment of block.segments || []) {
          if (segment.type === 'hu') {
            push(sections, section.id, '胡注', segment);
            if (segment.gloss) push(sections, section.id, '辅读', segment.gloss);
          } else {
            push(sections, section.id, block.type === 'comment' ? '史论' : '正文', segment);
          }
        }
      }
    }
    grouped[volume.id] = sections;
  }
  return { version: RELEASE_VERSION, types: SEARCH_TYPES, entryCount, volumes: grouped };
}

const searchIndex = buildSearchIndex(volumes);
// Keep each file below Cloudflare's 25 MiB limit, preserving volume order.
const searchVolumes = Object.entries(searchIndex.volumes);
const middle = Math.ceil(searchVolumes.length / 2);
const searchSources = [searchVolumes.slice(0, middle), searchVolumes.slice(middle)].map((rows, i) => {
  const part = { ...searchIndex, volumes: Object.fromEntries(rows) };
  const source = '/* Generated index. entryCount spans both parts. */\nwindow.TONGJIAN_SEARCH_PART_' + (i + 1) + ' = ' + JSON.stringify(part) + ';\n';
  if (Buffer.byteLength(source) > 25 * 1024 * 1024) throw new Error('Search index part too large');
  fs.writeFileSync(path.join(dataDir, i ? 'search-index-2.js' : 'search-index.js'), source, 'utf8');
  return source;
});


/* ============================ sw.js ============================
 * App-shell precache only. Volume data (except the volume of pages open while
 * installing), the search index and individual font subsets are cached lazily
 * by the runtime fetch handler when a controlled page requests them.
 */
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

const defaultVolumeMatch = template.match(/data-default-volume="([^"]+)"/);
const defaultVolumeId = defaultVolumeMatch ? defaultVolumeMatch[1] : 'vol-001';
const defaultVolume = volumes.find((volume) => volume.id === defaultVolumeId);
if (!defaultVolume) throw new Error(`Default volume ${defaultVolumeId} is missing from data/`);

// Only include public resources used by the two readers, never the source artwork
// that may be present locally under assets/. Book files and fonts stay lazy.
const precache = new Set(['/', '/scroll.html', '/desk.png', '/paper.png', '/ink.png',
  '/assets/desk-bg.jpg', '/assets/hero-cover.jpg', '/assets/ink-corner.jpg', '/assets/xuan-paper.jpg',
  '/assets/icon-512.png', ...collectLocalResources(home), ...collectLocalResources(template)]);
const precacheList = [...precache].sort();
for (const url of precacheList) {
  if (url !== '/' && !fs.existsSync(path.join(root, url.split('?')[0]))) throw new Error('Missing site resource: ' + url);
  if (url.startsWith('/book/') || url.startsWith('/lookup-data.js')) throw new Error('Lazy resource in shell: ' + url);
  if (/\.woff2(?:$|\?)/i.test(url)) throw new Error(`Font subsets must not be precached: ${url}`);
  if (/\/data\/vol\d+\.js/i.test(url)) throw new Error(`Volume data must not be precached: ${url}`);
  if (/search-index/i.test(url)) throw new Error(`Search index must not be precached: ${url}`);
  if (/^\/data\/find\/(?!fold\.js)/.test(url)) throw new Error(`Search shard must not be precached: ${url}`);
  if (/^\/juan\//.test(url)) throw new Error(`Volume pages must not be precached: ${url}`);
}

const swSource = `/* Generated by scripts/build-pages.mjs. Do not edit by hand. */
const CACHE_VERSION = ${JSON.stringify(RELEASE_VERSION)};
const CACHE_PREFIX = 'tongjian-shufang-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const DEFAULT_VOLUME_ID = ${JSON.stringify(defaultVolume.id)};

/* App shell only: shell HTML/CSS/JS, catalog, manifest, images and fonts.css.
 * Volume bodies, the search index and individual font subsets are cached on demand. */
const PRECACHE_URLS = ${JSON.stringify(precacheList, null, 2)};

async function cachePut(cache, request, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  try {
    await cache.put(request, response.clone());
  } catch (error) {
    /* Cache quota or partial responses must never break online reading. */
  }
}

function volumeIdFromPath(pathname) {
  const match = pathname.match(/^\\/juan\\/(\\d+)\\/(?:index\\.html)?$/);
  if (match) return 'vol-' + match[1];
  if (pathname === '/scroll' || pathname === '/scroll.html') return DEFAULT_VOLUME_ID;
  return '';
}

/* Cache the volume data of pages that are open while this worker installs, so
 * the very first visited page is readable offline without precaching all volumes. */
async function warmOpenPages(cache) {
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    const ids = new Set();
    for (const client of clients) {
      try {
        const id = volumeIdFromPath(new URL(client.url).pathname);
        if (id) ids.add(id);
      } catch (error) {
        /* ignore malformed client URLs */
      }
    }
    await Promise.all([...ids].map(async (id) => {
      const number = id.replace(/^vol-/, '');
      const url = '/data/vol' + number + '.js?v=' + encodeURIComponent(CACHE_VERSION);
      try {
        if (await cache.match(url)) return;
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (error) {
        /* Offline or missing volume: the page handles the load failure itself. */
      }
    }));
  } catch (error) {
    /* clients API unavailable: runtime caching still covers controlled visits. */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE_URLS.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'no-cache' }));
      } catch (error) {
        /* A single unavailable asset should not prevent offline reading. */
      }
    }));
    await warmOpenPages(cache);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function offlineShellFallback(cache, pathname) {
  const legacy = volumeIdFromPath(pathname);
  const shell = await cache.match(legacy ? '/scroll.html' : '/');
  if (!shell) return null;
  try {
    let html = await shell.text();
    if (legacy) html = html.replace('data-default-volume="' + DEFAULT_VOLUME_ID + '"', 'data-default-volume="' + legacy + '"');
    /* Served at an unvisited nested URL such as /juan/099/, the root shell needs
     * a root <base> so its relative shell/data URLs still resolve. */
    if (!/<base\\b/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, '<head$1>\\n  <base href="/" />');
    }
    return new Response(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    return null;
  }
}

async function handleNavigate(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && !fresh.redirected) await cachePut(cache, request, fresh);
    return fresh;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const fallback = await offlineShellFallback(cache, new URL(request.url).pathname);
    if (fallback) return fallback;
    return new Response('离线状态，且该页面尚未缓存。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) await cachePut(cache, request, response);
    return response;
  } catch (error) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }
  event.respondWith(handleAsset(request));
});
`;
fs.writeFileSync(path.join(root, 'sw.js'), swSource, 'utf8');

console.log(`Generated data/catalog.js (${volumes.length} volumes, ${(Buffer.byteLength(catalogSource) / 1024).toFixed(1)} KB)`);
console.log(
  `Generated two search index files (${searchIndex.entryCount} entries, ${(searchSources.reduce((sum, source) => sum + Buffer.byteLength(source), 0) / 1024 / 1024).toFixed(2)} MB)`
);
console.log(`Generated ${generated.length} volume page(s): ${generated.join(', ')}`);
console.log(`Updated sitemap.xml (${volumes.length} URLs, lastmod ${today})`);
console.log(
  `Updated sw.js (cache version ${RELEASE_VERSION}, ${precacheList.length} precached shell URLs; volumes/search/fonts cached on demand)`
);
