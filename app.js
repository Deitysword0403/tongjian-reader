(() => {
  'use strict';

  const DATA = window.TONGJIAN_VOL001;
  const STORAGE_KEY = 'tongjian_reader_prefs_v1';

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
    hintV: '竖排右起 · 滚轮／方向键翻叶 · 点击胡注看辅读',
    hintH: '横排现代模式 · 可随时切回「竖」体验古籍双行夹注',
    drawerHeading: '通鉴书房 · 卷一目录',
    lblToc: '章节跳转',
    lblSource: '底本与版权声明',
    sourceText:
      '本页为「通鉴书房」试读样本，正文与胡三省音注均取自公有领域古籍（参照维基文库《资治通鉴（胡三省音注）》卷001），标点为本站试行版，不含任何现代出版社版权校勘记或专有评注。',
    lblFeedback: '试读反馈 / 关注更新',
    feedbackText:
      '「通鉴书房」正在持续校录与扩充卷次。正式上线后，可在此放置你的<strong>公众号 / 交流群 / 勘误入口</strong>，把首次访客留存下来。',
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
      size: 'md'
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
    quoteIndex: 0
  };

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
    btnQuote: document.getElementById('btn-quote'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    backdrop: document.getElementById('backdrop'),
    drawer: document.getElementById('drawer'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    drawerHeading: document.getElementById('drawer-heading'),
    lblToc: document.getElementById('lbl-toc'),
    tocList: document.getElementById('toc-list'),
    lblSource: document.getElementById('lbl-source'),
    sourceText: document.getElementById('source-text'),
    lblFeedback: document.getElementById('lbl-feedback'),
    feedbackText: document.getElementById('feedback-text'),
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
          size: state.size
        })
      );
    } catch {
      /* ignore storage failure */
    }
  }

  /**
   * 將一段胡三省音注切分為若干組「雙行夾注對」（每組右列 + 左列）。
   * 這樣既能呈現仿中華書局胡注本的雙行小字，又能自然在列底換列，不出現大塊空白。
   */
  function splitIntoDoubleColumns(text, maxPerCol) {
    const chars = Array.from(text);
    const pairCap = maxPerCol * 2;
    const pairs = [];
    let i = 0;

    while (i < chars.length) {
      let end = Math.min(i + pairCap, chars.length);

      // 若還剩不少字，盡量在標點處收尾，避免句讀懸孤
      if (end < chars.length) {
        const minBreak = i + Math.max(4, Math.floor(pairCap * 0.62));
        for (let k = end; k >= minBreak; k--) {
          if (/[，。；：！？、」』）]/.test(chars[k - 1])) {
            end = k;
            break;
          }
        }
      }

      const slice = chars.slice(i, end);
      const mid = Math.ceil(slice.length / 2);
      pairs.push([slice.slice(0, mid).join(''), slice.slice(mid).join('')]);
      i = end;
    }

    return pairs;
  }

  function buildHuNoteNodes(seg) {
    const frag = document.createDocumentFragment();
    // 仅原注内容跟随繁简切换；今译辅读始终保持简体
    const rawText = seg[state.script];
    const glossText = seg.gloss ? seg.gloss.hans : '';

    // 双行夹注实体
    const noteEl = document.createElement('span');
    noteEl.className = 'hu-note';
    noteEl.setAttribute('role', 'button');
    noteEl.setAttribute('tabindex', '0');
    noteEl.setAttribute('aria-label', UI.popoverTag);

    if (state.mode === 'vertical') {
      // 随固定字号档位调整每组双行小列的字数，让折列匀称
      const capBySize = { sm: 8, md: 7, lg: 6, xl: 5 };
      const maxPerCol = capBySize[state.size] || 7;
      const pairs = splitIntoDoubleColumns(rawText, maxPerCol);

      pairs.forEach(([rightCol, leftCol], idx) => {
        const pair = document.createElement('span');
        pair.className = 'hu-pair';
        if (idx === 0) pair.classList.add('is-first');
        if (idx === pairs.length - 1) pair.classList.add('is-last');

        const c1 = document.createElement('span');
        c1.className = 'hu-col';
        c1.textContent = rightCol;
        pair.appendChild(c1);

        if (leftCol) {
          const c2 = document.createElement('span');
          c2.className = 'hu-col';
          c2.textContent = leftCol;
          pair.appendChild(c2);
        }
        noteEl.appendChild(pair);
      });
    } else {
      noteEl.textContent = rawText;
    }

    const openNote = (ev) => {
      ev.stopPropagation();
      showPopover(UI.popoverTag, rawText, glossText);
    };

    noteEl.addEventListener('click', openNote);
    noteEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openNote(e);
      }
    });

    frag.appendChild(noteEl);

    // 「点注」模式的小红标（界面保持简体）
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'hu-badge';
    badge.textContent = UI.noteBadge;
    badge.title = UI.popoverTag;
    badge.addEventListener('click', openNote);
    frag.appendChild(badge);

    return frag;
  }

  function renderContent() {
    els.content.innerHTML = '';

    DATA.sections.forEach((sec, secIdx) => {
      const anchor = document.createElement('span');
      anchor.className = 'sec-anchor';
      anchor.id = sec.id;
      els.content.appendChild(anchor);

      sec.blocks.forEach((block) => {
        if (block.type === 'title') {
          const h = document.createElement('h2');
          h.className = 'v-title';
          h.textContent = block.text[state.script];
          els.content.appendChild(h);
        } else if (block.type === 'subtitle') {
          const p = document.createElement('p');
          p.className = 'v-subtitle';
          p.textContent = block.text[state.script];
          els.content.appendChild(p);
        } else if (block.type === 'meta') {
          const p = document.createElement('p');
          p.className = 'v-meta';
          p.textContent = block.text[state.script];
          els.content.appendChild(p);
        } else if (block.type === 'author') {
          const p = document.createElement('p');
          p.className = 'v-author';
          p.textContent = block.text[state.script];
          els.content.appendChild(p);
        } else if (block.type === 'king') {
          const h = document.createElement('h3');
          h.className = 'v-king';
          h.textContent = block.text[state.script];
          els.content.appendChild(h);
        } else if (block.type === 'year') {
          const p = document.createElement('p');
          p.className = 'v-year';
          p.textContent = block.text[state.script];
          els.content.appendChild(p);
        } else if (block.type === 'paragraph' || block.type === 'comment') {
          const p = document.createElement('p');
          p.className = block.type === 'comment' ? 'v-comment' : 'v-paragraph';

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
                span.addEventListener('click', (ev) => {
                  ev.stopPropagation();
                  const full = block.segments.map((s) => s[state.script]).join('');
                  showPopover(UI.commentTag, full, block.gloss.hans);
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

    // 渲染目录（导航界面始终保持简体）
    els.tocList.innerHTML = '';
    DATA.sections.forEach((sec) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item-btn';
      btn.textContent = sec.label.hans;
      btn.addEventListener('click', () => {
        closeDrawer();
        jumpToSection(sec.id);
      });
      li.appendChild(btn);
      els.tocList.appendChild(li);
    });

    requestAnimationFrame(() => {
      resetScrollStart();
      updateProgress();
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

    els.brandSeal.textContent = UI.brandSeal;
    els.brandTitle.textContent = UI.brandTitle;
    els.brandSub.textContent = UI.brandSub;
    els.bxTitle.textContent = UI.bxTitle;
    els.bxJuan.textContent = UI.bxJuan;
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
    els.drawerHeading.textContent = UI.drawerHeading;
    els.lblToc.textContent = UI.lblToc;
    els.lblSource.textContent = UI.lblSource;
    els.sourceText.textContent = UI.sourceText;
    els.lblFeedback.textContent = UI.lblFeedback;
    els.feedbackText.innerHTML = UI.feedbackText;
    els.glossBadge.textContent = UI.glossBadge;
    els.quoteModalTitle.textContent = UI.quoteModalTitle;
    els.btnDownloadQuote.textContent = UI.downloadQuote;
    els.modalTip.textContent = UI.modalTip;
  }

  /**
   * 豎排模式下，scroll container 自身為 writing-mode: vertical-rl，
   * 起始閱讀位置在最右側（scrollLeft = 0），向左翻葉 scrollLeft 遞減為負值。
   * 橫排模式則在最頂部（scrollTop = 0）。
   */
  function resetScrollStart() {
    const vp = els.viewport;
    vp.scrollLeft = 0;
    vp.scrollTop = 0;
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
  }

  function stepPage(direction) {
    // direction: +1 下一葉（往左/往下），-1 上一葉（往右/往上）
    const vp = els.viewport;
    if (state.mode === 'vertical') {
      const step = Math.max(260, Math.floor(vp.clientWidth * 0.85));
      vp.scrollBy({ left: -direction * step, behavior: 'smooth' });
    } else {
      const step = Math.max(260, Math.floor(vp.clientHeight * 0.82));
      vp.scrollBy({ top: direction * step, behavior: 'smooth' });
    }
  }

  function jumpToSection(id) {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'start' });
  }

  function showPopover(tag, rawText, glossText) {
    els.popoverTag.textContent = tag;
    els.popoverRaw.textContent = rawText;
    if (glossText) {
      els.popoverGloss.textContent = glossText;
      els.popoverGlossWrap.hidden = false;
    } else {
      els.popoverGlossWrap.hidden = true;
    }
    els.popover.hidden = false;
  }

  function hidePopover() {
    els.popover.hidden = true;
  }

  function openDrawer() {
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
    els.backdrop.hidden = false;
  }

  function closeDrawer() {
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('aria-hidden', 'true');
    els.backdrop.hidden = true;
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
    const quote = DATA.quotes[state.quoteIndex] || DATA.quotes[0];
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
    DATA.quotes.forEach((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quote-pick-btn' + (idx === state.quoteIndex ? ' active' : '');
      btn.textContent = UI.quotePick(idx);
      btn.addEventListener('click', () => {
        state.quoteIndex = idx;
        renderQuotePicker();
        drawQuoteCard();
      });
      els.quotePicker.appendChild(btn);
    });
  }

  function openQuoteModal() {
    renderQuotePicker();
    drawQuoteCard();
    els.quoteModal.hidden = false;
  }

  function closeQuoteModal() {
    els.quoteModal.hidden = true;
  }

  /* ======================== 事件綁定 ======================== */
  document.querySelectorAll('[data-set-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.mode === btn.dataset.setMode) return;
      state.mode = btn.dataset.setMode;
      savePrefs();
      applyUI();
      renderContent();
    });
  });

  document.querySelectorAll('[data-set-script]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.script === btn.dataset.setScript) return;
      state.script = btn.dataset.setScript;
      savePrefs();
      applyUI();
      renderContent();
      hidePopover();
    });
  });

  document.querySelectorAll('[data-set-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.size === btn.dataset.setSize) return;
      state.size = btn.dataset.setSize;
      savePrefs();
      applyUI();
      renderContent();
    });
  });

  els.btnNotes.addEventListener('click', () => {
    const next = (NOTE_MODES.indexOf(state.notes) + 1) % NOTE_MODES.length;
    state.notes = NOTE_MODES[next];
    savePrefs();
    applyUI();
    requestAnimationFrame(updateProgress);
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

  els.btnPrev.addEventListener('click', () => stepPage(-1));
  els.btnNext.addEventListener('click', () => stepPage(1));
  els.btnToc.addEventListener('click', openDrawer);
  els.btnCloseDrawer.addEventListener('click', closeDrawer);
  els.backdrop.addEventListener('click', closeDrawer);
  els.btnClosePopover.addEventListener('click', hidePopover);
  els.btnQuote.addEventListener('click', openQuoteModal);
  els.btnCloseQuote.addEventListener('click', closeQuoteModal);

  els.quoteModal.addEventListener('click', (e) => {
    if (e.target === els.quoteModal) closeQuoteModal();
  });

  els.btnDownloadQuote.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `tongjianshufang-quote-${state.quoteIndex + 1}.png`;
    try {
      link.href = els.quoteCanvas.toDataURL('image/png');
    } catch {
      // 本地 file:// 打开时浏览器禁止导出含本地图片的 Canvas，自动回退纯底色版保证可用
      drawQuoteCard({ useImages: false });
      link.href = els.quoteCanvas.toDataURL('image/png');
      els.modalTip.textContent = '提示：本地直接双击打开时浏览器限制图片合成下载；部署上线后将自动包含宣纸与山水底画。';
      requestAnimationFrame(() => drawQuoteCard({ useImages: true }));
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

  els.viewport.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', () => requestAnimationFrame(updateProgress));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      hidePopover();
      closeQuoteModal();
      return;
    }
    if (!els.quoteModal.hidden) return;
    if (state.mode === 'vertical') {
      if (e.key === 'ArrowLeft' || e.key === 'PageDown') {
        e.preventDefault();
        stepPage(1);
      } else if (e.key === 'ArrowRight' || e.key === 'PageUp') {
        e.preventDefault();
        stepPage(-1);
      }
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      stepPage(1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      stepPage(-1);
    }
  });

  // 點空白處收起胡注浮卡
  document.addEventListener('click', (e) => {
    if (!els.popover.hidden && !els.popover.contains(e.target)) {
      hidePopover();
    }
  });

  // 初始化
  applyUI();
  renderContent();
})();
