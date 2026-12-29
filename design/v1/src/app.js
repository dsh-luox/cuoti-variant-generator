/* 错题变式 · 界面提案 v1 — 纯前端演示逻辑（不会调用任何 API） */
(function () {
  'use strict';

  const DATA = window.CUOTI_DATA;
  const records = DATA.records;
  const SAMPLE_QUESTION = records[0].question;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    screen: null,
    tab: 'home',
    recordId: 'tri',
    variantIndex: 0,
    answerOpen: false,
    returnScreen: 'home',
    connectReturn: 'welcome',
    confirmReturn: 'home',
    uploadFrom: 'home',
    draftMode: 'photo',
    filter: 'all',
    query: '',
    loading: false,
    loadingTimer: null,
    loadingStart: 0,
    loadingProgress: 0,
    shotMode: false
  };

  const pad2 = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const currentRec = () => records.find((r) => r.id === state.recordId) || records[0];
  const recDate = (r) => (r.group === '今天' ? '今天 ' + r.time : r.date + ' ' + r.time);

  /* ─────────── toast ─────────── */
  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-show'), 2500);
  }

  /* ─────────── screen navigation ─────────── */
  const MAIN_SCREENS = ['home', 'history', 'me'];
  const TAB_ORDER = ['home', 'history', 'me'];

  function showScreen(name, dir = 'forward') {
    if (state.loading && name !== 'loading') stopLoading();
    state.screen = name;
    if (MAIN_SCREENS.includes(name)) state.tab = name;

    $$('.screen').forEach((el) => {
      el.classList.remove('is-active', 'anim-forward', 'anim-back', 'anim-fade');
    });
    const target = $('.screen[data-screen="' + name + '"]');
    if (!target) return;
    target.classList.add('is-active');
    if (!state.shotMode) {
      if (dir === 'forward') target.classList.add('anim-forward');
      else if (dir === 'back') target.classList.add('anim-back');
      else target.classList.add('anim-fade');
    }
    target.scrollTop = 0;

    const tabbar = $('#tabbar');
    const isMain = MAIN_SCREENS.includes(name);
    tabbar.classList.toggle('is-hidden', !isMain);
    if (isMain) tabbar.dataset.active = name;
    $$('.tab').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });

    if (name !== 'home') closeSheet();
    if (name === 'home') renderHome();
    if (name === 'result') renderResult();
    if (name === 'history') renderHistory();
    if (name === 'me') updateCounts();
    if (name === 'confirm') requestAnimationFrame(autoGrow);
    highlightAside(name);
  }

  function highlightAside(name) {
    const map = {
      welcome: 'welcome', home: 'home', history: 'history', me: 'me', confirm: 'confirm',
      loading: 'loading', connect: 'connect', result: state.variantIndex === 1 ? 'result-solid' : state.variantIndex === 2 ? 'result-challenge' : 'result'
    };
    const key = map[name] || '';
    $$('.aside-nav button').forEach((b) => b.classList.toggle('is-current', b.dataset.jump === key));
  }

  function switchTab(name) {
    if (!MAIN_SCREENS.includes(name)) return;
    const from = TAB_ORDER.indexOf(state.tab);
    const to = TAB_ORDER.indexOf(name);
    const dir = from === -1 ? 'fade' : to >= from ? 'forward' : 'back';
    showScreen(name, dir);
  }

  function goBack() {
    if (state.screen === 'confirm') {
      showScreen(state.confirmReturn || 'home', 'back');
    } else if (state.screen === 'result') {
      showScreen(state.returnScreen || 'home', 'back');
    } else if (state.screen === 'connect') {
      state.connectReturn === 'me' ? showScreen('me', 'back') : showScreen('welcome', 'back');
    }
  }

  /* ─────────── upload sheet ─────────── */
  function openSheet() {
    const layer = $('#sheet-layer');
    layer.classList.add('is-open');
    layer.setAttribute('aria-hidden', 'false');
    highlightAside('sheet');
  }
  function closeSheet() {
    const layer = $('#sheet-layer');
    if (!layer.classList.contains('is-open')) return;
    layer.classList.remove('is-open');
    layer.setAttribute('aria-hidden', 'true');
    if (state.screen) highlightAside(state.screen);
  }

  function chooseMode(mode) {
    if (state.screen !== 'confirm') state.confirmReturn = state.screen === 'result' ? 'home' : (state.screen || 'home');
    if (state.screen !== 'confirm') state.uploadFrom = state.screen === 'history' ? 'history' : 'home';
    state.draftMode = mode;
    closeSheet();
    showScreen('confirm', 'forward');
    applyDraft(mode);
  }

  function applyDraft(mode) {
    const ta = $('#question-input');
    const photo = $('#photo-card');
    const tags = $('.recog-tags');
    const label = $('.label-row label');
    const confirmScreen = $('.screen[data-screen="confirm"]');
    if (!ta) return;
    const isText = mode === 'text';
    if (confirmScreen) confirmScreen.classList.toggle('is-text-mode', isText);
    photo.classList.toggle('is-hidden', isText);
    if (tags) tags.style.display = isText ? 'none' : '';
    if (label) label.textContent = isText ? '题目文字' : '识别结果';
    if (isText) {
      ta.value = '';
      ta.placeholder = '把题目文字粘贴到这里，例如：在 △ABC 中，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。';
      ta.style.minHeight = '152px';
    } else {
      ta.value = SAMPLE_QUESTION;
      ta.placeholder = '';
      ta.style.minHeight = '';
    }
    autoGrow();
  }

  function autoGrow() {
    const ta = $('#question-input');
    if (!ta) return;
    const minH = parseFloat(ta.style.minHeight) || 78;
    const maxH = Math.max(minH + 40, 154);
    ta.style.height = 'auto';
    const h = Math.min(Math.max(ta.scrollHeight, minH), maxH);
    ta.style.height = h + 'px';
    ta.style.overflowY = ta.scrollHeight > maxH ? 'auto' : 'hidden';
  }

  /* ─────────── loading → result ─────────── */
  const LOAD_TOTAL = 4300;
  const LOAD_LABELS = ['正在读题、提取考点…', '正在真题库里找相似题…', '正在出新题并自检答案…', '马上就好…'];

  function updateLoading(pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    state.loadingProgress = pct;
    const pctEl = $('#loading-pct');
    const fill = $('#progress-fill');
    const label = $('#loading-label');
    pctEl.textContent = String(pct);
    fill.style.width = pct + '%';
    label.textContent = pct >= 100 ? LOAD_LABELS[3] : pct >= 62 ? LOAD_LABELS[2] : pct >= 27 ? LOAD_LABELS[1] : LOAD_LABELS[0];

    const ends = [27, 62, 100];
    $$('.lstep').forEach((el, i) => {
      const end = ends[i];
      const start = i === 0 ? 0 : ends[i - 1];
      const done = pct >= end;
      const active = pct >= start && pct < end;
      el.classList.toggle('done', done);
      el.classList.toggle('active', active);
      const mark = $('.ls-mark', el);
      if (done) mark.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>';
      else mark.textContent = String(i + 1);
    });
  }

  function stopLoading() {
    if (state.loadingTimer) clearInterval(state.loadingTimer);
    state.loadingTimer = null;
    state.loading = false;
  }

  function startLoading() {
    if (state.loading) stopLoading();
    state.loading = true;
    state.loadingStart = performance.now();
    state.variantIndex = 0;
    state.answerOpen = false;
    state.returnScreen = state.uploadFrom || 'home';
    const rec = currentRec();
    const eyebrow = $('#loading-eyebrow');
    const tags = $('#loading-tags');
    if (eyebrow) eyebrow.textContent = rec.subject + ' · 正在出题';
    if (tags) tags.textContent = '识别到 ' + rec.tags.slice(0, 2).join(' · ');
    showScreen('loading', 'forward');
    updateLoading(0);
    state.loadingTimer = setInterval(() => {
      const elapsed = performance.now() - state.loadingStart;
      const pct = Math.round((elapsed / LOAD_TOTAL) * 100);
      if (pct >= 100) {
        updateLoading(100);
        stopLoading();
        state.answerOpen = false;
        showScreen('result', 'forward');
        showToast('3 道变式已准备好，已存进错题本');
      } else {
        updateLoading(pct);
      }
    }, 50);
  }

  /* ─────────── home ─────────── */
  function renderHome() {
    const rec = records[0];
    const now = new Date();
    const week = '日一二三四五六'[now.getDay()];
    $('#home-date').textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 · 周' + week;
    const h = now.getHours();
    const hello = h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
    $('#home-greet').innerHTML = hello + '，<br><span>今天也慢慢来。</span>';
    $('#status-time').textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());

    $('#home-recent').innerHTML =
      '<button type="button" class="recent-card tone-' + rec.tone + '" data-record-id="' + rec.id + '" aria-label="回看最近记录：' + esc(rec.subject) + '">' +
        '<span class="recent-top">' +
          '<span class="recent-tag"><span class="recent-glyph">' + rec.glyph + '</span>' + esc(rec.subject) + '</span>' +
          '<span class="recent-status"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>已生成 ' + rec.variants.length + ' 道变式</span>' +
        '</span>' +
        '<span class="recent-q">' + esc(rec.question) + '</span>' +
        '<span class="recent-foot">' +
          '<span class="recent-meta">' + esc(rec.date + ' ' + rec.time + ' · ' + rec.source) + '</span>' +
          '<span class="recent-arrow"><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></span>' +
        '</span>' +
      '</button>';
    updateCounts();
  }

  function updateCounts() {
    const totalVariants = records.reduce((sum, r) => sum + r.variants.length, 0);
    const set = (sel, val) => { const el = $(sel); if (el) el.textContent = val; };
    set('#history-count', records.length);
    set('#variant-count', totalVariants);
    set('#me-count', records.length);
    set('#me-records', records.length + ' 道');
    set('#me-variants', totalVariants + ' 道');
  }

  /* ─────────── result ─────────── */
  function renderResult() {
    const rec = currentRec();
    const idx = state.variantIndex;
    const v = rec.variants[idx];
    if (!v) return;

    $('#origin-subject').textContent = rec.subject;
    $('#origin-date').textContent = recDate(rec);
    $('#origin-question').textContent = rec.question;
    $('#origin-tip').innerHTML = '<span class="tip-label">原题易错点</span><span>' + rec.tip + '</span>';

    $('#diff-tabs').innerHTML = rec.variants.map((it, i) =>
      '<button type="button" role="tab" class="diff-tab tone-' + it.tone + (i === idx ? ' is-active' : '') + '" data-variant="' + i + '" aria-selected="' + (i === idx) + '">' +
        '<span class="dt-kicker">' + (i + 1) + ' / 3 · ' + it.type + '</span>' +
        '<span class="dt-name"><i class="dt-dot"></i>' + it.level + '</span>' +
      '</button>'
    ).join('');

    const stars = '●'.repeat(v.stars) + '○'.repeat(3 - v.stars);
    const open = state.answerOpen;
    const qcard = $('#qcard');
    qcard.className = 'qcard tone-' + v.tone;
    qcard.innerHTML =
      '<div class="qcard-top">' +
        '<div class="qcard-index">' + pad2(idx + 1) + '<span>/ 03</span></div>' +
        '<span class="qcard-level">' + v.level + '</span>' +
      '</div>' +
      '<div class="qcard-text">' + v.question + '</div>' +
      '<div class="qcard-meta">' +
        '<span class="meta-item"><em>考点</em>' + v.point + '</span>' +
        '<span class="meta-item"><em>题型</em>' + v.type + '</span>' +
        '<span class="meta-item"><em>难度</em><span class="stars" aria-label="难度 ' + v.stars + ' / 3">' + stars + '</span></span>' +
        '<span class="meta-item"><em>建议</em>' + v.minutes + ' 分钟</span>' +
      '</div>' +
      '<div class="answer-panel' + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="answer-toggle" data-answer-toggle aria-expanded="' + open + '">' +
          '<span class="at-ico">答</span>' +
          '<span class="at-label">' + (open ? '收起答案与解析' : '查看答案与解析') + '</span>' +
          '<svg class="icon" aria-hidden="true"><use href="#i-chevron-down"/></svg>' +
        '</button>' +
        '<div class="answer-body"><div class="answer-clip"><div class="answer-inner">' +
          '<div class="answer-line"><span class="a-label">答案</span><span class="answer-value">' + v.answer + '</span></div>' +
          '<div class="steps-title">分步解析</div>' +
          '<ol class="steps">' + v.steps.map((s) => '<li>' + s + '</li>').join('') + '</ol>' +
          '<div class="ref-line"><svg class="icon" aria-hidden="true"><use href="#i-spark"/></svg><span><b>考法参考</b>' + v.reference + '</span></div>' +
          '<div class="trap-line"><b>易错提醒</b><span>' + v.trap + '</span></div>' +
          '<span class="selfcheck"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>AI 已自检 · 仍请对照标准答案核对</span>' +
        '</div></div></div>' +
      '</div>';

    const nextLabels = ['下一道：同类巩固', '下一道：综合提高', '再来一组'];
    const nb = $('#next-btn');
    nb.innerHTML = '<span>' + nextLabels[idx] + '</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>';
  }

  function animateCard() {
    const card = $('#qcard');
    card.classList.remove('q-anim');
    void card.offsetWidth;
    card.classList.add('q-anim');
  }

  function switchVariant(i) {
    const rec = currentRec();
    if (i < 0 || i >= rec.variants.length) return;
    if (i === state.variantIndex) return;
    state.variantIndex = i;
    state.answerOpen = false;
    renderResult();
    animateCard();
    highlightAside('result');
    const sc = $('.screen[data-screen="result"]');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (sc) sc.scrollTo({ top: 0, behavior: state.shotMode || reduce ? 'auto' : 'smooth' });
  }

  function nextVariant() {
    const rec = currentRec();
    if (state.variantIndex < rec.variants.length - 1) {
      switchVariant(state.variantIndex + 1);
    } else {
      showToast('演示版：正式版里，会基于原题再出 3 道全新的变式题');
    }
  }

  function toggleAnswer(btn) {
    const panel = btn.closest('.answer-panel');
    const willOpen = !panel.classList.contains('is-open');
    panel.classList.toggle('is-open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    $('.at-label', btn).textContent = willOpen ? '收起答案与解析' : '查看答案与解析';
    state.answerOpen = willOpen;
  }

  function openRecord(id) {
    const rec = records.find((r) => r.id === id);
    if (!rec) return;
    state.recordId = id;
    state.variantIndex = 0;
    state.answerOpen = false;
    state.returnScreen = state.screen === 'history' ? 'history' : 'home';
    showScreen('result', 'forward');
  }

  /* ─────────── history ─────────── */
  function renderHistory() {
    const chipsEl = $('#filter-chips');
    const listEl = $('#history-list');
    if (!chipsEl || !listEl) return;

    const subjects = Array.from(new Set(records.map((r) => r.subject)));
    if (state.filter !== 'all' && !subjects.includes(state.filter)) state.filter = 'all';
    chipsEl.innerHTML =
      '<button type="button" class="filter-chip' + (state.filter === 'all' ? ' is-active' : '') + '" data-filter="all">全部</button>' +
      subjects.map((s) => '<button type="button" class="filter-chip' + (state.filter === s ? ' is-active' : '') + '" data-filter="' + esc(s) + '">' + esc(s) + '</button>').join('');

    const q = state.query.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (state.filter !== 'all' && r.subject !== state.filter) return false;
      if (!q) return true;
      return (r.question + ' ' + r.subject + ' ' + r.tags.join(' ')).toLowerCase().includes(q);
    });

    if (!filtered.length) {
      listEl.innerHTML =
        '<div class="empty-result"><div class="er-ico"><svg class="icon" aria-hidden="true"><use href="#i-search"/></svg></div>' +
        '<strong>没找到这道错题</strong><p>换个关键词试试，或者点右上角的 ＋ 记下一道新错题。</p></div>';
      return;
    }

    const groups = [];
    filtered.forEach((r) => {
      const g = r.group || '更早';
      let bucket = groups.find((x) => x.name === g);
      if (!bucket) { bucket = { name: g, items: [] }; groups.push(bucket); }
      bucket.items.push(r);
    });

    listEl.innerHTML = groups.map((g) =>
      '<div class="history-group-label">' + esc(g.name) + '</div>' +
      g.items.map((rec) =>
        '<button type="button" class="record-card tone-' + rec.tone + '" data-record-id="' + rec.id + '" aria-label="回看错题：' + esc(rec.subject) + '">' +
          '<span class="record-mark">' + rec.glyph + '</span>' +
          '<span class="record-main">' +
            '<span class="record-meta">' +
              '<span class="record-date">' + esc(rec.date + ' ' + rec.time + ' · ' + rec.source) + '</span>' +
              '<span class="record-status"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>已生成 ' + rec.variants.length + ' 道</span>' +
            '</span>' +
            '<span class="record-q">' + esc(rec.question) + '</span>' +
            '<span class="record-foot">' +
              '<span class="record-tags">' + rec.tags.slice(0, 2).map((t) => '<span class="record-tag">' + esc(t) + '</span>').join('') + '</span>' +
              '<span class="record-source">回看 <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></span>' +
            '</span>' +
          '</span>' +
        '</button>'
      ).join('')
    ).join('');
  }

  /* ─────────── confirmation & connection ─────────── */
  function pickTemplate(text) {
    const t = text.replace(/\s+/g, '');
    if (/圆|半径|圆心|x²|y²|直线.*距离/.test(t)) return records.find((r) => r.id === 'circle');
    if (/数列|等差|等比|通项|裂项|S₅|S5|aₙ/.test(t)) return records.find((r) => r.id === 'seq');
    if (/△|三角形|正弦|余弦|对边|解三角|ABC/.test(t)) return records.find((r) => r.id === 'tri');
    return null;
  }

  function confirmQuestion() {
    const ta = $('#question-input');
    const text = ta.value.trim();
    if (text.length < 4) {
      showToast('请先输入或核对题目文字');
      ta.focus();
      return;
    }
    // 每次确认上传：新增一条错题记录（演示稿只存在内存里；正式版会在调用 API 前就落盘）
    // 界面演示稿只有三类示例题；按关键词选对应的示例变式，避免把旧题的标签和答案贴到新题上。
    const template = pickTemplate(text);
    if (!template) {
      showToast('界面演示稿只有 3 类示例题：解三角形、数列、圆与方程');
      ta.focus();
      return;
    }
    const now = new Date();
    const newRec = JSON.parse(JSON.stringify(template));
    newRec.id = 'upload-' + Date.now();
    newRec.group = '今天';
    newRec.date = (now.getMonth() + 1) + '月' + now.getDate() + '日';
    newRec.time = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    newRec.source = state.draftMode === 'text' ? '文字输入' : state.draftMode === 'album' ? '相册上传' : '拍照上传';
    newRec.question = text;
    newRec.tags = template.tags.slice();
    records.unshift(newRec);
    state.recordId = newRec.id;
    state.variantIndex = 0;
    state.answerOpen = false;
    state.returnScreen = state.uploadFrom || 'home';
    renderHome();
    startLoading();
  }

  let connBusy = false;
  function testConnection(btn) {
    if (connBusy) return;
    connBusy = true;
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>测试中…</span><svg class="icon" aria-hidden="true"><use href="#i-refresh"/></svg>';
    setTimeout(() => {
      connBusy = false;
      btn.disabled = false;
      btn.innerHTML = original;
      showToast('连接正常，可以开始出题了');
    }, 700);
  }

  let keyBusy = false;
  function testKey() {
    if (keyBusy) return;
    const input = $('#api-key-input');
    const value = input.value.trim();
    if (!value) {
      showToast('请先粘贴你的 API Key');
      input.focus();
      $('.key-input-wrap').classList.add('is-invalid');
      setTimeout(() => $('.key-input-wrap').classList.remove('is-invalid'), 500);
      return;
    }
    keyBusy = true;
    const btn = $('#test-key-btn');
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>正在测试连接…</span><svg class="icon" aria-hidden="true"><use href="#i-refresh"/></svg>';
    setTimeout(() => {
      keyBusy = false;
      btn.disabled = false;
      btn.innerHTML = '<span>连接成功，进入首页</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>';
      showToast('连接成功（界面演示，不会真的调用 API）');
      setTimeout(() => {
        input.value = '';
        btn.innerHTML = original;
        showScreen('home', 'forward');
      }, 800);
    }, 900);
  }

  /* ─────────── aside quick nav ─────────── */
  function doJump(name) {
    if (name === 'reset') {
      window.location.href = window.location.pathname;
      return;
    }
    if (name === 'welcome') { showScreen('welcome', 'back'); return; }
    if (name === 'home') { showScreen('home', 'fade'); return; }
    if (name === 'sheet') { if (state.screen !== 'home') showScreen('home', 'fade'); openSheet(); return; }
    if (name === 'confirm') {
      state.draftMode = 'photo'; state.confirmReturn = 'home'; state.returnScreen = 'home'; state.uploadFrom = 'home';
      showScreen('confirm', 'fade'); applyDraft('photo'); return;
    }
    if (name === 'loading') {
      state.recordId = 'tri'; state.variantIndex = 0; state.answerOpen = false; state.uploadFrom = 'home';
      startLoading(); return;
    }
    if (name === 'result' || name === 'result-solid' || name === 'result-challenge') {
      state.recordId = 'tri'; state.returnScreen = 'home';
      state.variantIndex = name === 'result-solid' ? 1 : name === 'result-challenge' ? 2 : 0;
      state.answerOpen = true;
      showScreen('result', 'fade'); return;
    }
    if (name === 'history') { showScreen('history', 'fade'); return; }
    if (name === 'me') { showScreen('me', 'fade'); return; }
    if (name === 'connect') { state.connectReturn = 'welcome'; showScreen('connect', 'fade'); return; }
  }

  /* ─────────── events ─────────── */
  document.addEventListener('click', (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;

    const jump = el.closest('[data-jump]');
    if (jump) { doJump(jump.dataset.jump); return; }

    const openBtn = el.closest('[data-open-sheet]');
    if (openBtn) { openSheet(); return; }

    const closeBtn = el.closest('[data-close-sheet]');
    if (closeBtn) { closeSheet(); return; }

    const modeBtn = el.closest('[data-upload-mode]');
    if (modeBtn) { chooseMode(modeBtn.dataset.uploadMode); return; }

    const tabBtn = el.closest('[data-tab]');
    if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }

    const goBtn = el.closest('[data-go]');
    if (goBtn) {
      if (goBtn.dataset.go === 'connect') {
        state.connectReturn = state.screen === 'me' ? 'me' : 'welcome';
        showScreen('connect', 'forward');
      }
      return;
    }

    const backBtn = el.closest('[data-back]');
    if (backBtn) { goBack(); return; }

    const ansBtn = el.closest('[data-answer-toggle]');
    if (ansBtn) { toggleAnswer(ansBtn); return; }

    const diffTab = el.closest('.diff-tab');
    if (diffTab) { switchVariant(Number(diffTab.dataset.variant)); return; }

    if (el.closest('#next-btn')) { nextVariant(); return; }

    const chip = el.closest('.filter-chip');
    if (chip) { state.filter = chip.dataset.filter || 'all'; renderHistory(); return; }

    const recEl = el.closest('[data-record-id]');
    if (recEl) { openRecord(recEl.dataset.recordId); return; }

    if (el.closest('#confirm-btn')) { confirmQuestion(); return; }
    if (el.closest('#test-conn')) { testConnection(el.closest('#test-conn')); return; }
    if (el.closest('#test-key-btn')) { testKey(); return; }

    const eye = el.closest('#key-eye');
    if (eye) {
      const inp = $('#api-key-input');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      eye.setAttribute('aria-label', show ? '隐藏 Key' : '显示 Key');
      return;
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'question-input') autoGrow();
    if (e.target && e.target.id === 'history-search') {
      state.query = e.target.value;
      renderHistory();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });

  /* ─────────── deep links for screenshots: ?shot=home etc. ─────────── */
  function applyShot(shot, params) {
    state.shotMode = true;
    document.documentElement.classList.add('shot-mode');
    const open = params.get('open') === null ? true : params.get('open') !== '0';

    if (shot === 'welcome') showScreen('welcome', 'none');
    else if (shot === 'home') showScreen('home', 'none');
    else if (shot === 'sheet') { showScreen('home', 'none'); openSheet(); }
    else if (shot === 'confirm') { state.confirmReturn = 'home'; showScreen('confirm', 'none'); applyDraft(params.get('mode') === 'text' ? 'text' : 'photo'); }
    else if (shot === 'loading') { showScreen('loading', 'none'); updateLoading(Number(params.get('pct') || 68)); }
    else if (shot === 'result') { state.recordId = 'tri'; state.variantIndex = 0; state.answerOpen = open; state.returnScreen = 'home'; showScreen('result', 'none'); }
    else if (shot === 'result-solid') { state.recordId = 'tri'; state.variantIndex = 1; state.answerOpen = open; state.returnScreen = 'home'; showScreen('result', 'none'); }
    else if (shot === 'result-challenge') { state.recordId = 'tri'; state.variantIndex = 2; state.answerOpen = open; state.returnScreen = 'home'; showScreen('result', 'none'); }
    else if (shot === 'history') showScreen('history', 'none');
    else if (shot === 'me') showScreen('me', 'none');
    else if (shot === 'connect') { state.connectReturn = 'welcome'; showScreen('connect', 'none'); }
    else showScreen('home', 'none');
  }

  function init() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    renderHome();
    updateCounts();
    if (shot) {
      applyShot(shot, params);
    } else {
      showScreen('home', 'none');
    }
  }

  init();
})();
