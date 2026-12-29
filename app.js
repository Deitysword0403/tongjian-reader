(() => {
  'use strict';

  // 轻量目录（卷次、章节、纪年元数据）随页面启动加载；各卷正文由 loadVolumeData 按当前卷注入，
  // 搜索索引只在用户实际检索时才加载，因此首屏不会请求其它卷或全书索引。
  const CATALOG =
    window.TONGJIAN_CATALOG && Array.isArray(window.TONGJIAN_CATALOG.volumes)
      ? window.TONGJIAN_CATALOG
      : null;
  // 兼容旧版“所有卷脚本预先加载”的页面结构；正常构建产物不依赖此分支。
  const LEGACY_VOLUMES = Array.isArray(window.TONGJIAN_VOLUME_LIST)
    ? window.TONGJIAN_VOLUME_LIST
    : [];
  const VOLUMES = CATALOG ? CATALOG.volumes : LEGACY_VOLUMES;
  if (!VOLUMES.length) {
    const content = document.getElementById('reader-content');
    if (content) content.textContent = '站点目录数据缺失，请刷新页面重试。';
    return;
  }
  const pageVolumeId = document.documentElement.dataset.defaultVolume || VOLUMES[0].id;
  let hashVolumeId = '';
  try {
    hashVolumeId = decodeURIComponent((window.location.hash || '').replace(/^#\/?/, ''));
  } catch {
    hashVolumeId = '';
  }
  if (hashVolumeId && hashVolumeId !== pageVolumeId) {
    const read = readRoute(hashVolumeId);
    const hashVolume = getVolumeMeta(read?.volumeId || hashVolumeId);
    if (hashVolume && hashVolume.id !== pageVolumeId) {
      const url = new URL(getVolumeHref(hashVolume), document.baseURI);
      if (read) url.hash = hashVolumeId;
      window.location.replace(url.href);
      return;
    }
  }
  let DATA = VOLUMES.find((volume) => volume.id === pageVolumeId) || VOLUMES[0];
  let volumeLoaded = hasFullVolumeData(DATA);
  let volumeLoadFailed = false;
  if (!volumeLoaded) {
    const preloaded = findLoadedVolume(DATA.id);
    if (preloaded) {
      DATA = preloaded;
      volumeLoaded = true;
    }
  }

  const ASSET_VERSION = detectAssetVersion();
  const loadedVolumes = new Map();
  const scriptLoads = new Map();

  function detectAssetVersion() {
    if (CATALOG && CATALOG.version) return String(CATALOG.version);
    const script = document.querySelector('script[src*="app.js"]');
    if (script && script.src) {
      try {
        return new URL(script.src).searchParams.get('v') || '';
      } catch {
        return '';
      }
    }
    return '';
  }

  function withVersion(path) {
    if (!ASSET_VERSION) return path;
    return `${path}${path.includes('?') ? '&' : '?'}v=${encodeURIComponent(ASSET_VERSION)}`;
  }

  function getVolumeMeta(volumeId) {
    return VOLUMES.find((volume) => volume.id === volumeId) || null;
  }

  function getSectionMeta(volumeOrId, sectionId) {
    const volume = typeof volumeOrId === 'string' ? getVolumeMeta(volumeOrId) : volumeOrId;
    if (!volume || !Array.isArray(volume.sections)) return null;
    return volume.sections.find((section) => section.id === sectionId) || null;
  }

  function hasFullVolumeData(volume) {
    return Boolean(
      volume &&
        Array.isArray(volume.sections) &&
        volume.sections.some((section) => Array.isArray(section.blocks))
    );
  }

  function findLoadedVolume(volumeId) {
    const list = Array.isArray(window.TONGJIAN_VOLUME_LIST) ? window.TONGJIAN_VOLUME_LIST : [];
    const loaded = list.find((volume) => volume && volume.id === volumeId);
    if (loaded && hasFullVolumeData(loaded)) return loaded;
    const number = String(volumeId || '').replace(/^vol-/, '');
    const fallback = number ? window[`TONGJIAN_VOL${number}`] : null;
    return fallback && fallback.id === volumeId && hasFullVolumeData(fallback) ? fallback : null;
  }

  function loadScript(url, key) {
    if (scriptLoads.has(key)) return scriptLoads.get(key);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.dataset.lazyKey = key;
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener(
        'error',
        () => {
          script.remove();
          scriptLoads.delete(key);
          reject(new Error(`无法载入 ${url}`));
        },
        { once: true }
      );
      document.head.appendChild(script);
    });
    scriptLoads.set(key, promise);
    return promise;
  }

  function loadVolumeData(volumeId) {
    if (loadedVolumes.has(volumeId)) return Promise.resolve(loadedVolumes.get(volumeId));
    const preloaded = findLoadedVolume(volumeId);
    if (preloaded) {
      loadedVolumes.set(volumeId, preloaded);
      return Promise.resolve(preloaded);
    }
    const meta = getVolumeMeta(volumeId);
    const number = meta ? String(meta.id).replace(/^vol-/, '') : '';
    if (!meta || !/^\d+$/.test(number)) {
      return Promise.reject(new Error(`未知卷次：${volumeId}`));
    }
    const key = `volume:${volumeId}`;
    return loadScript(withVersion(`data/vol${number}.js`), key)
      .then(() => {
        const loaded = findLoadedVolume(volumeId);
        if (!loaded) throw new Error(`卷次数据格式无效：${volumeId}`);
        loadedVolumes.set(volumeId, loaded);
        return loaded;
      })
      .catch((error) => {
        scriptLoads.delete(key);
        throw error;
      });
  }

  function buildYearsFromBlocks(section) {
    const years = [];
    (section.blocks || []).forEach((block, index) => {
      if (block.type === 'year' && block.text) years.push({ index, text: block.text });
    });
    return years;
  }

  function getTocSections() {
    if (volumeLoaded && Array.isArray(DATA.sections)) {
      return DATA.sections.map((section) => ({
        id: section.id,
        label: section.label,
        years: buildYearsFromBlocks(section)
      }));
    }
    const meta = getVolumeMeta(DATA.id) || DATA;
    return (meta.sections || []).map((section) => ({
      id: section.id,
      label: section.label,
      years: (section.years || []).map((year) => ({ index: year.index, text: year.text }))
    }));
  }
  const STORAGE_KEY = 'tongjian_reader_prefs_v1';
  const POSITIONS_KEY = 'tongjian_reader_positions_v1';
  const ANNOTATIONS_KEY = 'tongjian_annotations_v1';

  const FRAMES = ['wusi', 'zhusi', 'plain'];
  const THEMES = ['xuan', 'ivory', 'ink'];
  const NOTE_MODES = ['inline', 'click', 'hidden'];

  const UI = {
    frame: { wusi: '乌丝栏', zhusi: '朱丝栏', plain: '素笺' },
    theme: { xuan: '宣纸', ivory: '牙白', ink: '松烟' },
    notes: { inline: '夹注', click: '点注', hidden: '无注' },
    zhu: '朱墨',
    quote: '书摘',
    brandSeal: '鉴',
    brandTitle: '通鉴书房',
    brandSub: '资治通鉴 · 卷一 · 周纪一',
    bxTitle: '资治通鉴',
    bxJuan: '卷一 · 周纪一',
    prev: '‹ 上一叶',
    next: '下一叶 ›',
    hintV: '竖排右起 · 滚轮／方向键翻叶 · 点胡注看辅读 · 点左上「目录」开合 · 自动记位',
    hintH: '横排现代模式 · 方向键／空格翻页 · 点左上「目录」开合 · 可切回「竖」· 自动记位',
    drawerHeading: '通鉴书房 · 卷一目录',
    lblToc: '章节跳转',
    lblSource: '底本与版权声明',
    sourceText:
      '本页为《资治通鉴》卷一（周纪一）全文。正文与胡三省音注均属公有领域古籍；本站仅取原文与旧注，未采用底本的现代译文或校勘记。标点、分段与繁简对应为试行整理版，尚待以古刻本影像复核。',
    popoverTag: '胡三省音注',
    commentTag: '司马光史论',
    glossBadge: '今译参考 · 辅读',
    noteBadge: '注',
    quoteModalTitle: '竖排书摘卡片（适合发小红书／朋友圈）',
    downloadQuote: '下载高清 PNG',
    modalTip: '提示：可先切换「朱丝栏／乌丝栏」与「宣纸／松烟」再打开书摘，卡片会同步风格。',
    folioPrefix: '叶 ',
    folioTotal: (c, t) => `叶 ${toZhNum(c)} / 共 ${toZhNum(t)} 叶`,
    quotePick: (i) => `金句 ${toZhNum(i + 1)}`
  };

  function toZhNum(n) {
    const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (n <= 0) return '〇';
    if (n < 10) return digits[n];
    if (n === 10) return '十';
    if (n < 20) return '十' + digits[n % 10];
    if (n < 100) {
      const t = Math.floor(n / 10);
      const r = n % 10;
      return digits[t] + '十' + (r ? digits[r] : '');
    }
    return String(n);
  }

  function loadPrefs() {
    const isNarrow = window.innerWidth <= 680;
    const defaults = {
      mode: isNarrow ? 'horizontal' : 'vertical',
      script: 'hant',
      notes: 'inline',
      frame: 'wusi',
      theme: 'xuan',
      zhu: true,
      size: 'md',
      volumeId: VOLUMES[0].id
    };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return { ...defaults, ...saved };
    } catch {
      return defaults;
    }
  }

  const state = {
    ...loadPrefs(),
    volumeId: pageVolumeId,
    quoteIndex: 0
  };
  state.volumeId = DATA.id;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stylePanelOpen = false;
  let suppressPositionSave = false;
  let positionSaveTimer = 0;
  let searchIndex = null;
  let searchIndexPromise = null;
  let searchIndexStatus = 'idle';
  let annotations = [];
  let pendingSelection = null;
  let selectionTimer = 0;
  let toastTimer = 0;
  let lastPopoverTrigger = null;
  let lastFocusBeforeDrawer = null;
  let lastFocusBeforeQuote = null;
  const readingBlocks = [];
  let arrival = null;

  function prefersReducedMotion() {
    return motionQuery.matches;
  }

  const els = {
    root: document.documentElement,
    brandSeal: document.getElementById('brand-seal'),
    brandTitle: document.getElementById('brand-title'),
    brandSub: document.getElementById('brand-sub'),
    bxTitle: document.getElementById('bx-title'),
    bxJuan: document.getElementById('bx-juan'),
    bxPage: document.getElementById('bx-page'),
    viewport: document.getElementById('reader-viewport'),
    content: document.getElementById('reader-content'),
    progressFill: document.getElementById('progress-fill'),
    pageIndicator: document.getElementById('page-indicator'),
    navHint: document.getElementById('nav-hint'),
    btnToc: document.getElementById('btn-toc'),
    btnNotes: document.getElementById('btn-notes'),
    btnFrame: document.getElementById('btn-frame'),
    btnTheme: document.getElementById('btn-theme'),
    btnZhu: document.getElementById('btn-zhu'),
    btnStyle: document.getElementById('btn-style'),
    stylePanel: document.getElementById('style-panel'),
    btnQuote: document.getElementById('btn-quote'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    backdrop: document.getElementById('backdrop'),
    drawer: document.getElementById('drawer'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    drawerHeading: document.getElementById('drawer-heading'),
    lblVolumes: document.getElementById('lbl-volumes'),
    volumeList: document.getElementById('volume-list'),
    volumeStep: document.getElementById('volume-step'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    searchSummary: document.getElementById('search-summary'),
    searchResults: document.getElementById('search-results'),
    btnAddBookmark: document.getElementById('btn-add-bookmark'),
    notesList: document.getElementById('notes-list'),
    btnExportNotes: document.getElementById('btn-export-notes'),
    notesImport: document.getElementById('notes-import-input'),
    selectionToolbar: document.getElementById('selection-toolbar'),
    btnHighlight: document.getElementById('btn-highlight'),
    btnAnnotate: document.getElementById('btn-annotate'),
    noteModal: document.getElementById('note-modal'),
    noteQuote: document.getElementById('note-quote'),
    noteTextarea: document.getElementById('note-textarea'),
    btnCloseNote: document.getElementById('btn-close-note'),
    btnSaveNote: document.getElementById('btn-save-note'),
    toast: document.getElementById('reader-toast'),
    lblToc: document.getElementById('lbl-toc'),
    tocList: document.getElementById('toc-list'),
    lblSource: document.getElementById('lbl-source'),
    sourceText: document.getElementById('source-text'),
    popover: document.getElementById('note-popover'),
    popoverTag: document.getElementById('popover-tag'),
    popoverRaw: document.getElementById('popover-raw'),
    popoverGlossWrap: document.getElementById('popover-gloss-wrap'),
    glossBadge: document.getElementById('gloss-badge'),
    popoverGloss: document.getElementById('popover-gloss'),
    btnClosePopover: document.getElementById('btn-close-popover'),
    quoteModal: document.getElementById('quote-modal'),
    quoteModalTitle: document.getElementById('quote-modal-title'),
    btnCloseQuote: document.getElementById('btn-close-quote'),
    quotePicker: document.getElementById('quote-picker'),
    quoteCanvas: document.getElementById('quote-canvas'),
    btnDownloadQuote: document.getElementById('btn-download-quote'),
    modalTip: document.getElementById('modal-tip')
  };

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: state.mode,
          script: state.script,
          notes: state.notes,
          frame: state.frame,
          theme: state.theme,
          zhu: state.zhu,
          size: state.size,
          volumeId: state.volumeId
        })
      );
    } catch {
      /* ignore storage failure */
    }
  }

  // 先用短占位块探测实际折栏位置，再把同一栏内的注合为一对。
  // 两遍使用相同的行数与边距，排好后正文、批注锚点不应移动。
  const noteText = new WeakMap();
  const opening = /[《「『〈（【〔［“‘]/u;
  const closing = /[，。！？；：、︰》」』〉）】〕］”’]/u;

  function breakCost(chars, at) {
    if (at === chars.length) return 0;
    return (opening.test(chars[at - 1]) || closing.test(chars[at])) ? 100 : 0;
  }

  function noteChunks(chars, cap) {
    const chunks = [];
    for (let start = 0; start < chars.length;) {
      let end = Math.min(start + cap, chars.length);
      if (end < chars.length) {
        if (chars.length - end <= 2) end -= 2;
        while (end > start + 3 && breakCost(chars, end)) end--;
      }
      const part = chars.slice(start, end);
      let rows = Math.ceil(part.length / 2);
      if (part.length > 2 && part.length % 2 === 0 && breakCost(part, rows)) rows++;
      chunks.push({ start, end, rows });
      start = end;
    }
    return chunks;
  }

  function noteMidpoint(chars, rows) {
    if (chars.length < 2) return chars.length;
    let best = 0, score = Infinity;
    for (let i = Math.max(1, chars.length - rows); i <= Math.min(rows, chars.length - 1); i++) {
      const cost = breakCost(chars, i) + Math.abs(chars.length - 2 * i) + (i * 2 < chars.length ? 0.5 : 0);
      if (cost < score) { score = cost; best = i; }
    }
    return best;
  }

  function pairBox(group, length) {
    const pair = document.createElement('span');
    pair.className = 'hu-pair';
    if (group.start === 0) pair.classList.add('is-first');
    if (group.end === length) pair.classList.add('is-last');
    pair.style.inlineSize = (group.rows * 1.04) + 'em';
    return pair;
  }

  function layoutNotes() {
    if (state.mode !== 'vertical' || state.notes !== 'inline' || !volumeLoaded) return;
    const styles = getComputedStyle(els.content);
    const cap = Math.max(3, Math.min(11, 2 * Math.floor(els.content.clientHeight /
      (parseFloat(styles.getPropertyValue('--note-size')) * 1.04)) - 3));
    const jobs = Array.from(els.content.querySelectorAll('.hu-note'), el => {
      const chars = Array.from(noteText.get(el));
      const chunks = noteChunks(chars, cap);
      el.replaceChildren(...chunks.map(chunk => pairBox(chunk, chars.length)));
      return { el, chars, chunks, groups: [] };
    });
    // 必须先处理整卷的测量，再改写节点，避免每条注都触发一次排版。
    mergeNoteColumns(jobs);
    // 正文的后备字形换成站内字体时，原先分栏的小列可能重新相邻。
    // 只合并发生回流的注，不动正文与其余批注。
    if (document.fonts) {
      document.fonts.ready.then(() => {
        if (state.mode !== 'vertical' || state.notes !== 'inline') return;
        const active = jobs.filter(job => job.el.isConnected && job.groups.length > 1 &&
          job.el.firstChild === job.first);
        if (active.length) {
          const changed = mergeNoteColumns(active, true);
          if (changed) applyHighlights();
        }
      });
    }
  }

  function mergeNoteColumns(jobs, recheck = false) {
    const changed = [];
    for (const job of jobs) {
      const { el } = job;
      const chunks = recheck ? job.groups : job.chunks;
      const groups = [];
      chunks.forEach((chunk, i) => {
        const x = el.children[i].getBoundingClientRect().right;
        const prev = groups[groups.length - 1];
        if (prev && Math.abs(prev.x - x) < 1) {
          prev.end = chunk.end;
          prev.rows += chunk.rows;
        } else groups.push({ ...chunk, x });
      });
      if (!recheck || groups.length < chunks.length) {
        job.groups = groups;
        changed.push(job);
      }
    }
    for (const job of changed) {
      const { el, chars, groups } = job;
      el.replaceChildren(...groups.map(group => {
        const pair = pairBox(group, chars.length);
        const part = chars.slice(group.start, group.end);
        const mid = noteMidpoint(part, group.rows);
        for (const col of [part.slice(0, mid), part.slice(mid)]) {
          if (!col.length) continue;
          const span = document.createElement('span');
          span.className = 'hu-col';
          span.textContent = col.join('');
          pair.appendChild(span);
        }
        return pair;
      }));
      job.first = el.firstChild;
    }
    return changed.length;
  }


  function buildHuNoteNodes(seg) {
    const frag = document.createDocumentFragment();
    // 仅原注内容跟随繁简切换；今译辅读始终保持简体
    const rawText = seg[state.script];
    const glossText = seg.gloss ? seg.gloss.hans : '';
    const noteLabel = `${UI.popoverTag}：${rawText.slice(0, 28)}${rawText.length > 28 ? '…' : ''}`;

    // 双行夹注实体
    const noteEl = document.createElement('span');
    noteEl.className = 'hu-note';
    noteEl.setAttribute('role', 'button');
    noteEl.setAttribute('tabindex', '0');
    noteEl.setAttribute('aria-label', noteLabel);
    noteEl.setAttribute('aria-haspopup', 'dialog');

    noteText.set(noteEl, rawText);
    noteEl.textContent = rawText;

    const openNote = (ev, trigger) => {
      ev.stopPropagation();
      const fromKeyboard = ev.type === 'keydown' || ev.detail === 0;
      showPopover(UI.popoverTag, rawText, glossText, { trigger, focus: fromKeyboard });
    };

    noteEl.addEventListener('click', (e) => openNote(e, noteEl));
    noteEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openNote(e, noteEl);
      }
    });

    frag.appendChild(noteEl);

    // 「点注」模式的小红标（界面保持简体）
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'hu-badge';
    badge.textContent = UI.noteBadge;
    badge.title = UI.popoverTag;
    badge.setAttribute('aria-label', noteLabel);
    badge.setAttribute('aria-haspopup', 'dialog');
    badge.addEventListener('click', (e) => openNote(e, badge));
    frag.appendChild(badge);

    return frag;
  }

  function renderContent() {
    hidePopover();
    readingBlocks.length = 0;
    arrival = null;
    els.content.innerHTML = '';
    if (!volumeLoaded) {
      const placeholder = document.createElement('p');
      placeholder.className = 'v-meta reader-loading';
      placeholder.setAttribute('role', 'status');
      placeholder.textContent = volumeLoadFailed
        ? '本卷正文载入失败，请确认网络后刷新重试。'
        : '正在载入本卷正文…';
      els.content.appendChild(placeholder);
      return;
    }

    DATA.sections.forEach((sec, secIdx) => {
      const anchor = document.createElement('span');
      anchor.className = 'sec-anchor';
      anchor.id = sec.id;
      els.content.appendChild(anchor);

      sec.blocks.forEach((block, blockIndex) => {
        const blockId = `${sec.id}-b${blockIndex}`;
        const stampBlock = (element) => {
          readingBlocks.push({ element, block });
          element.id = blockId;
          element.dataset.blockKey = blockId;
          element.dataset.sectionId = sec.id;
          return element;
        };
        if (block.type === 'title') {
          const h = document.createElement('h2');
          h.className = 'v-title';
          h.textContent = block.text[state.script];
          stampBlock(h);
          els.content.appendChild(h);
        } else if (block.type === 'subtitle') {
          const p = document.createElement('p');
          p.className = 'v-subtitle';
          p.textContent = block.text[state.script];
          stampBlock(p);
          els.content.appendChild(p);
        } else if (block.type === 'meta') {
          const p = document.createElement('p');
          p.className = 'v-meta';
          p.textContent = block.text[state.script];
          stampBlock(p);
          els.content.appendChild(p);
        } else if (block.type === 'author') {
          const p = document.createElement('p');
          p.className = 'v-author';
          p.textContent = block.text[state.script];
          stampBlock(p);
          els.content.appendChild(p);
        } else if (block.type === 'king') {
          const h = document.createElement('h3');
          h.className = 'v-king';
          h.textContent = block.text[state.script];
          stampBlock(h);
          els.content.appendChild(h);
        } else if (block.type === 'year') {
          const p = document.createElement('p');
          p.className = 'v-year';
          p.textContent = block.text[state.script];
          stampBlock(p);
          els.content.appendChild(p);
        } else if (block.type === 'paragraph' || block.type === 'comment') {
          const p = document.createElement('p');
          p.className = block.type === 'comment' ? 'v-comment' : 'v-paragraph';
          stampBlock(p);

          block.segments.forEach((seg) => {
            if (seg.type === 'text' || seg.type === 'ellipsis') {
              p.appendChild(document.createTextNode(seg[state.script]));
            } else if (seg.type === 'lead') {
              const span = document.createElement('span');
              span.className = 'comment-lead';
              span.textContent = seg[state.script];
              if (block.gloss) {
                span.style.cursor = 'pointer';
                span.title = UI.glossBadge;
                span.setAttribute('role', 'button');
                span.setAttribute('tabindex', '0');
                span.setAttribute('aria-haspopup', 'dialog');
                const openComment = (ev) => {
                  ev.stopPropagation();
                  const full = block.segments.map((s) => s[state.script]).join('');
                  const fromKeyboard = ev.type === 'keydown' || ev.detail === 0;
                  showPopover(UI.commentTag, full, block.gloss.hans, {
                    trigger: span,
                    focus: fromKeyboard
                  });
                };
                span.addEventListener('click', openComment);
                span.addEventListener('keydown', (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openComment(e);
                  }
                });
              }
              p.appendChild(span);
            } else if (seg.type === 'hu') {
              p.appendChild(buildHuNoteNodes(seg));
            }
          });

          els.content.appendChild(p);
        }
      });

      if (secIdx < DATA.sections.length - 1) {
        const sp = document.createElement('span');
        sp.className = 'section-spacer';
        els.content.appendChild(sp);
      }
    });

    layoutNotes();
    applyHighlights();
  }

  // 渲染目录（导航界面始终保持简体）。正文未载入时直接使用轻量目录的章节与纪年元数据。
  function renderToc() {
    if (!els.tocList) return;
    els.tocList.innerHTML = '';
    getTocSections().forEach((sec) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item-btn';
      btn.textContent = sec.label.hans;
      btn.dataset.sectionId = sec.id;
      btn.addEventListener('click', () => {
        closeDrawer({ restoreFocus: false });
        jumpToElement(sec.id);
      });
      li.appendChild(btn);
      if (sec.years && sec.years.length) {
        const sublist = document.createElement('ul');
        sublist.className = 'toc-sublist';
        sec.years.forEach(({ index, text }) => {
          const subItem = document.createElement('li');
          const subButton = document.createElement('button');
          subButton.type = 'button';
          subButton.className = 'toc-sub-btn';
          subButton.textContent = text.hans;
          subButton.addEventListener('click', () => {
            closeDrawer({ restoreFocus: false });
            jumpToElement(`${sec.id}-b${index}`);
          });
          subItem.appendChild(subButton);
          sublist.appendChild(subItem);
        });
        li.appendChild(sublist);
      }
      els.tocList.appendChild(li);
    });
  }

  function applyUI() {
    // 界面语言固定简体，正文/注释繁简独立通过 data-script 控制
    els.root.lang = 'zh-Hans';
    els.root.dataset.mode = state.mode;
    els.root.dataset.script = state.script;
    els.root.dataset.notes = state.notes;
    els.root.dataset.frame = state.frame;
    els.root.dataset.theme = state.theme;
    els.root.dataset.size = state.size;
    els.root.dataset.zhu = state.zhu ? 'on' : 'off';

    document.querySelectorAll('[data-set-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setMode === state.mode);
    });
    document.querySelectorAll('[data-set-script]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setScript === state.script);
    });
    document.querySelectorAll('[data-set-size]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setSize === state.size);
    });

    const juan = DATA.juan.hans;
    const ji = DATA.ji.hans;
    els.brandSeal.textContent = UI.brandSeal;
    els.brandTitle.textContent = UI.brandTitle;
    els.brandSub.textContent = `资治通鉴 · ${juan} · ${ji}`;
    els.bxTitle.textContent = DATA.title.hans || UI.bxTitle;
    els.bxJuan.textContent = `${juan} · ${ji}`;
    els.btnNotes.textContent = UI.notes[state.notes];
    els.btnNotes.classList.toggle('is-active', state.notes !== 'hidden');
    els.btnFrame.textContent = UI.frame[state.frame];
    els.btnTheme.textContent = UI.theme[state.theme];
    els.btnZhu.textContent = UI.zhu;
    els.btnZhu.classList.toggle('is-active', state.zhu);
    els.btnQuote.textContent = UI.quote;
    els.btnPrev.textContent = UI.prev;
    els.btnNext.textContent = UI.next;
    els.navHint.textContent = state.mode === 'vertical' ? UI.hintV : UI.hintH;
    els.drawerHeading.textContent = `${UI.brandTitle} · ${juan}目录`;
    if (els.lblVolumes) els.lblVolumes.textContent = '卷次';
    els.lblToc.textContent = UI.lblToc;
    els.lblSource.textContent = UI.lblSource;
    els.sourceText.textContent = getSourceText();
    els.glossBadge.textContent = UI.glossBadge;
    els.quoteModalTitle.textContent = UI.quoteModalTitle;
    els.btnDownloadQuote.textContent = UI.downloadQuote;
    els.modalTip.textContent = UI.modalTip;
    document.title = `${UI.brandTitle} · 资治通鉴${juan}·${ji}音注竖排双行夹注在线阅读`;
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      description.setAttribute(
        'content',
        `通鉴书房专注仿古籍乌丝栏、朱丝栏竖排右起排版，原汁原味呈现《资治通鉴》${juan}${ji}正文与胡三省双行夹注。支持繁简切换、胡注显隐、宣纸护眼与书摘卡片导出。`
      );
    }
  }

  function getSourceText() {
    if (DATA.sourceNote && DATA.sourceNote.hans) return DATA.sourceNote.hans;
    const coverage = DATA.coverage === 'full' ? '全文' : '节选样本';
    return `本页为《资治通鉴》${DATA.juan.hans}（${DATA.ji.hans}）${coverage}。正文与胡三省音注均属公有领域古籍；本站仅取原文与旧注，未采用底本的现代译文或校勘记。标点、分段与繁简对应为试行整理版，尚待以古刻本影像复核。`;
  }

  function getVolumeHref(volume) {
    if (!volume) return '#';
    if (volume.id === 'vol-001') return 'scroll.html';
    const dir = `juan/${volume.id.replace(/^vol-/, '')}/`;
    return window.location.protocol === 'file:' ? `${dir}index.html` : dir;
  }

  // 两版都以整卷的块、片、片内 Unicode 码点作坐标。卷首与纪年标题的片号为 -1。
  function readRoute(hash) {
    const match = /^read\/(\d{1,3})\/(\d{1,6})\/(-1|\d{1,6})\/(\d{1,6})$/.exec(hash);
    if (!match) return null;
    return { volumeId: 'vol-' + match[1].padStart(3, '0'), n: +match[2], j: +match[3], o: +match[4] };
  }

  // 保留原有的大字文本节点，按需展开双行夹注。注号按钮和注文本体共用一个片号。
  function* readingPieces({ element, block }, target = null) {
    let j = block.text ? -1 : 0;
    for (const child of element.childNodes) {
      if (child.classList?.contains('hu-badge')) continue;
      const segment = block.segments?.[j];
      const id = segment?.type === 'hu' ? segment.id.slice(3) : '';
      const badge = id && state.notes !== 'inline' ? child.nextSibling : null;
      if (badge && target?.j === j) badge.classList.add('arrival-note');
      const root = badge || child;
      const columns = root.querySelectorAll?.('.hu-col');
      const nodes = columns?.length ? Array.from(columns, col => col.firstChild)
        : [root.nodeType === Node.TEXT_NODE ? root : root.firstChild];
      let offset = 0;
      for (const node of nodes) {
        if (!node) continue;
        const chars = Array.from(node.nodeValue);
        yield { j, id, offset, node, chars, badge };
        offset += chars.length;
      }
      j++;
    }
  }

  function readingRange({ node, chars }, start, length = 1) {
    const range = document.createRange();
    const from = chars.slice(0, start).join('').length;
    range.setStart(node, from);
    range.setEnd(node, from + chars.slice(start, start + length).join('').length);
    return range;
  }

  function showArrival(target) {
    const record = readingBlocks[target.n];
    if (!record) return false;
    for (const piece of readingPieces(record, target)) {
      if (piece.j !== target.j || !piece.chars.length) continue;
      const o = piece.badge ? 0 : target.o - piece.offset;
      if (o < 0 || o >= piece.chars.length) continue;
      const range = readingRange(piece, o, 8);
      const rect = range.getClientRects()[0];
      if (!rect) return false;
      const { vp, vertical, edge } = getReadingGeometry();
      if (vertical) setScrollInstant(vp.scrollLeft + rect.right - edge + 48, vp.scrollTop);
      else setScrollInstant(vp.scrollLeft, vp.scrollTop + rect.top - edge - 40);
      arrival = { ...target, id: piece.id, left: vp.scrollLeft, top: vp.scrollTop, range };
      if ('highlights' in CSS && typeof Highlight !== 'undefined') {
        const mark = new Highlight(range);
        CSS.highlights.set('reader-arrival', mark);
        setTimeout(() => {
          if (CSS.highlights.get('reader-arrival') === mark) CSS.highlights.delete('reader-arrival');
        }, 4800);
      }
      return true;
    }
    return false;
  }

  function stillAtArrival() {
    if (!arrival) return false;
    if (Math.abs(els.viewport.scrollLeft - arrival.left) < 2 &&
        Math.abs(els.viewport.scrollTop - arrival.top) < 2) return true;
    // 字体加载后滚动量可能由浏览器自动补偿。原字仍在起始两行内时，保留精确位置。
    const r = arrival.range.getClientRects()[0];
    if (!r) return false;
    const view = els.viewport.getBoundingClientRect();
    const distance = state.mode === 'vertical' ? view.right - r.right : r.top - view.top;
    return distance >= 0 && distance < 128;
  }

  function followReadRoute(target) {
    if (!target || target.volumeId !== DATA.id) return false;
    const block = readingBlocks[target.n]?.block;
    if (!block) return false;
    target.j = block.text ? -1 : block.segments[target.j] ? target.j : 0;
    const source = block.text || block.segments[target.j];
    if (!source?.[state.script]) return false;
    target.o = Math.min(target.o, Array.from(source[state.script]).length - 1);
    els.content.querySelector('.arrival-note')?.classList.remove('arrival-note');
    if (!showArrival(target)) return false;
    const initial = arrival;
    // 后备字形更换与双行夹注重排后重新量一次。已经往下读时不再拉回。
    document.fonts?.ready.then(() => {
      if (initial === arrival && stillAtArrival()) showArrival(target);
    });
    return true;
  }

  function visiblePosition() {
    if (!readingBlocks.length) return null;
    if (stillAtArrival()) return arrival;
    const { vertical, edge, vp } = getReadingGeometry();
    const view = vp.getBoundingClientRect();
    const inView = r => vertical ? r.left < edge && r.right > view.left : r.bottom > edge && r.top < view.bottom;
    for (const [n, record] of readingBlocks.entries()) {
      if (!inView(record.element.getBoundingClientRect())) continue;
      for (const piece of readingPieces(record)) {
        const range = document.createRange();
        range.selectNodeContents(piece.node);
        if (!inView(range.getBoundingClientRect())) continue;
        // 长段可能横跨多屏，二分找出视口起始一行或一栏的第一个字。
        let lo = 0, hi = piece.chars.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          const r = readingRange(piece, mid).getBoundingClientRect();
          const before = vertical ? (r.left + r.right) / 2 > edge : (r.top + r.bottom) / 2 < edge;
          if (before) lo = mid + 1;
          else hi = mid;
        }
        if (lo < piece.chars.length) return { n, j: piece.j, o: piece.offset + lo, id: piece.id };
      }
    }
    return null;
  }

  function refreshPagedLink() {
    const link = els.pagedLink;
    if (!link) return;
    const v = Number(DATA.id.replace(/^vol-/, ''));
    const p = visiblePosition();
    const path = [v];
    if (p) {
      path.push(p.n, p.j, p.o, 'pair');
      const block = readingBlocks[p.n].block;
      const length = Array.from((block.text || block.segments[p.j])[state.script]).length;
      if (p.id) {
        path.push(p.id, 'note', p.o, Math.min(length, p.o + 8));
      } else {
        // 翻页版的正文标记以去掉夹注后的整段为基准。
        let before = 0;
        for (let j = 0; j < p.j; j++) {
          const s = block.segments[j];
          if (s.type !== 'hu') before += Array.from(s[state.script]).length;
        }
        path.push('text', before + p.o, before + Math.min(length, p.o + 8));
      }
    }
    link.href = 'index.html#' + path.join('/');
  }

  function addPagedReaderLink() {
    if (!els.lblVolumes) return;
    const link = document.createElement('a');
    link.className = 'volume-btn';
    // 各卷入口的 <base> 与卷一同指向站点根目录，离线打开也能切换。
    els.pagedLink = link;
    refreshPagedLink();
    link.textContent = '从此处切换到翻页版';
    link.style.marginBottom = '14px';
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    link.appendChild(arrow);
    link.addEventListener('click', () => {
      refreshPagedLink();
      saveCurrentPosition();
    });
    els.lblVolumes.before(link);
  }

  function renderVolumeList() {
    if (!els.volumeList) return;
    els.volumeList.innerHTML = '';
    VOLUMES.forEach((volume) => {
      const active = volume.id === DATA.id;
      const link = document.createElement('a');
      link.className = 'volume-btn' + (active ? ' active' : '');
      link.href = getVolumeHref(volume);
      link.textContent = `${volume.juan.hans} · ${volume.ji.hans}`;
      if (active) link.setAttribute('aria-current', 'page');
      link.addEventListener('click', (event) => {
        if (active) {
          event.preventDefault();
          closeDrawer();
          return;
        }
        saveCurrentPosition();
      });
      els.volumeList.appendChild(link);
    });
    if (els.volumeStep) {
      els.volumeStep.innerHTML = '';
      const index = VOLUMES.findIndex((volume) => volume.id === DATA.id);
      const appendStep = (volume, label, title, alignRight = false) => {
        const link = document.createElement('a');
        link.className = 'volume-step-btn';
        link.href = getVolumeHref(volume);
        link.textContent = label;
        link.title = title;
        if (alignRight) link.style.marginLeft = 'auto';
        link.addEventListener('click', saveCurrentPosition);
        els.volumeStep.appendChild(link);
      };
      if (index > 0) {
        const previous = VOLUMES[index - 1];
        appendStep(previous, '‹ 上一卷', `${previous.juan.hans} · ${previous.ji.hans}`);
      }
      if (index < VOLUMES.length - 1) {
        const next = VOLUMES[index + 1];
        appendStep(next, '下一卷 ›', `${next.juan.hans} · ${next.ji.hans}`, true);
      }
    }
  }

  function escapeSearchHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeSearchRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 把生成的独立检索索引（按卷/章节分组的数组，或旧版扁平数组）
   * 还原成与原来的 buildSearchIndex() 完全一致的检索条目。
   * 仅当用户聚焦/输入检索时才通过脚本注入加载 分卷检索索引。
   */
  function normalizeSearchEntries(raw) {
    const entries = [];
    if (Array.isArray(raw)) {
      raw.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const hans = entry.hans || '';
        const hant = entry.hant || hans;
        if (!hans && !hant) return;
        entries.push({
          volumeId: entry.volumeId,
          sectionId: entry.sectionId,
          type: entry.type || '正文',
          hans,
          hant
        });
      });
    } else if (raw && raw.volumes && typeof raw.volumes === 'object') {
      const types = Array.isArray(raw.types) ? raw.types : [];
      Object.keys(raw.volumes).forEach((volumeId) => {
        const sections = raw.volumes[volumeId] || {};
        Object.keys(sections).forEach((sectionId) => {
          (sections[sectionId] || []).forEach((item) => {
            if (!Array.isArray(item)) return;
            const hans = item[1] || '';
            const hant = item[2] || hans;
            if (!hans && !hant) return;
            entries.push({
              volumeId,
              sectionId,
              type: types[item[0]] || '正文',
              hans,
              hant
            });
          });
        });
      });
    }
    return entries.map((entry) => ({
      ...entry,
      haystack: `${entry.hans}\n${entry.hant}`.toLowerCase()
    }));
  }

  function ensureSearchIndex() {
    if (searchIndex) return Promise.resolve(searchIndex);
    if (searchIndexPromise) return searchIndexPromise;
    if (window.TONGJIAN_SEARCH_INDEX) {
      searchIndex = normalizeSearchEntries(window.TONGJIAN_SEARCH_INDEX);
      searchIndexStatus = 'ready';
      return Promise.resolve(searchIndex);
    }
    searchIndexStatus = 'loading';
    searchIndexPromise = Promise.all([
      loadScript(withVersion('data/search-index.js'), 'search-index'),
      loadScript(withVersion('data/search-index-2.js'), 'search-index-2')
    ])
      .then(() => {
        const first = window.TONGJIAN_SEARCH_PART_1;
        const second = window.TONGJIAN_SEARCH_PART_2;
        if (!first || !second || first.version !== second.version) throw new Error('检索索引版本不一致');
        const combined = { ...first, volumes: { ...first.volumes, ...second.volumes } };
        const entries = normalizeSearchEntries(combined);
        if (entries.length !== combined.entryCount) throw new Error('检索索引不完整');
        if (!entries.length) throw new Error('检索索引为空');
        searchIndex = entries;
        searchIndexStatus = 'ready';
        return entries;
      })
      .catch((error) => {
        searchIndexStatus = 'error';
        searchIndexPromise = null;
        scriptLoads.delete('search-index');
        scriptLoads.delete('search-index-2');
        throw error;
      });
    return searchIndexPromise;
  }

  function requestSearchIndex() {
    if (searchIndex || searchIndexStatus === 'loading') return;
    if (searchIndexStatus === 'error') searchIndexStatus = 'idle';
    ensureSearchIndex()
      .then(() => updateSearch())
      .catch(() => updateSearch());
  }

  function makeSearchSnippet(entry, tokens) {
    let source = state.script === 'hant' ? entry.hant : entry.hans;
    const fallback = state.script === 'hant' ? entry.hans : entry.hant;
    let matchedToken = tokens.find((token) => source.toLowerCase().includes(token));
    if (!matchedToken) {
      source = fallback;
      matchedToken = tokens.find((token) => source.toLowerCase().includes(token));
    }
    if (!matchedToken) {
      return escapeSearchHtml(source.slice(0, 72)) + (source.length > 72 ? '…' : '');
    }
    const index = source.toLowerCase().indexOf(matchedToken);
    const start = Math.max(0, index - 26);
    const end = Math.min(source.length, index + matchedToken.length + 42);
    const snippet = `${start > 0 ? '…' : ''}${source.slice(start, end)}${end < source.length ? '…' : ''}`;
    const pattern = tokens
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map(escapeSearchRegExp)
      .join('|');
    if (!pattern) return escapeSearchHtml(snippet);
    const splitter = new RegExp(`(${pattern})`, 'gi');
    return snippet
      .split(splitter)
      .map((part, i) => (i % 2 ? `<mark>${escapeSearchHtml(part)}</mark>` : escapeSearchHtml(part)))
      .join('');
  }

  function updateSearch() {
    if (!els.searchInput || !els.searchResults || !els.searchSummary) return;
    const query = els.searchInput.value.trim().replace(/\s+/g, ' ');
    if (els.searchClear) els.searchClear.hidden = !query;
    els.drawer.classList.toggle('searching', Boolean(query));
    els.searchResults.innerHTML = '';
    els.searchSummary.textContent = '';
    if (!query) return;
    if (!searchIndex) {
      if (searchIndexStatus === 'error') {
        els.searchSummary.textContent = '检索索引载入失败';
        els.searchResults.innerHTML = '<div class="search-empty">请确认网络后重新点击搜索框重试。</div>';
        return;
      }
      els.searchSummary.textContent = '正在载入检索索引…';
      els.searchResults.innerHTML = '<div class="search-empty">正在载入全书检索索引，请稍候…</div>';
      requestSearchIndex();
      return;
    }
    const tokens = query.toLowerCase().split(' ').filter(Boolean);
    const groups = new Map();
    let totalMatches = 0;
    for (const entry of searchIndex) {
      if (!tokens.every((token) => entry.haystack.includes(token))) continue;
      totalMatches += 1;
      const key = `${entry.volumeId}::${entry.sectionId}`;
      let group = groups.get(key);
      if (!group) {
        group = { volumeId: entry.volumeId, sectionId: entry.sectionId, entries: [], count: 0 };
        groups.set(key, group);
      }
      group.count += 1;
      if (group.entries.length < 2) group.entries.push(entry);
    }
    const groupList = Array.from(groups.values());
    if (!groupList.length) {
      els.searchSummary.textContent = '没有找到匹配内容';
      els.searchResults.innerHTML = '<div class="search-empty">换个关键词试试，例如「商鞅」「马陵」「胡服」。</div>';
      return;
    }
    els.searchSummary.textContent = `命中 ${groupList.length} 个章节 · ${totalMatches} 处`;
    const limit = 40;
    groupList.slice(0, limit).forEach((group) => {
      const volume = getVolumeMeta(group.volumeId);
      const section = volume && getSectionMeta(volume, group.sectionId);
      if (!volume || !section) return;
      const link = document.createElement('a');
      link.className = 'search-result';
      link.href = `${getVolumeHref(volume)}#${section.id}`;
      const head = document.createElement('div');
      head.className = 'search-result-head';
      const title = document.createElement('span');
      title.className = 'search-result-title';
      title.textContent = `${volume.juan.hans} · ${section.label.hans}`;
      const type = document.createElement('span');
      type.className = 'search-result-type';
      const primaryType = (group.entries.find((entry) => entry.type !== '标题') || group.entries[0]).type;
      type.textContent = `${primaryType}${group.count > group.entries.length ? ` · ${group.count} 处` : ''}`;
      head.appendChild(title);
      head.appendChild(type);
      link.appendChild(head);
      group.entries.forEach((entry) => {
        const snippet = document.createElement('p');
        snippet.className = 'search-snippet';
        snippet.innerHTML = makeSearchSnippet(entry, tokens);
        link.appendChild(snippet);
      });
      link.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        if (volume.id === DATA.id && volumeLoaded) {
          event.preventDefault();
          closeDrawer({ restoreFocus: false });
          jumpToElement(section.id);
        } else {
          saveCurrentPosition();
        }
      });
      els.searchResults.appendChild(link);
    });
    if (groupList.length > limit) {
      const note = document.createElement('div');
      note.className = 'search-empty';
      note.textContent = `仅显示前 ${limit} 个章节，请输入更具体的关键词。`;
      els.searchResults.appendChild(note);
    }
  }

  function clearSearch() {
    if (!els.searchInput) return;
    els.searchInput.value = '';
    updateSearch();
    els.searchInput.focus();
  }

  function loadAnnotations() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ANNOTATIONS_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.volumeId === 'string' &&
          typeof item.sectionId === 'string' &&
          (item.type === 'bookmark' || item.type === 'highlight' || item.type === 'note')
      );
    } catch {
      return [];
    }
  }

  function saveAnnotations() {
    try {
      localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify(annotations));
    } catch {
      /* ignore storage failure */
    }
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') return;
    const register = () => {
      navigator.serviceWorker
        .register(new URL('sw.js', document.baseURI).href)
        .catch(() => {
          /* offline cache is optional; reading still works online */
        });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  function getVisibleTextNodes(block) {
    const nodes = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || parent.closest('.hu-badge')) return NodeFilter.FILTER_REJECT;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    let current;
    while ((current = walker.nextNode())) nodes.push(current);
    return nodes;
  }

  function applyHighlights() {
    if (!('highlights' in CSS) || typeof Highlight === 'undefined') return;
    CSS.highlights.delete('reader-highlights');
    CSS.highlights.delete('reader-notes');
    const markRanges = [];
    const noteRanges = [];
    annotations
      .filter(
        (item) =>
          (item.type === 'highlight' || item.type === 'note') &&
          item.volumeId === DATA.id &&
          typeof item.blockKey === 'string' &&
          typeof item.quote === 'string'
      )
      .forEach((item) => {
        const block = els.content.querySelector(
          `[data-block-key="${CSS.escape(item.blockKey)}"]`
        );
        if (!block) return;
        const nodes = getVisibleTextNodes(block);
        if (!nodes.length) return;
        const fullText = nodes.map((node) => node.nodeValue).join('');
        let start = Number(item.start);
        let end = Number(item.end);
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          end <= start ||
          fullText.slice(start, end) !== item.quote
        ) {
          const found = fullText.indexOf(item.quote);
          if (found < 0) return;
          start = found;
          end = found + item.quote.length;
        }
        let cursor = 0;
        let startNode = null;
        let endNode = null;
        let startOffset = 0;
        let endOffset = 0;
        for (const node of nodes) {
          const length = node.nodeValue.length;
          if (!startNode && start < cursor + length) {
            startNode = node;
            startOffset = start - cursor;
          }
          if (!endNode && end <= cursor + length) {
            endNode = node;
            endOffset = end - cursor;
          }
          cursor += length;
        }
        if (!startNode || !endNode) return;
        const range = document.createRange();
        try {
          range.setStart(startNode, startOffset);
          range.setEnd(endNode, endOffset);
        } catch {
          return;
        }
        if (item.type === 'note') noteRanges.push(range);
        else markRanges.push(range);
      });
    if (markRanges.length) CSS.highlights.set('reader-highlights', new Highlight(...markRanges));
    if (noteRanges.length) CSS.highlights.set('reader-notes', new Highlight(...noteRanges));
  }

  function renderAnnotations() {
    if (!els.notesList) return;
    els.notesList.innerHTML = '';
    const sorted = annotations.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!sorted.length) {
      const empty = document.createElement('div');
      empty.className = 'notes-empty';
      empty.textContent =
        '还没有笔记。选中正文或胡注可划线、写批注；也可以把当前进度加为书签。';
      els.notesList.appendChild(empty);
      return;
    }
    sorted.forEach((item) => {
      const volume = getVolumeMeta(item.volumeId);
      const section = volume && getSectionMeta(volume, item.sectionId);
      if (!volume || !section) return;
      const row = document.createElement('div');
      row.className = 'note-item';
      const link = document.createElement('a');
      link.className = 'note-link';
      const targetId = item.type === 'bookmark' ? item.sectionId : item.blockKey || item.sectionId;
      link.href = `${getVolumeHref(volume)}#${targetId}`;

      const head = document.createElement('div');
      head.className = 'note-item-head';
      const typeLabel = item.type === 'bookmark' ? '书签' : item.type === 'note' ? '批注' : '划线';
      const type = document.createElement('span');
      type.className = 'note-item-type';
      type.textContent = typeLabel;
      const title = document.createElement('span');
      title.className = 'note-item-title';
      title.textContent = `${volume.juan.hans} · ${section.label.hans}`;
      head.appendChild(type);
      head.appendChild(title);
      link.appendChild(head);

      const quote = document.createElement('p');
      quote.className = 'note-item-quote';
      quote.textContent =
        item.type === 'bookmark'
          ? `阅读进度 ${Math.round(Number(item.progress || 0) * 100)}%`
          : `「${item.quote.length > 72 ? `${item.quote.slice(0, 72)}…` : item.quote}」`;
      link.appendChild(quote);
      if (item.type === 'note' && item.note) {
        const note = document.createElement('p');
        note.className = 'note-item-note';
        note.textContent = item.note;
        link.appendChild(note);
      }
      link.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        if (volume.id === DATA.id && volumeLoaded) {
          event.preventDefault();
          closeDrawer({ restoreFocus: false });
          if (item.type === 'bookmark') {
            restoreReadingPosition({ sectionId: item.sectionId, progress: item.progress });
            updateProgress();
            els.viewport.focus({ preventScroll: true });
          } else {
            jumpToElement(targetId);
          }
        } else {
          saveCurrentPosition();
        }
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'note-delete';
      remove.setAttribute('aria-label', `删除${typeLabel}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        annotations = annotations.filter((entry) => entry.id !== item.id);
        saveAnnotations();
        renderAnnotations();
        applyHighlights();
        showToast('已删除笔记');
      });
      row.appendChild(link);
      row.appendChild(remove);
      els.notesList.appendChild(row);
    });
  }

  function hideSelectionToolbar(clearPending = true) {
    if (els.selectionToolbar) els.selectionToolbar.hidden = true;
    if (clearPending) pendingSelection = null;
  }

  function captureSelection() {
    if (!els.selectionToolbar || !els.content) return;
    if (els.noteModal && !els.noteModal.hidden) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      hideSelectionToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    if (!els.content.contains(range.commonAncestorContainer)) {
      hideSelectionToolbar();
      return;
    }
    if (
      range.startContainer.nodeType !== Node.TEXT_NODE ||
      range.endContainer.nodeType !== Node.TEXT_NODE
    ) {
      hideSelectionToolbar();
      return;
    }
    const startBlock = range.startContainer.parentElement.closest('[data-block-key]');
    const endBlock = range.endContainer.parentElement.closest('[data-block-key]');
    if (!startBlock || startBlock !== endBlock) {
      hideSelectionToolbar();
      return;
    }
    const nodes = getVisibleTextNodes(startBlock);
    let start = -1;
    let end = -1;
    let cursor = 0;
    for (const node of nodes) {
      if (node === range.startContainer) start = cursor + range.startOffset;
      if (node === range.endContainer) end = cursor + range.endOffset;
      cursor += node.nodeValue.length;
    }
    if (start < 0 || end < 0 || end <= start) {
      hideSelectionToolbar();
      return;
    }
    const quote = nodes.map((node) => node.nodeValue).join('').slice(start, end);
    if (!quote.trim()) {
      hideSelectionToolbar();
      return;
    }
    pendingSelection = {
      volumeId: DATA.id,
      script: state.script,
      sectionId: startBlock.dataset.sectionId,
      blockKey: startBlock.dataset.blockKey,
      start,
      end,
      quote
    };
    const rect = range.getBoundingClientRect();
    els.selectionToolbar.hidden = false;
    const toolbarWidth = els.selectionToolbar.offsetWidth || 128;
    const left = Math.max(
      8,
      Math.min(window.innerWidth - toolbarWidth - 8, rect.left + rect.width / 2 - toolbarWidth / 2)
    );
    const top =
      rect.top > 70 ? rect.top - 46 : Math.min(window.innerHeight - 50, rect.bottom + 10);
    els.selectionToolbar.style.left = `${Math.round(left)}px`;
    els.selectionToolbar.style.top = `${Math.round(top)}px`;
  }

  function scheduleSelectionCapture() {
    clearTimeout(selectionTimer);
    selectionTimer = window.setTimeout(captureSelection, 90);
  }

  function addSelectionAnnotation(noteText) {
    if (!pendingSelection) return;
    const info = pendingSelection;
    annotations.push({
      id: `${noteText ? 'note' : 'hl'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: noteText ? 'note' : 'highlight',
      volumeId: info.volumeId,
      script: info.script,
      sectionId: info.sectionId,
      blockKey: info.blockKey,
      start: info.start,
      end: info.end,
      quote: info.quote,
      note: noteText || '',
      createdAt: Date.now()
    });
    saveAnnotations();
    renderAnnotations();
    applyHighlights();
    showToast(noteText ? '批注已保存' : '已添加划线');
    pendingSelection = null;
    hideSelectionToolbar();
    const selection = window.getSelection();
    if (selection) selection.removeAllRanges();
  }

  function openNoteModal() {
    if (!pendingSelection || !els.noteModal) return;
    els.noteQuote.textContent = pendingSelection.quote;
    els.noteTextarea.value = '';
    els.selectionToolbar.hidden = true;
    els.noteModal.hidden = false;
    requestAnimationFrame(() => els.noteTextarea.focus({ preventScroll: true }));
  }

  function closeNoteModal() {
    if (!els.noteModal || els.noteModal.hidden) return;
    els.noteModal.hidden = true;
    pendingSelection = null;
    els.selectionToolbar.hidden = true;
    const selection = window.getSelection();
    if (selection) selection.removeAllRanges();
    els.viewport.focus({ preventScroll: true });
  }

  function isValidAnnotation(item) {
    if (!item || typeof item !== 'object') return false;
    if (typeof item.id !== 'string' || typeof item.volumeId !== 'string' || typeof item.sectionId !== 'string')
      return false;
    if (item.type === 'bookmark') return Number.isFinite(Number(item.progress));
    if (item.type === 'highlight' || item.type === 'note') {
      return (
        typeof item.blockKey === 'string' &&
        typeof item.quote === 'string' &&
        Number.isFinite(Number(item.start)) &&
        Number.isFinite(Number(item.end))
      );
    }
    return false;
  }

  function exportAnnotations() {
    const payload = {
      app: '通鉴书房',
      version: 1,
      exportedAt: new Date().toISOString(),
      annotations
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tongjianshufang-notes-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出 ${annotations.length} 条笔记`);
  }

  async function importAnnotations(file) {
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.annotations)
          ? parsed.annotations
          : [];
      const valid = incoming.filter(isValidAnnotation);
      const existing = new Set(annotations.map((item) => item.id));
      let added = 0;
      valid.forEach((item) => {
        if (existing.has(item.id)) return;
        annotations.push(item);
        existing.add(item.id);
        added += 1;
      });
      saveAnnotations();
      renderAnnotations();
      applyHighlights();
      showToast(`已导入 ${added} 条笔记`);
    } catch {
      showToast('导入失败：文件不是有效的笔记 JSON');
    }
  }

  /**
   * 豎排模式下，scroll container 自身為 writing-mode: vertical-rl，
   * 起始閱讀位置在最右側（scrollLeft = 0），向左翻葉 scrollLeft 遞減為負值。
   * 橫排模式則在最頂部（scrollTop = 0）。
   */
  function setScrollInstant(left, top) {
    const vp = els.viewport;
    const previous = vp.style.scrollBehavior;
    vp.style.scrollBehavior = 'auto';
    vp.scrollTo({ left, top, behavior: 'auto' });
    vp.style.scrollBehavior = previous;
  }

  function resetScrollStart() {
    setScrollInstant(0, 0);
  }

  function getProgressMetrics() {
    const vp = els.viewport;
    if (state.mode === 'vertical') {
      const max = Math.max(0, vp.scrollWidth - vp.clientWidth);
      const traveled = max === 0 ? 0 : Math.max(0, Math.min(max, Math.abs(vp.scrollLeft)));
      const pages = Math.max(1, Math.ceil(vp.scrollWidth / Math.max(1, vp.clientWidth - 40)));
      const ratio = max === 0 ? 1 : traveled / max;
      const cur = Math.min(pages, Math.max(1, Math.round(ratio * (pages - 1)) + 1));
      return { ratio, cur, pages };
    }
    const max = Math.max(0, vp.scrollHeight - vp.clientHeight);
    const traveled = Math.max(0, Math.min(max, vp.scrollTop));
    const pages = Math.max(1, Math.ceil(vp.scrollHeight / Math.max(1, vp.clientHeight - 40)));
    const ratio = max === 0 ? 1 : traveled / max;
    const cur = Math.min(pages, Math.max(1, Math.round(ratio * (pages - 1)) + 1));
    return { ratio, cur, pages };
  }

  function updateProgress() {
    const { ratio, cur, pages } = getProgressMetrics();
    els.progressFill.style.width = `${Math.round(ratio * 100)}%`;
    els.pageIndicator.textContent = UI.folioTotal(cur, pages);
    els.bxPage.textContent = `${UI.folioPrefix}${toZhNum(cur)}`;
    const position = captureReadingPosition();
    if (position) {
      els.tocList.querySelectorAll('.toc-item-btn').forEach((button) => {
        const current = button.dataset.sectionId === position.sectionId;
        button.classList.toggle('is-current', current);
        if (current) button.setAttribute('aria-current', 'location');
        else button.removeAttribute('aria-current');
      });
    }
  }

  function getReadingGeometry() {
    const vp = els.viewport;
    const vpRect = vp.getBoundingClientRect();
    const vpStyle = getComputedStyle(vp);
    const vertical = state.mode === 'vertical';
    const anchors = Array.from(els.content.querySelectorAll('.sec-anchor'));
    const coords = anchors.map((anchor) => {
      const rect = anchor.getBoundingClientRect();
      return vertical ? rect.right : rect.top;
    });
    const edge = vertical
      ? vpRect.right - (parseFloat(vpStyle.paddingRight) || 0)
      : vpRect.top + (parseFloat(vpStyle.paddingTop) || 0);
    const contentRect = els.content.getBoundingClientRect();
    const contentStyle = getComputedStyle(els.content);
    const end = vertical
      ? contentRect.left + (parseFloat(contentStyle.paddingLeft) || 0)
      : contentRect.bottom - (parseFloat(contentStyle.paddingBottom) || 0);
    return { vertical, anchors, coords, edge, end, vp };
  }

  function getSectionExtent(geometry, index) {
    const start = geometry.coords[index];
    const next =
      index + 1 < geometry.anchors.length ? geometry.coords[index + 1] : geometry.end;
    return geometry.vertical ? start - next : next - start;
  }

  /**
   * 以「当前位于视野起始边的章节 + 章节内进度」记录阅读位置。
   * 这样切换字号、繁简、横竖排或刷新后，都能回到同一段文字附近。
   */
  function captureReadingPosition() {
    const geometry = getReadingGeometry();
    if (!geometry.anchors.length) return null;
    const { vertical, coords, edge } = geometry;
    let index = 0;
    for (let i = 0; i < coords.length; i++) {
      const started = vertical ? coords[i] >= edge - 1 : coords[i] <= edge + 1;
      if (!started) break;
      index = i;
    }
    const extent = getSectionExtent(geometry, index);
    const passed = vertical ? coords[index] - edge : edge - coords[index];
    const progress = extent > 4 ? Math.max(0, Math.min(1, passed / extent)) : 0;
    return {
      sectionId: geometry.anchors[index].id,
      progress: Math.round(progress * 1000) / 1000
    };
  }

  function getScrollTargetForSection(sectionId, progress = 0) {
    const geometry = getReadingGeometry();
    const index = geometry.anchors.findIndex((anchor) => anchor.id === sectionId);
    if (index < 0) return null;
    const start = geometry.coords[index];
    const extent = getSectionExtent(geometry, index);
    const amount = Math.max(0, Math.min(1, Number(progress) || 0));
    const { vp, vertical, edge } = geometry;
    if (vertical) {
      return {
        left: vp.scrollLeft + (start - edge) - amount * extent,
        top: vp.scrollTop
      };
    }
    return {
      left: vp.scrollLeft,
      top: vp.scrollTop + (start - edge) + amount * extent
    };
  }

  function restoreReadingPosition(position) {
    if (!position || !position.sectionId) return false;
    const target = getScrollTargetForSection(position.sectionId, position.progress);
    if (!target) return false;
    setScrollInstant(target.left, target.top);
    return true;
  }

  function getVolumeId() {
    return (DATA && DATA.id) || 'unknown-volume';
  }

  function readStoredPositions() {
    try {
      const raw = JSON.parse(localStorage.getItem(POSITIONS_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function getStoredPosition(volumeId) {
    const stored = readStoredPositions()[volumeId];
    return stored && typeof stored.sectionId === 'string' ? stored : null;
  }

  function saveCurrentPosition() {
    if (suppressPositionSave) return;
    const position = captureReadingPosition();
    if (!position) return;
    try {
      const all = readStoredPositions();
      all[getVolumeId()] = position;
      localStorage.setItem(POSITIONS_KEY, JSON.stringify(all));
    } catch {
      /* ignore storage failure */
    }
  }

  function schedulePositionSave() {
    if (suppressPositionSave) return;
    clearTimeout(positionSaveTimer);
    positionSaveTimer = window.setTimeout(saveCurrentPosition, 160);
  }

  function restoreAfterRender(position) {
    requestAnimationFrame(() => {
      if (!restoreReadingPosition(position)) resetScrollStart();
      applyHighlights();
      updateProgress();
      requestAnimationFrame(() => {
        suppressPositionSave = false;
      });
    });
  }

  function beginPositionTransition() {
    suppressPositionSave = true;
    clearTimeout(positionSaveTimer);
  }

  function stepPage(direction) {
    // direction: +1 下一葉（往左/往下），-1 上一葉（往右/往上）
    hidePopover();
    closeStylePanel();
    const vp = els.viewport;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (state.mode === 'vertical') {
      const step = Math.max(260, Math.floor(vp.clientWidth * 0.85));
      vp.scrollBy({ left: -direction * step, behavior });
    } else {
      const step = Math.max(260, Math.floor(vp.clientHeight * 0.82));
      vp.scrollBy({ top: direction * step, behavior });
    }
  }

  function scrollToDocumentEdge(which) {
    hidePopover();
    closeStylePanel();
    const vp = els.viewport;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (which === 'start') {
      vp.scrollTo({ left: 0, top: 0, behavior });
      return;
    }
    if (state.mode === 'vertical') {
      const max = Math.max(0, vp.scrollWidth - vp.clientWidth);
      vp.scrollTo({
        left: vp.scrollLeft <= 0 ? -max : max,
        top: vp.scrollTop,
        behavior
      });
    } else {
      vp.scrollTo({
        left: vp.scrollLeft,
        top: Math.max(0, vp.scrollHeight - vp.clientHeight),
        behavior
      });
    }
  }

  function jumpToElement(id, options = {}) {
    if (options.closeOverlays !== false) {
      closeDrawer({ restoreFocus: false });
      closeStylePanel();
      hidePopover();
    }
    const target = document.getElementById(id);
    if (!target) return false;
    const geometry = getReadingGeometry();
    if (!geometry.anchors.length) return false;
    const rect = target.getBoundingClientRect();
    const coordinate = geometry.vertical ? rect.right : rect.top;
    const vp = els.viewport;
    const left = geometry.vertical ? vp.scrollLeft + (coordinate - geometry.edge) : vp.scrollLeft;
    const top = geometry.vertical ? vp.scrollTop : vp.scrollTop + (coordinate - geometry.edge);
    vp.scrollTo({
      left,
      top,
      behavior: options.behavior || (prefersReducedMotion() ? 'auto' : 'smooth')
    });
    if (options.focus !== false) vp.focus({ preventScroll: true });
    return true;
  }

  function handleHashChange() {
    let id = '';
    try {
      id = decodeURIComponent((window.location.hash || '').replace(/^#\/?/, ''));
    } catch {
      return;
    }
    if (!id || id === DATA.id) return;
    const read = readRoute(id);
    if (read?.volumeId === DATA.id) {
      hashVolumeId = id;
      if (!volumeLoaded) return;
      closeDrawer({ restoreFocus: false });
      closeStylePanel();
      hidePopover();
      followReadRoute(read);
      return;
    }
    const target = getVolumeMeta(read?.volumeId || id);
    if (!target) return;
    saveCurrentPosition();
    clearTimeout(positionSaveTimer);
    const url = new URL(getVolumeHref(target), document.baseURI);
    if (read) url.hash = id;
    window.location.replace(url.href);
  }

  function showPopover(tag, rawText, glossText, options = {}) {
    lastPopoverTrigger = options.trigger || null;
    els.popoverTag.textContent = tag;
    els.popoverRaw.textContent = rawText;
    if (glossText) {
      els.popoverGloss.textContent = glossText;
      els.popoverGlossWrap.hidden = false;
    } else {
      els.popoverGlossWrap.hidden = true;
    }
    els.popover.hidden = false;
    if (options.focus) {
      requestAnimationFrame(() => els.popover.focus({ preventScroll: true }));
    }
  }

  function hidePopover(options = {}) {
    if (els.popover.hidden) return;
    els.popover.hidden = true;
    const trigger = lastPopoverTrigger;
    lastPopoverTrigger = null;
    if (options.restoreFocus && trigger && trigger.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }

  function setStylePanelOpen(open) {
    if (open) hidePopover();
    stylePanelOpen = !!open;
    els.root.dataset.styleOpen = stylePanelOpen ? 'on' : 'off';
    if (els.btnStyle) els.btnStyle.setAttribute('aria-expanded', String(stylePanelOpen));
  }

  function toggleStylePanel() {
    setStylePanelOpen(!stylePanelOpen);
  }

  function closeStylePanel() {
    if (stylePanelOpen) setStylePanelOpen(false);
  }

  function openDrawer() {
    refreshPagedLink();
    closeStylePanel();
    hidePopover();
    lastFocusBeforeDrawer = document.activeElement;
    els.drawer.classList.add('open');
    els.drawer.removeAttribute('inert');
    els.drawer.setAttribute('aria-hidden', 'false');
    els.btnToc.setAttribute('aria-expanded', 'true');
    els.backdrop.hidden = false;
    requestAnimationFrame(() => {
      const searching = els.searchInput && els.searchInput.value.trim();
      const firstItem = searching ? els.searchInput : els.drawer.querySelector('.toc-item-btn');
      (firstItem || els.btnCloseDrawer).focus({ preventScroll: true });
    });
  }

  function closeDrawer(options = {}) {
    const wasOpen = els.drawer.classList.contains('open');
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('inert', '');
    els.drawer.setAttribute('aria-hidden', 'true');
    els.btnToc.setAttribute('aria-expanded', 'false');
    els.backdrop.hidden = true;
    if (options.restoreFocus !== false && wasOpen) {
      const previous = lastFocusBeforeDrawer;
      const target =
        previous &&
        previous.isConnected &&
        previous !== document.body &&
        previous !== document.documentElement
          ? previous
          : els.btnToc;
      target.focus({ preventScroll: true });
    }
    lastFocusBeforeDrawer = null;
  }

  function getFocusableElements(container) {
    return Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
      )
    ).filter((el) => el.getClientRects().length > 0 && !el.hasAttribute('inert'));
  }

  function trapFocus(container, event) {
    const focusable = getFocusableElements(container);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ======================== 预加载书摘海报底画 ======================== */
  const posterArt = { ink: null, paper: null, ready: false };
  function preloadPosterArt() {
    let loaded = 0;
    const onDone = () => {
      loaded += 1;
      if (loaded >= 2) {
        posterArt.ready = true;
        if (!els.quoteModal.hidden) drawQuoteCard();
      }
    };
    const imgInk = new Image();
    imgInk.onload = () => { posterArt.ink = imgInk; onDone(); };
    imgInk.onerror = onDone;
    imgInk.src = 'assets/ink-corner.jpg';

    const imgPaper = new Image();
    imgPaper.onload = () => { posterArt.paper = imgPaper; onDone(); };
    imgPaper.onerror = onDone;
    imgPaper.src = 'assets/xuan-paper.jpg';
  }
  preloadPosterArt();

  /* ======================== 竖排书摘海报绘制（Canvas） ======================== */
  function getCanvasPalette() {
    const style = getComputedStyle(document.documentElement);
    return {
      paper: style.getPropertyValue('--bg-paper').trim() || '#f7f1e3',
      ink: style.getPropertyValue('--ink-main').trim() || '#221d17',
      muted: style.getPropertyValue('--ink-muted').trim() || '#7b6f5e',
      frame:
        state.frame === 'plain'
          ? state.theme === 'ink'
            ? '#70675b'
            : '#a99d8b'
          : style.getPropertyValue('--frame-color').trim() || '#2f2a24',
      zhu: style.getPropertyValue('--accent-zhu').trim() || '#9e2a1e'
    };
  }

  function drawQuoteCard(options = {}) {
    const useImages = options.useImages !== false;
    const canvas = els.quoteCanvas;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const p = getCanvasPalette();
    const quotes = DATA.quotes || [];
    const quote = quotes[state.quoteIndex] || quotes[0];
    if (!quote) return;
    // 书摘正文随繁简切换，落款/水印/印章保持简体
    const text = quote.text[state.script];
    const source = quote.source.hans;
    const textFont =
      state.script === 'hans'
        ? '"Noto Serif SC","Songti SC","SimSun",serif'
        : '"Noto Serif TC","Songti TC","PMingLiU",serif';
    const uiFont = '"Noto Serif SC","Songti SC","SimSun",serif';

    // 底纸基色
    ctx.fillStyle = state.theme === 'xuan' ? '#efe2cb' : p.paper;
    ctx.fillRect(0, 0, W, H);

    // 真实宣纸纹理（部署在 HTTP/HTTPS 后同步导出；本地 file:// 下载时自动降级纯色防拦截）
    if (useImages && posterArt.paper) {
      ctx.save();
      ctx.globalAlpha = state.theme === 'xuan' ? 0.52 : state.theme === 'ivory' ? 0.14 : 0.1;
      ctx.drawImage(posterArt.paper, 0, 0, W, H);
      ctx.restore();
      if (state.theme === 'xuan') {
        ctx.fillStyle = 'rgba(248, 241, 226, 0.34)';
        ctx.fillRect(0, 0, W, H);
      } else if (state.theme === 'ink') {
        ctx.fillStyle = 'rgba(26, 23, 20, 0.86)';
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      ctx.fillStyle = state.theme === 'ink' ? 'rgba(255,245,225,0.03)' : 'rgba(90,70,45,0.035)';
      for (let i = 0; i < 650; i++) {
        const x = (i * 197) % W;
        const y = (i * 353) % H;
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // 宋代米氏云山水墨角饰（贴底渐隐，与上部宣纸无缝衔接）
    if (useImages && posterArt.ink) {
      const drawW = W;
      const drawH = Math.round((posterArt.ink.height / posterArt.ink.width) * drawW);
      const drawY = H - drawH;
      ctx.save();
      if (state.theme === 'xuan') {
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 0.72;
      } else if (state.theme === 'ivory') {
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 0.32;
      } else {
        ctx.filter = 'invert(1) contrast(0.85)';
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.2;
      }
      ctx.drawImage(posterArt.ink, 0, drawY, drawW, drawH);
      ctx.restore();

      // 顶部羽化过渡，消除横向边界痕迹
      const fadeColor = state.theme === 'xuan' ? '239,226,203' : state.theme === 'ivory' ? '252,252,250' : '33,31,28';
      const grad = ctx.createLinearGradient(0, drawY, 0, drawY + 180);
      grad.addColorStop(0, `rgba(${fadeColor}, 1)`);
      grad.addColorStop(1, `rgba(${fadeColor}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, drawY, W, 180);
    }

    // 外双框
    if (state.frame !== 'plain') {
      ctx.strokeStyle = p.frame;
      ctx.lineWidth = 4;
      ctx.strokeRect(56, 56, W - 112, H - 112);
      ctx.lineWidth = 1.6;
      ctx.strokeRect(68, 68, W - 136, H - 136);
    }

    // 竖排主文（每列最多 12 字，从右向左排布）
    const chars = Array.from(text);
    const maxRows = 12;
    const cols = [];
    for (let i = 0; i < chars.length; i += maxRows) {
      cols.push(chars.slice(i, i + maxRows));
    }

    const fontSize = 54;
    const colGap = 96;
    const rowStep = 64;
    const totalW = (cols.length - 1) * colGap;
    const startX = W / 2 + totalW / 2 + 30;
    const startY = 200;

    // 轻微列线
    if (state.frame !== 'plain') {
      ctx.strokeStyle =
        state.frame === 'zhusi' ? 'rgba(165,50,36,0.18)' : 'rgba(90,80,68,0.15)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= cols.length; c++) {
        const lx = startX - c * colGap + colGap / 2;
        ctx.beginPath();
        ctx.moveTo(lx, 120);
        ctx.lineTo(lx, H - 190);
        ctx.stroke();
      }
    }

    ctx.fillStyle = p.ink;
    ctx.font = `600 ${fontSize}px ${textFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    cols.forEach((col, cIdx) => {
      const cx = startX - cIdx * colGap;
      col.forEach((ch, rIdx) => {
        const cy = startY + rIdx * rowStep;
        if (/[，。；：、！？]/.test(ch)) {
          ctx.fillText(ch, cx + 16, cy - 12);
        } else {
          ctx.fillText(ch, cx, cy);
        }
      });
    });

    // 左侧落款
    const srcChars = Array.from(source);
    const srcX = 165;
    let srcY = 270;
    ctx.fillStyle = p.muted;
    ctx.font = `400 24px ${uiFont}`;
    srcChars.forEach((ch) => {
      if (ch === '·') {
        ctx.fillText('·', srcX, srcY);
        srcY += 28;
      } else {
        ctx.fillText(ch, srcX, srcY);
        srcY += 31;
      }
    });

    // 红色篆印（固定简体界面标识）
    const sealX = 143;
    const sealY = Math.min(H - 220, srcY + 24);
    ctx.fillStyle = p.zhu;
    ctx.fillRect(sealX, sealY, 44, 44);
    ctx.strokeStyle = 'rgba(255,248,238,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sealX + 3, sealY + 3, 38, 38);
    ctx.fillStyle = '#fff8ee';
    ctx.font = `700 25px ${uiFont}`;
    ctx.fillText('鉴', sealX + 22, sealY + 23);

    // 底部极克制的站点水印（固定简体）
    ctx.fillStyle = p.muted;
    ctx.font = `400 18px ${uiFont}`;
    ctx.textAlign = 'center';
    ctx.fillText('通鉴书房 · 资治通鉴音注竖排版', W / 2, H - 98);
  }

  function renderQuotePicker() {
    els.quotePicker.innerHTML = '';
    (DATA.quotes || []).forEach((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quote-pick-btn' + (idx === state.quoteIndex ? ' active' : '');
      btn.textContent = UI.quotePick(idx);
      btn.setAttribute('aria-pressed', String(idx === state.quoteIndex));
      btn.addEventListener('click', () => {
        state.quoteIndex = idx;
        renderQuotePicker();
        drawQuoteCard();
      });
      els.quotePicker.appendChild(btn);
    });
  }

  function openQuoteModal() {
    if (!volumeLoaded || !Array.isArray(DATA.quotes) || !DATA.quotes.length) {
      showToast('正在载入本卷正文，请稍候…');
      return;
    }
    closeStylePanel();
    hidePopover();
    lastFocusBeforeQuote = document.activeElement;
    state.quoteIndex = Math.max(0, Math.min(state.quoteIndex, (DATA.quotes || []).length - 1));
    renderQuotePicker();
    drawQuoteCard();
    els.quoteModal.hidden = false;
    requestAnimationFrame(() => {
      els.btnCloseQuote.focus({ preventScroll: true });
    });
  }

  function closeQuoteModal(options = {}) {
    if (els.quoteModal.hidden) return;
    els.quoteModal.hidden = true;
    if (options.restoreFocus !== false) {
      const target =
        lastFocusBeforeQuote && lastFocusBeforeQuote.isConnected
          ? lastFocusBeforeQuote
          : els.btnQuote;
      target.focus({ preventScroll: true });
    }
    lastFocusBeforeQuote = null;
  }

  /* ======================== 事件綁定 ======================== */
  document.querySelectorAll('[data-set-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.mode === btn.dataset.setMode) return;
      const position = captureReadingPosition();
      state.mode = btn.dataset.setMode;
      savePrefs();
      applyUI();
      beginPositionTransition();
      renderContent();
      restoreAfterRender(position);
    });
  });

  document.querySelectorAll('[data-set-script]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.script === btn.dataset.setScript) return;
      const position = captureReadingPosition();
      state.script = btn.dataset.setScript;
      savePrefs();
      applyUI();
      hidePopover();
      beginPositionTransition();
      renderContent();
      restoreAfterRender(position);
    });
  });

  document.querySelectorAll('[data-set-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.size === btn.dataset.setSize) return;
      const position = captureReadingPosition();
      state.size = btn.dataset.setSize;
      savePrefs();
      applyUI();
      beginPositionTransition();
      renderContent();
      restoreAfterRender(position);
    });
  });

  els.btnNotes.addEventListener('click', () => {
    const position = captureReadingPosition();
    const next = (NOTE_MODES.indexOf(state.notes) + 1) % NOTE_MODES.length;
    state.notes = NOTE_MODES[next];
    savePrefs();
    applyUI();
    hidePopover();
    beginPositionTransition();
    if (state.notes === 'inline') renderContent();
    restoreAfterRender(position);
  });

  els.btnFrame.addEventListener('click', () => {
    const next = (FRAMES.indexOf(state.frame) + 1) % FRAMES.length;
    state.frame = FRAMES[next];
    savePrefs();
    applyUI();
  });

  els.btnTheme.addEventListener('click', () => {
    const next = (THEMES.indexOf(state.theme) + 1) % THEMES.length;
    state.theme = THEMES[next];
    savePrefs();
    applyUI();
  });

  els.btnZhu.addEventListener('click', () => {
    state.zhu = !state.zhu;
    savePrefs();
    applyUI();
  });

  if (els.btnStyle) {
    els.btnStyle.addEventListener('click', toggleStylePanel);
  }

  els.btnPrev.addEventListener('click', () => stepPage(-1));
  els.btnNext.addEventListener('click', () => stepPage(1));
  els.btnToc.addEventListener('click', () => openDrawer());
  els.btnCloseDrawer.addEventListener('click', () => closeDrawer());
  els.backdrop.addEventListener('click', () => closeDrawer());
  els.btnClosePopover.addEventListener('click', () => hidePopover({ restoreFocus: true }));
  els.btnQuote.addEventListener('click', openQuoteModal);
  els.btnCloseQuote.addEventListener('click', () => closeQuoteModal());

  if (els.searchInput) {
    els.searchInput.addEventListener('input', updateSearch);
    els.searchInput.addEventListener('focus', () => {
      if (!searchIndex) requestSearchIndex();
    });
  }
  if (els.searchClear) {
    els.searchClear.addEventListener('click', clearSearch);
  }

  if (els.btnAddBookmark) {
    els.btnAddBookmark.addEventListener('click', () => {
      const position = captureReadingPosition();
      if (!position) return;
      const duplicate = annotations.some(
        (item) =>
          item.type === 'bookmark' &&
          item.volumeId === DATA.id &&
          item.sectionId === position.sectionId &&
          Math.abs(Number(item.progress || 0) - position.progress) < 0.01
      );
      if (duplicate) {
        showToast('当前进度已有书签');
        return;
      }
      annotations.push({
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'bookmark',
        volumeId: DATA.id,
        sectionId: position.sectionId,
        progress: position.progress,
        createdAt: Date.now()
      });
      saveAnnotations();
      renderAnnotations();
      showToast('已添加书签');
    });
  }
  if (els.btnExportNotes) {
    els.btnExportNotes.addEventListener('click', exportAnnotations);
  }
  if (els.notesImport) {
    els.notesImport.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) importAnnotations(file);
      event.target.value = '';
    });
  }
  if (els.selectionToolbar) {
    els.selectionToolbar.addEventListener('mousedown', (event) => event.preventDefault());
  }
  if (els.btnHighlight) {
    els.btnHighlight.addEventListener('click', () => addSelectionAnnotation(''));
  }
  if (els.btnAnnotate) {
    els.btnAnnotate.addEventListener('click', openNoteModal);
  }
  if (els.btnCloseNote) {
    els.btnCloseNote.addEventListener('click', closeNoteModal);
  }
  if (els.btnSaveNote) {
    els.btnSaveNote.addEventListener('click', () => {
      if (!pendingSelection) {
        closeNoteModal();
        return;
      }
      const noteText = els.noteTextarea.value.trim();
      if (!noteText) {
        els.noteTextarea.focus();
        showToast('请先写下批注内容');
        return;
      }
      addSelectionAnnotation(noteText);
      closeNoteModal();
    });
  }
  if (els.noteModal) {
    els.noteModal.addEventListener('click', (event) => {
      if (event.target === els.noteModal) closeNoteModal();
    });
  }
  document.addEventListener('selectionchange', scheduleSelectionCapture);

  els.quoteModal.addEventListener('click', (e) => {
    if (e.target === els.quoteModal) closeQuoteModal();
  });

  els.btnDownloadQuote.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `tongjianshufang-${DATA.id}-quote-${state.quoteIndex + 1}.png`;
    try {
      link.href = els.quoteCanvas.toDataURL('image/png');
    } catch {
      // 本地 file:// 打开时浏览器禁止导出含本地图片的 Canvas；重置画布清除污染后回退纯底色版
      els.quoteCanvas.width = els.quoteCanvas.width;
      drawQuoteCard({ useImages: false });
      link.href = els.quoteCanvas.toDataURL('image/png');
      els.modalTip.textContent = '提示：本地直接双击打开时浏览器限制图片合成下载；部署上线后将自动包含宣纸与山水底画。';
      requestAnimationFrame(() => {
        els.quoteCanvas.width = els.quoteCanvas.width;
        drawQuoteCard({ useImages: true });
      });
    }
    link.click();
  });

  // 豎排模式：將普通鼠標縱向滾輪平滑轉為「右 → 左」橫向翻閱
  els.viewport.addEventListener(
    'wheel',
    (e) => {
      if (state.mode !== 'vertical') return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        els.viewport.scrollLeft -= e.deltaY;
      }
    },
    { passive: false }
  );

  els.viewport.addEventListener(
    'scroll',
    () => {
      updateProgress();
      schedulePositionSave();
      if (els.selectionToolbar && !els.selectionToolbar.hidden) hideSelectionToolbar();
    },
    { passive: true }
  );
  let noteResizeTimer;
  let lastHeight = 0;
  const refreshNoteLayout = () => {
    clearTimeout(noteResizeTimer);
    noteResizeTimer = setTimeout(() => {
      if (!volumeLoaded || state.mode !== 'vertical' || state.notes !== 'inline') return;
      const position = captureReadingPosition();
      beginPositionTransition();
      layoutNotes();
      restoreAfterRender(position);
    }, 120);
  };
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const height = els.content.clientHeight;
      if (lastHeight && height !== lastHeight) refreshNoteLayout();
      lastHeight = height;
    }).observe(els.content);
  }
  window.addEventListener('resize', () => {
    if (typeof ResizeObserver === 'undefined') refreshNoteLayout();
    if (window.innerWidth > 980 && stylePanelOpen) setStylePanelOpen(false);
    requestAnimationFrame(updateProgress);
  });

  window.addEventListener('pagehide', saveCurrentPosition);
  window.addEventListener('hashchange', handleHashChange);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveCurrentPosition();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      if (els.noteModal && !els.noteModal.hidden) {
        trapFocus(els.noteModal.querySelector('.note-card') || els.noteModal, e);
        return;
      }
      if (!els.quoteModal.hidden) {
        trapFocus(els.quoteModal.querySelector('.modal-card') || els.quoteModal, e);
        return;
      }
      if (els.drawer.classList.contains('open')) {
        trapFocus(els.drawer, e);
        return;
      }
    }

    if (e.key === 'Escape') {
      if (stylePanelOpen) {
        closeStylePanel();
        if (els.btnStyle) els.btnStyle.focus({ preventScroll: true });
        return;
      }
      if (!els.quoteModal.hidden) {
        closeQuoteModal();
        return;
      }
      if (els.noteModal && !els.noteModal.hidden) {
        closeNoteModal();
        return;
      }
      if (els.searchInput && document.activeElement === els.searchInput && els.searchInput.value) {
        els.searchInput.value = '';
        updateSearch();
        return;
      }
      if (els.drawer.classList.contains('open')) {
        closeDrawer();
        return;
      }
      if (!els.popover.hidden) {
        hidePopover({ restoreFocus: true });
      }
      return;
    }

    if (!els.quoteModal.hidden) return;
    if (els.noteModal && !els.noteModal.hidden) return;
    if (els.drawer.classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const target = e.target;
    if (
      target instanceof Element &&
      target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
    ) {
      return;
    }

    const key = e.key;
    const interactive =
      target instanceof Element &&
      target.closest('button, a[href], summary, [role="button"]');

    if (key === ' ' || key === 'Spacebar') {
      if (interactive) return;
      e.preventDefault();
      stepPage(e.shiftKey ? -1 : 1);
      return;
    }

    if (key === 'Home') {
      e.preventDefault();
      scrollToDocumentEdge('start');
      return;
    }
    if (key === 'End') {
      e.preventDefault();
      scrollToDocumentEdge('end');
      return;
    }

    const vertical = state.mode === 'vertical';
    let direction = 0;
    if (key === 'PageDown' || key === 'ArrowDown') direction = 1;
    else if (key === 'PageUp' || key === 'ArrowUp') direction = -1;
    else if (key === 'ArrowLeft') direction = vertical ? 1 : -1;
    else if (key === 'ArrowRight') direction = vertical ? -1 : 1;
    if (!direction) return;
    e.preventDefault();
    stepPage(direction);
  });

  // 點空白處收起胡注浮卡與小屏版式面板
  document.addEventListener('click', (e) => {
    if (!els.popover.hidden && !els.popover.contains(e.target)) {
      hidePopover();
    }
    if (
      stylePanelOpen &&
      els.stylePanel &&
      !els.stylePanel.contains(e.target) &&
      !(els.btnStyle && els.btnStyle.contains(e.target))
    ) {
      closeStylePanel();
    }
  });

  function getHashSectionId() {
    if (!hashVolumeId || !Array.isArray(DATA.sections)) return '';
    const found = DATA.sections.some(
      (section) =>
        section.id === hashVolumeId ||
        (Array.isArray(section.blocks) &&
          section.blocks.some((_, index) => `${section.id}-b${index}` === hashVolumeId))
    );
    return found ? hashVolumeId : '';
  }

  function restoreInitialPosition() {
    if (followReadRoute(readRoute(hashVolumeId))) {
      updateProgress();
      requestAnimationFrame(() => { suppressPositionSave = false; });
      return;
    }
    const hashSectionId = getHashSectionId();
    if (hashSectionId) {
      requestAnimationFrame(() => {
        jumpToElement(hashSectionId, { closeOverlays: false, focus: false, behavior: 'auto' });
        applyHighlights();
        updateProgress();
        requestAnimationFrame(() => {
          suppressPositionSave = false;
        });
      });
    } else {
      restoreAfterRender(getStoredPosition(getVolumeId()));
    }
  }

  /**
   * 首次访问时页面资源可能在 Service Worker 接管前就已下载完成。
   * 接管后把当前页面 HTML 与当前卷正文通过 SW 再取一次（若 SW 安装时已缓存则直接命中），
   * 确保“访问过的卷”首次离线也能重载；不会访问其它卷、搜索索引或额外字体。
   */
  function warmVisitedAssets() {
    if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') return;
    const run = () => {
      if (!navigator.serviceWorker.controller) return;
      try {
        const pageUrl = new URL(window.location.pathname + window.location.search, window.location.origin).href;
        fetch(pageUrl).catch(() => {});
      } catch {
        /* ignore malformed page URLs */
      }
      if (!volumeLoaded || !DATA || !/^vol-/.test(DATA.id)) return;
      const number = DATA.id.replace(/^vol-/, '');
      try {
        const url = new URL(withVersion(`data/vol${number}.js`), document.baseURI).href;
        fetch(url, { cache: 'force-cache' }).catch(() => {});
      } catch {
        /* ignore malformed base URLs */
      }
    };
    navigator.serviceWorker.ready
      .then(() => {
        if (navigator.serviceWorker.controller) run();
        else navigator.serviceWorker.addEventListener('controllerchange', run, { once: true });
      })
      .catch(() => {});
  }

  // 初始化：先渲染目录，再载入当前卷正文。
  registerServiceWorker();
  annotations = loadAnnotations();
  applyUI();
  addPagedReaderLink();
  renderVolumeList();
  renderAnnotations();
  renderToc();
  renderContent();
  beginPositionTransition();
  loadVolumeData(DATA.id)
    .then((volume) => {
      DATA = volume;
      volumeLoaded = true;
      volumeLoadFailed = false;
      applyUI();
      renderVolumeList();
      renderToc();
      renderContent();
      restoreInitialPosition();
      warmVisitedAssets();
    })
    .catch(() => {
      volumeLoadFailed = true;
      renderContent();
      showToast('本卷正文载入失败，请确认网络后刷新重试');
    });
})();
