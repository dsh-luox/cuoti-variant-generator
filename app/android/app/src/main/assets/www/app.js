/* 错题变式 · 手机版 v0.3 — 真实 App 逻辑
   本地记录存 localStorage；API Key 存 Android Keystore（经 CuotiNative）；
   所有大模型请求与拍照/相册都走原生桥。答案默认收起，只有按下按钮才展开；
   v0.3 起原题也有答案与分步解析（original），旧记录可点“补上原题解析”。 */
(function () {
  'use strict';

  var Core = window.CuotiCore;
  var BANK = window.CUOTI_BANK || { questions: [] };
  var Native = window.CuotiNative || null;
  var STORAGE_KEY = 'cuoti_v1_records';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    screen: null,
    tab: 'home',
    apiKey: '',
    recordId: null,
    variantIndex: 0,
    answerOpen: false,
    originAnswerOpen: false,
    returnScreen: 'home',
    connectReturn: 'welcome',
    confirmReturn: 'home',
    uploadFrom: 'home',
    draftMode: 'text',
    draftImage: null,
    ocrBusy: false,
    activeOcr: 0,
    awaitingPickMode: null,
    filter: 'all',
    query: '',
    loading: false,
    loadingStart: 0,
    loadingProgress: 0,
    loadingRetry: false,
    loadingTimer: null
  };

  var records = [];
  var toastTimer = null;
  var reqSeq = 0;
  var pendingHttp = Object.create(null);
  var generateSeq = 0;
  var activeGen = null;
  var originalFetchBusy = false;
  var keyBusy = false;
  var connBusy = false;

  /* ─────────── small helpers ─────────── */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function textHtml(v) { return esc(v).replace(/\n/g, '<br>'); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function clampText(s) { return typeof s === 'string' ? s : (s == null ? '' : String(s)); }
  function showToast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, ms || 2800);
  }
  function currentRec() {
    for (var i = 0; i < records.length; i++) if (records[i].id === state.recordId) return records[i];
    return records[0] || null;
  }

  function sameDay(a, b) { var x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); }
  function fmtTime(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtDate(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + fmtTime(ts); }
  function fmtRelative(ts) {
    var now = Date.now();
    if (sameDay(ts, now)) return '今天 ' + fmtTime(ts);
    if (sameDay(ts, now - 86400000)) return '昨天 ' + fmtTime(ts);
    return fmtDate(ts);
  }
  function groupLabel(ts) {
    var now = Date.now();
    if (sameDay(ts, now)) return '今天';
    if (sameDay(ts, now - 86400000)) return '昨天';
    var d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function inferStyle(subject) {
    var s = String(subject || '');
    if (/解三角|三角/.test(s)) return { glyph: '△', tone: 'lilac' };
    if (/数列/.test(s)) return { glyph: '∑', tone: 'peach' };
    if (/圆|椭圆|双曲线|抛物线|解析几何/.test(s)) return { glyph: '○', tone: 'mint' };
    if (/函数|导数/.test(s)) return { glyph: 'ƒ', tone: 'lilac' };
    if (/概率|统计/.test(s)) return { glyph: '%', tone: 'peach' };
    if (/立体/.test(s)) return { glyph: '◇', tone: 'mint' };
    if (/向量/.test(s)) return { glyph: '→', tone: 'lilac' };
    if (/复数/.test(s)) return { glyph: 'i', tone: 'mint' };
    if (/集合|逻辑/.test(s)) return { glyph: '∩', tone: 'peach' };
    if (/计数|排列|组合/.test(s)) return { glyph: '#', tone: 'peach' };
    return { glyph: '数', tone: 'lilac' };
  }
  function applyStyle(rec) { var st = inferStyle(rec.subject); rec.glyph = st.glyph; rec.tone = st.tone; }
  function maskKey(k) {
    k = String(k || '');
    if (k.length < 8) return '已保存（已隐藏）';
    return k.slice(0, 3) + '••••••••••••' + k.slice(-4);
  }

  /* ─────────── local persistence ─────────── */
  function saveRecords() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); return true; }
    catch (e) { showToast('本地存储空间不够，记录可能没保存成功', 4200); return false; }
  }
  function loadRecords() {
    var arr = [];
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
    } catch (e) { arr = []; }
    var changed = false;
    arr.forEach(function (r) {
      if (!r || typeof r !== 'object' || !r.id || !r.question) return;
      if (!Array.isArray(r.variants)) r.variants = [];
      if (!Array.isArray(r.tags)) r.tags = [];
      if (!r.tip) r.tip = '';
      if (!r.subject) r.subject = Core.inferSubject(r.question).subject;
      if (!r.createdAt) r.createdAt = Date.now();
      if (!r.status) r.status = r.variants.length === 3 ? 'complete' : 'error';
      if (r.status === 'generating') {
        r.status = 'error';
        r.error = '上次出题还没完成就退出了。原题已经保存，可以点重试重新出题。';
        changed = true;
      }
      applyStyle(r);
    });
    arr.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return { items: arr, changed: changed };
  }

  /* ─────────── native bridge ─────────── */
  function hasNative() { return !!(Native && typeof Native.chat === 'function'); }

  function nativeRequest(method, args, timeoutMs, label) {
    return new Promise(function (resolve) {
      if (!Native || typeof Native[method] !== 'function') {
        resolve({ status: 0, bodyText: '', json: null, netError: '当前不在安卓 App 内，无法调用手机功能。' });
        return;
      }
      var id = 'req-' + (++reqSeq) + '-' + Date.now();
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true; delete pendingHttp[id];
        resolve({ status: 0, bodyText: '', json: null, netError: (label || '请求') + '超时了，请检查网络后再试。' });
      }, timeoutMs || 60000);
      pendingHttp[id] = { resolve: function (r) { if (done) return; done = true; clearTimeout(timer); resolve(r); } };
      try {
        if (method === 'chat') Native.chat(id, state.apiKey || '', JSON.stringify(args[0]));
        else if (method === 'testKey') Native.testKey(id, args[0]);
        else resolve({ status: 0, bodyText: '', json: null, netError: '不支持的原生请求。' });
      } catch (e) {
        done = true; clearTimeout(timer); delete pendingHttp[id];
        resolve({ status: 0, bodyText: '', json: null, netError: '手机功能调用失败：' + (e && e.message ? e.message : e) });
      }
    });
  }
  function nativeChat(body, timeoutMs) { return nativeRequest('chat', [body], timeoutMs || 200000, '出题'); }
  function nativeTestKey(key) { return nativeRequest('testKey', [key], 30000, '连接测试'); }

  window.__cuotiHttpResult = function (id, status, bodyText) {
    var p = pendingHttp[id];
    if (!p) return;
    delete pendingHttp[id];
    var json = null, s = Number(status) || 0, text = typeof bodyText === 'string' ? bodyText : '';
    try { json = text ? JSON.parse(text) : null; } catch (e) { /* keep raw text */ }
    p.resolve({ status: s, bodyText: text, json: json });
  };

  window.__cuotiImageResult = function (jsonText) {
    var res;
    try { res = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText; } catch (e) { showToast('照片处理结果异常，再试一次吧'); return; }
    if (!res) return;
    if (res.cancelled) { showToast('已取消选择，没有上传照片'); state.awaitingPickMode = null; return; }
    if (!res.ok || !res.dataUrl) { state.awaitingPickMode = null; showToast(res.error || '照片没有选到，再试一次吧', 3600); return; }
    var source = res.source || state.awaitingPickMode || 'camera';
    state.awaitingPickMode = null;
    showPhotoConfirm(res.dataUrl, source);
  };

  function friendlyHttpError(resp, short) {
    var status = resp && resp.status;
    if (resp && resp.netError) return resp.netError;
    if (status === 0) return '网络连接没有成功。请检查手机网络后再试一次。';
    if (status === 401) return 'API Key 没有通过验证。请到「我的 → 更换 Key」重新填写正确的 Key。';
    if (status === 402) return 'DeepSeek 账户余额不足。请到 DeepSeek 开放平台充值后再试。';
    if (status === 429) return '请求有点频繁，等一会儿再试一次吧。';
    if (status >= 500) return 'DeepSeek 服务暂时繁忙，请稍后再试。';
    var msg = '';
    try { msg = resp.json && resp.json.error && resp.json.error.message ? resp.json.error.message : ''; } catch (e) {}
    if (!msg) msg = (resp && resp.bodyText || '').slice(0, 140);
    if (short) return '没有连上：' + (msg || ('服务返回错误 ' + status));
    return '出题服务返回了错误（' + status + '）：' + (msg || '请稍后再试。');
  }

  /* ─────────── screen navigation ─────────── */
  var MAIN = ['home', 'history', 'me'];
  var TABS = ['home', 'history', 'me'];

  function stopLoadingTimer() { if (state.loadingTimer) clearInterval(state.loadingTimer); state.loadingTimer = null; }
  function closeSheet() { var layer = $('#sheet-layer'); if (layer) { layer.classList.remove('is-open'); layer.setAttribute('aria-hidden', 'true'); } }
  function openSheet() { var layer = $('#sheet-layer'); if (layer) { layer.classList.add('is-open'); layer.setAttribute('aria-hidden', 'false'); } }

  function showScreen(name, dir) {
    var leaving = state.screen;
    state.screen = name;
    if (MAIN.indexOf(name) >= 0) state.tab = name;
    if (name !== 'confirm') { state.activeOcr++; state.ocrBusy = false; state.draftImage = null; state.awaitingPickMode = null; }
    if (leaving === 'loading' && name !== 'loading' && state.loading) { stopLoadingTimer(); state.loading = false; }
    $$('.screen').forEach(function (el) { el.classList.remove('is-active', 'anim-forward', 'anim-back', 'anim-fade'); });
    var target = $('.screen[data-screen="' + name + '"]');
    if (!target) return;
    target.classList.add('is-active');
    if (dir === 'forward') target.classList.add('anim-forward');
    else if (dir === 'back') target.classList.add('anim-back');
    else if (dir === 'fade') target.classList.add('anim-fade');
    target.scrollTop = 0;

    var tabbar = $('#tabbar');
    var isMain = MAIN.indexOf(name) >= 0;
    tabbar.classList.toggle('is-hidden', !isMain);
    if (isMain) tabbar.dataset.active = name;
    $$('.tab').forEach(function (b) {
      var on = b.dataset.tab === name;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (name !== 'home') closeSheet();
    if (name === 'home') renderHome();
    if (name === 'history') renderHistory();
    if (name === 'me') renderMe();
    if (name === 'result') renderResult();
    if (name === 'confirm') requestAnimationFrame(autoGrow);
  }

  function switchTab(name) {
    if (MAIN.indexOf(name) < 0) return;
    if (state.loading) return;
    var from = TABS.indexOf(state.tab), to = TABS.indexOf(name);
    showScreen(name, from < 0 ? 'fade' : (to >= from ? 'forward' : 'back'));
  }

  function goBack() {
    if (state.screen === 'confirm') { showScreen(state.confirmReturn || 'home', 'back'); return; }
    if (state.screen === 'result') { showScreen(state.returnScreen || 'home', 'back'); return; }
    if (state.screen === 'error') { showScreen(state.returnScreen || 'home', 'back'); return; }
    if (state.screen === 'connect') {
      if (state.connectReturn === 'me') showScreen('me', 'back');
      else showScreen(state.apiKey ? 'home' : 'welcome', 'back');
      return;
    }
    if (state.screen === 'loading') { cancelGeneration(); return; }
  }

  window.__nativeHandleBack = function () {
    var layer = $('#sheet-layer');
    if (layer && layer.classList.contains('is-open')) { closeSheet(); return true; }
    if (state.screen === 'confirm' || state.screen === 'result' || state.screen === 'error' || state.screen === 'connect') { goBack(); return true; }
    if (state.screen === 'loading') { cancelGeneration(); return true; }
    if (state.screen === 'history' || state.screen === 'me') { showScreen('home', 'back'); return true; }
    return false;
  };

  /* ─────────── home ─────────── */
  function renderHome() {
    var now = new Date();
    var w = '日一二三四五六'[now.getDay()];
    $('#home-date').textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 · 周' + w;
    var h = now.getHours();
    var hello = h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
    $('#home-greet').innerHTML = hello + '，<br><span>今天也慢慢来。</span>';

    var wrap = $('#home-recent');
    if (!records.length) {
      wrap.innerHTML = '<div class="empty-card"><span class="ec-ico"><svg class="icon"><use href="#i-book"/></svg></span><div><strong>错题本还空着</strong><p>点上面的「上传错题」，把第一道不会的题记下来吧。</p></div></div>';
      updateCounts();
      return;
    }
    var rec = records[0];
    var statusHtml = '';
    if (rec.status === 'complete') statusHtml = '<span class="recent-status"><svg class="icon"><use href="#i-check"/></svg>已生成 ' + rec.variants.length + ' 道变式</span>';
    else if (rec.status === 'error') statusHtml = '<span class="recent-status failed-ink">出题没成功 · 点开重试</span>';
    else statusHtml = '<span class="recent-status">正在出题…</span>';
    wrap.innerHTML =
      '<button type="button" class="recent-card tone-' + esc(rec.tone) + '" data-record-id="' + esc(rec.id) + '">' +
        '<span class="recent-top">' +
          '<span class="recent-tag"><span class="recent-glyph">' + esc(rec.glyph) + '</span>' + esc(rec.subject) + '</span>' +
          statusHtml +
        '</span>' +
        '<span class="recent-q">' + esc(rec.question) + '</span>' +
        '<span class="recent-foot">' +
          '<span class="recent-meta">' + esc(fmtDate(rec.createdAt) + ' · ' + rec.source) + '</span>' +
          '<span class="recent-arrow"><svg class="icon"><use href="#i-arrow-right"/></svg></span>' +
        '</span>' +
      '</button>';
    updateCounts();
  }

  function updateCounts() {
    var total = records.reduce(function (n, r) { return n + (r.status === 'complete' && r.variants ? r.variants.length : 0); }, 0);
    function set(sel, val) { var el = $(sel); if (el) el.textContent = val; }
    set('#history-count', records.length); set('#variant-count', total);
    set('#me-count', records.length); set('#me-records', records.length + ' 道'); set('#me-variants', total + ' 道');
  }

  /* ─────────── upload sheet & confirm ─────────── */
  function chooseMode(mode) {
    if (state.screen !== 'confirm') {
      state.confirmReturn = MAIN.indexOf(state.screen) >= 0 ? state.screen : 'home';
    }
    closeSheet();
    if (mode === 'text') { startTextDraft(); return; }
    state.awaitingPickMode = mode;
    if (!Native || typeof Native.pickImage !== 'function') { showToast('当前不在安卓 App 内，打不开相机或相册'); return; }
    try { Native.pickImage(mode); }
    catch (e) { state.awaitingPickMode = null; showToast('打不开相机或相册，请稍后再试'); }
  }

  function startTextDraft() {
    state.draftMode = 'text'; state.draftImage = null; state.ocrBusy = false; state.activeOcr++;
    var scr = $('.screen[data-screen="confirm"]');
    scr.classList.add('is-text-mode');
    var photo = $('#photo-card'); photo.classList.add('is-hidden');
    var ta = $('#question-input');
    ta.disabled = false; ta.value = ''; ta.placeholder = '把题目文字粘贴到这里，比如：在 △ABC 中，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。';
    ta.style.minHeight = '152px'; ta.style.height = '152px';
    $('#recog-label').textContent = '题目文字';
    $('#recog-tags').hidden = true;
    $('#ocr-overlay').hidden = true;
    showScreen('confirm', 'forward');
    autoGrow(); setConfirmReady(false);
    setTimeout(function () { if (state.screen === 'confirm') ta.focus(); }, 280);
  }

  function showPhotoConfirm(dataUrl, source) {
    state.draftMode = source === 'album' ? 'album' : 'photo';
    state.draftImage = dataUrl;
    state.draftConfirmedBusy = false;
    state.ocrBusy = true;
    var scr = $('.screen[data-screen="confirm"]');
    scr.classList.remove('is-text-mode');
    var photo = $('#photo-card'); photo.classList.remove('is-hidden');
    var img = $('#photo-preview'); img.src = dataUrl; img.hidden = false;
    $('#ocr-overlay').hidden = false;
    $('#ocr-status-text').textContent = '正在识别题目…';
    var ta = $('#question-input'); ta.disabled = true; ta.value = ''; ta.placeholder = '正在识别，请稍候…'; ta.style.minHeight = ''; ta.style.height = '78px';
    $('#recog-label').textContent = '识别结果';
    $('#recog-tags').hidden = true;
    showScreen('confirm', 'forward');
    autoGrow(); setConfirmReady(false);
    startOcr(dataUrl);
  }

  function setConfirmReady(ready) { var b = $('#confirm-btn'); if (b) b.disabled = !ready; }

  function setRecogTags(tags) {
    var el = $('#recog-tags');
    if (!tags || !tags.length) { el.hidden = true; return; }
    $('#recog-tag-1').textContent = tags[0] || '';
    $('#recog-tag-2').textContent = tags[1] || '';
    $('#recog-tag-2').style.display = tags[1] ? '' : 'none';
    el.hidden = false;
  }

  function autoGrow() {
    var ta = $('#question-input');
    if (!ta) return;
    var minH = parseFloat(ta.style.minHeight) || 78;
    var maxH = Math.max(minH + 40, 154);
    ta.style.height = 'auto';
    var h = Math.min(Math.max(ta.scrollHeight, minH), maxH);
    ta.style.height = h + 'px';
    ta.style.overflowY = ta.scrollHeight > maxH ? 'auto' : 'hidden';
  }

  function failOcr(token, msg) {
    if (token !== state.activeOcr || state.screen !== 'confirm') return;
    state.ocrBusy = false;
    $('#ocr-overlay').hidden = true;
    var ta = $('#question-input'); ta.disabled = false; ta.placeholder = '自动识别没成功，可以把题目文字手动输入在这里。';
    $('#recog-label').textContent = '题目文字'; $('#recog-tags').hidden = true;
    setConfirmReady(ta.value.trim().length >= 4);
    autoGrow();
    showToast(msg + ' 也可以手动输入题目文字。', 5200);
  }

  async function startOcr(dataUrl) {
    var token = ++state.activeOcr;
    state.ocrBusy = true;
    var resp;
    try { resp = await nativeChat(Core.makeOcrRequest(dataUrl), 100000); }
    catch (e) { resp = { status: 0, netError: '识别请求没有发出去。' }; }
    if (token !== state.activeOcr || state.screen !== 'confirm') return;

    if (resp.status !== 200) {
      failOcr(token, friendlyHttpError(resp));
      return;
    }
    var choice = resp.json && resp.json.choices && resp.json.choices[0];
    var content = choice && choice.message ? choice.message.content : '';
    var obj;
    try { obj = Core.parseModelJson(content); }
    catch (e) { failOcr(token, 'AI 识别回来的内容没看懂。'); return; }
    var q = clampText(obj && obj.question).trim();
    if (!q) { failOcr(token, (obj && obj.message) ? String(obj.message) : '图片里的字没看清。'); return; }

    var ta = $('#question-input');
    ta.disabled = false; ta.value = q; ta.placeholder = '';
    autoGrow();
    $('#recog-label').textContent = '识别结果';
    $('#ocr-overlay').hidden = true;
    state.ocrBusy = false;
    setConfirmReady(q.trim().length >= 4);
    var inf = Core.inferSubject(q);
    var tags = [];
    if (Array.isArray(obj.tags)) {
      obj.tags.forEach(function (t) { if (typeof t === 'string' && t.trim() && tags.length < 2) tags.push(t.trim()); });
    }
    if (tags.length === 0) tags = inf.tags.slice(0, 2);
    setRecogTags(tags);
    showToast('识别完成，请核对下面的题目文字', 2600);
  }

  /* ─────────── generation ─────────── */
  var LOAD_ENDS = [23, 55, 100];
  function updateLoading(pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    state.loadingProgress = pct;
    $('#loading-pct').textContent = String(pct);
    $('#progress-fill').style.width = pct + '%';
    var label;
    if (state.loadingRetry) label = pct >= 100 ? '马上就好…' : '上一遍没通过质检，AI 老师正在返工重算…';
    else label = pct >= 100 ? '马上就好…' : pct >= 55 ? '正在解原题、出新题并自检答案…' : pct >= 23 ? '正在整理考法与命题思路…' : '正在读题、提取考点…';
    $('#loading-label').textContent = label;
    $$('.lstep').forEach(function (el, i) {
      var end = LOAD_ENDS[i], start = i === 0 ? 0 : LOAD_ENDS[i - 1];
      var done = pct >= end, active = pct >= start && pct < end;
      el.classList.toggle('done', done); el.classList.toggle('active', active);
      var mark = $('.ls-mark', el);
      if (done) mark.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>';
      else mark.textContent = String(i + 1);
    });
  }

  function startLoadingTimer(seq) {
    stopLoadingTimer();
    state.loadingTimer = setInterval(function () {
      if (!activeGen || activeGen.seq !== seq) return;
      var el = performance.now() - state.loadingStart;
      var pct;
      if (state.loadingRetry) pct = Math.min(92, 10 + Math.round(82 * (1 - Math.exp(-el / 13000))));
      else pct = Math.min(92, Math.round(92 * (1 - Math.exp(-el / 15000))));
      updateLoading(pct);
    }, 90);
  }

  function cancelGeneration() {
    if (!state.loading) return;
    generateSeq++; activeGen = null;
    stopLoadingTimer(); state.loading = false;
    var rec = currentRec();
    if (rec && rec.status === 'generating') { rec.status = 'error'; rec.error = '已取消等待。原题已经保存在错题本里，点「重试出题」可以重新生成。'; saveRecords(); }
    showScreen('home', 'back');
    showToast('已取消等待，原题还在错题本里');
  }

  function finishGenerationWithError(rec, message) {
    stopLoadingTimer(); state.loading = false; activeGen = null;
    rec.status = 'error'; rec.error = message; saveRecords();
    showErrorScreen(rec);
  }

  function showErrorScreen(rec) {
    state.recordId = rec.id;
    $('#error-message').textContent = rec.error || '这次出题没有完成。原题已保存，可以点重试。';
    $('#error-origin').innerHTML = '<b>已保存的原错题</b>' + esc(rec.question);
    showScreen('error', 'forward');
  }

  async function generateForRecord(rec) {
    var seq = ++generateSeq;
    var thisGen = { seq: seq, recordId: rec.id };
    activeGen = thisGen;
    state.loading = true;
    state.loadingStart = performance.now();
    state.loadingRetry = false;
    state.recordId = rec.id;
    state.variantIndex = 0;
    state.answerOpen = false;
    state.originAnswerOpen = false;
    rec.status = 'generating'; rec.error = null; rec.qualityErrors = [];
    saveRecords();

    var inf = Core.inferSubject(rec.question);
    if (!rec.tags || !rec.tags.length) rec.tags = inf.tags;
    $('#loading-eyebrow').textContent = (rec.subject || '数学错题') + ' · 正在出题';
    $('#loading-tags').textContent = rec.tags && rec.tags.length ? '识别到 ' + rec.tags.slice(0, 2).join(' · ') : '正在提取题目的考点';

    var refs = Core.retrieveReferences(rec.question, BANK, 5);
    rec.refCount = refs.length;
    if (refs.length) {
      $('#loading-step2-title').textContent = '参考本地真题的考法';
      $('#loading-step2-desc').textContent = '找到 ' + refs.length + ' 道本地同考点真题作参照';
    } else {
      $('#loading-step2-title').textContent = '整理考法与命题思路';
      $('#loading-step2-desc').textContent = '按全国一卷风格命制，不照抄任何原题';
    }
    showScreen('loading', 'forward');
    updateLoading(0);
    if (!state.loading) { state.loading = true; state.loadingStart = performance.now(); }
    startLoadingTimer(seq);

    var lastErrors = [];
    var attempts = 2;
    for (var attempt = 1; attempt <= attempts; attempt++) {
      if (!activeGen || activeGen.seq !== seq) return;
      state.loadingRetry = attempt > 1;
      if (attempt > 1) { state.loadingStart = performance.now(); updateLoading(0); }
      var body = Core.makeGenerationRequest(rec.question, refs);
      if (attempt > 1) {
        body.messages.push({ role: 'user', content: '上一遍输出没有通过程序质检：' + lastErrors.slice(0, 6).join('；') + '。请按原来的全部要求重新命制这 3 道题，只输出完整合法 JSON，并确保答案精确、最简、没有近似值。' });
      }
      var resp = await nativeChat(body, 300000);
      if (!activeGen || activeGen.seq !== seq) return;
      if (resp.status !== 200) {
        finishGenerationWithError(rec, friendlyHttpError(resp) + (friendlyHttpError(resp).indexOf('原题') >= 0 ? '' : ' 原题已保存在错题本里。'));
        return;
      }
      var choice2 = resp.json && resp.json.choices && resp.json.choices[0];
      var content = choice2 && choice2.message ? choice2.message.content : '';
      var val;
      try {
        val = Core.validateGeneration(Core.parseModelJson(content), rec.question);
      } catch (e) { val = { ok: false, errors: ['返回内容不是有效 JSON：' + e.message] }; }
      if (val.ok) {
        var out = val.value;
        rec.subject = out.subject || rec.subject;
        rec.tags = out.tags || rec.tags;
        rec.tip = out.tip || '';
        rec.originalAnswer = out.original;
        rec.variants = out.variants;
        rec.status = 'complete'; rec.error = null; rec.completedAt = Date.now();
        rec.model = Core.MODEL; rec.refCount = refs.length;
        rec.qualityErrors = [];
        rec.usage = resp.json.usage ? {
          prompt_tokens: resp.json.usage.prompt_tokens || 0,
          completion_tokens: resp.json.usage.completion_tokens || 0,
          total_tokens: resp.json.usage.total_tokens || 0
        } : null;
        applyStyle(rec);
        saveRecords();
        updateCounts();
        stopLoadingTimer(); state.loading = false; activeGen = null;
        updateLoading(100);
        state.answerOpen = false;
        state.originAnswerOpen = false;
        renderResult();
        showScreen('result', 'forward');
        showToast('3 道变式已准备好，答案已藏起', 2400);
        return;
      }
      lastErrors = val.errors || ['质检未通过'];
      rec.qualityErrors = lastErrors.slice(0, 6);
    }

    finishGenerationWithError(rec, 'AI 给出了内容，但没有通过质检：' + lastErrors.slice(0, 3).join('；') + '。为避免把不严谨的题给你，我没有显示它。请点重试再出一次。');
  }

  function confirmQuestion() {
    if (state.ocrBusy) { showToast('正在识别题目，请稍候…'); return; }
    var ta = $('#question-input');
    var text = ta.value.trim();
    if (text.length < 4) { showToast('请先输入或核对题目文字'); ta.focus(); return; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var inf = Core.inferSubject(text);
    var now = Date.now();
    var rec = {
      id: 'r-' + now.toString(36) + '-' + Math.floor(Math.random() * 100000).toString(36),
      createdAt: now,
      question: text,
      source: state.draftMode === 'text' ? '文字输入' : state.draftMode === 'album' ? '相册上传' : '拍照上传',
      subject: inf.subject,
      tags: inf.tags.slice(),
      tip: '',
      originalAnswer: null,
      variants: [],
      status: 'generating',
      error: null,
      model: Core.MODEL,
      refCount: 0
    };
    applyStyle(rec);
    records.unshift(rec);
    saveRecords();
    state.recordId = rec.id;
    state.uploadFrom = state.confirmReturn || 'home';
    state.returnScreen = state.uploadFrom;
    state.variantIndex = 0; state.answerOpen = false;
    state.originAnswerOpen = false;
    state.loadingStart = performance.now();
    renderHome();
    generateForRecord(rec);
  }

  /* ─────────── result ─────────── */
  function answerInnerHtml(v) {
    return '<div class="answer-line"><span class="a-label">答案</span><span class="answer-value">' + textHtml(v.answer) + '</span></div>' +
      '<div class="steps-title">分步解析</div>' +
      '<ol class="steps">' + (v.steps || []).map(function (s) { return '<li>' + textHtml(s) + '</li>'; }).join('') + '</ol>' +
      '<div class="ref-line"><svg class="icon" aria-hidden="true"><use href="#i-spark"/></svg><span><b>考法参考</b>' + esc(v.reference) + '</span></div>' +
      '<div class="trap-line"><b>易错提醒</b><span>' + esc(v.trap) + '</span></div>' +
      '<span class="selfcheck"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>AI 已自检 · 仍请对照标准答案核对</span>';
  }

  function originalAnswerInnerHtml(oa) {
    return '<div class="answer-line"><span class="a-label">原题答案</span><span class="answer-value">' + textHtml(oa.answer) + '</span></div>' +
      '<div class="steps-title">原题分步解析</div>' +
      '<ol class="steps">' + (oa.steps || []).map(function (s) { return '<li>' + textHtml(s) + '</li>'; }).join('') + '</ol>' +
      (oa.selfCheck ? '<div class="origin-selfcheck"><b>原题回验</b><span>' + esc(oa.selfCheck) + '</span></div>' : '');
  }

  function renderResult() {
    var rec = currentRec();
    if (!rec || !rec.variants || rec.variants.length !== 3) return;
    if (state.variantIndex < 0 || state.variantIndex > 2) state.variantIndex = 0;
    var idx = state.variantIndex, v = rec.variants[idx];
    $('#origin-subject').textContent = rec.subject || '数学错题';
    $('#origin-date').textContent = fmtRelative(rec.createdAt);
    $('#origin-question').textContent = rec.question;
    $('#origin-tip').innerHTML = '<span class="tip-label">原题易错点</span><span>' + esc(rec.tip || '先读清题目条件，再动笔。') + '</span>';
    var originSlot = $('#origin-answer-slot');
    if (originSlot) {
      var oa = rec.originalAnswer;
      if (oa && oa.answer && oa.steps && oa.steps.length) {
        var oopen = !!state.originAnswerOpen;
        originSlot.innerHTML =
          '<div class="answer-panel origin-answer-panel' + (oopen ? ' is-open' : '') + '">' +
            '<button type="button" class="answer-toggle" data-origin-answer-toggle aria-expanded="' + oopen + '">' +
              '<span class="at-ico">解</span>' +
              '<span class="at-label">' + (oopen ? '收起原题答案与解析' : '查看原题答案与解析') + '</span>' +
              '<svg class="icon" aria-hidden="true"><use href="#i-chevron-down"/></svg>' +
            '</button>' +
            '<div class="answer-body">' + (oopen ? '<div class="answer-clip"><div class="answer-inner">' + originalAnswerInnerHtml(oa) + '</div></div>' : '') + '</div>' +
          '</div>';
      } else {
        originSlot.innerHTML = '<div class="origin-answer-missing"><span>这条是旧版记录，还没有原题解析</span><button type="button" class="origin-fetch-btn" data-original-answer-fetch>补上原题解析</button></div>';
      }
    }

    $('#diff-tabs').innerHTML = rec.variants.map(function (it, i) {
      return '<button type="button" role="tab" class="diff-tab tone-' + esc(it.tone) + (i === idx ? ' is-active' : '') + '" data-variant="' + i + '" aria-selected="' + (i === idx) + '">' +
        '<span class="dt-kicker">' + (i + 1) + ' / 3 · ' + esc(it.type) + '</span>' +
        '<span class="dt-name"><i class="dt-dot"></i>' + esc(it.level) + '</span></button>';
    }).join('');

    var dots = '●'.repeat(v.stars || (idx + 1)) + '○'.repeat(3 - (v.stars || (idx + 1)));
    var open = state.answerOpen;
    var optsHtml = '';
    if (Array.isArray(v.options) && v.options.length) {
      optsHtml = '<ol class="q-options">' + v.options.map(function (o, i) { return '<li><b>' + 'ABCD'[i] + '</b><span>' + textHtml(o) + '</span></li>'; }).join('') + '</ol>';
    }
    var qcard = $('#qcard');
    qcard.className = 'qcard tone-' + esc(v.tone);
    qcard.innerHTML =
      '<div class="qcard-top">' +
        '<div class="qcard-index">' + pad2(idx + 1) + '<span>/ 03</span></div>' +
        '<span class="qcard-level">' + esc(v.level) + '</span>' +
      '</div>' +
      '<div class="qcard-text">' + textHtml(v.question) + '</div>' + optsHtml +
      '<div class="qcard-meta">' +
        '<span class="meta-item"><em>考点</em>' + esc(v.point) + '</span>' +
        '<span class="meta-item"><em>题型</em>' + esc(v.type) + '</span>' +
        '<span class="meta-item"><em>难度</em><span class="stars" aria-label="难度 ' + v.stars + ' / 3">' + dots + '</span></span>' +
        '<span class="meta-item"><em>建议</em>' + esc(v.minutes) + ' 分钟</span>' +
      '</div>' +
      '<div class="answer-panel' + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="answer-toggle" data-answer-toggle aria-expanded="' + open + '">' +
          '<span class="at-ico">答</span>' +
          '<span class="at-label">' + (open ? '收起答案与解析' : '查看答案与解析') + '</span>' +
          '<svg class="icon" aria-hidden="true"><use href="#i-chevron-down"/></svg>' +
        '</button>' +
        // 默认完全不把答案放进 DOM：只有按下按钮后才创建答案节点，收起动画结束后再清空。
        '<div class="answer-body">' + (open ? '<div class="answer-clip"><div class="answer-inner">' + answerInnerHtml(v) + '</div></div>' : '') + '</div>' +
      '</div>';

    var labels = ['下一道：同类巩固', '下一道：综合提高', '完成 · 回到错题本'];
    $('#next-btn').innerHTML = '<span>' + labels[idx] + '</span>' + (idx === 2 ? '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' : '<svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>');
  }

  function animateCard() { var card = $('#qcard'); card.classList.remove('q-anim'); void card.offsetWidth; card.classList.add('q-anim'); }

  function switchVariant(i) {
    var rec = currentRec();
    if (!rec || !rec.variants || i < 0 || i >= rec.variants.length) return;
    if (i === state.variantIndex) return;
    state.variantIndex = i; state.answerOpen = false;
    renderResult(); animateCard();
    var sc = $('.screen[data-screen="result"]');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (sc) sc.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  function nextVariant() {
    var rec = currentRec();
    if (!rec) return;
    if (state.variantIndex < 2) switchVariant(state.variantIndex + 1);
    else { showScreen('history', 'forward'); showToast('这一组练完啦，错题还在这里，随时能回看'); }
  }

  function toggleAnswer(btn) {
    var panel = btn.closest('.answer-panel');
    var body = panel.querySelector('.answer-body');
    var willOpen = !panel.classList.contains('is-open');
    if (willOpen) {
      var t = $('#toast');
      if (t) t.classList.remove('is-show');
      clearTimeout(toastTimer);
      if (!body.querySelector('.answer-inner')) {
        var rec = currentRec();
        var v = rec && rec.variants ? rec.variants[state.variantIndex] : null;
        if (v) body.innerHTML = '<div class="answer-clip"><div class="answer-inner">' + answerInnerHtml(v) + '</div></div>';
      }
    }
    panel.classList.toggle('is-open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    $('.at-label', btn).textContent = willOpen ? '收起答案与解析' : '查看答案与解析';
    state.answerOpen = willOpen;
    if (!willOpen) {
      setTimeout(function () { if (!panel.classList.contains('is-open')) body.innerHTML = ''; }, 420);
    }
  }

  function toggleOriginAnswer(btn) {
    var panel = btn.closest('.origin-answer-panel');
    if (!panel) return;
    var body = panel.querySelector('.answer-body');
    var willOpen = !panel.classList.contains('is-open');
    if (willOpen) {
      var t = $('#toast');
      if (t) t.classList.remove('is-show');
      clearTimeout(toastTimer);
      if (!body.querySelector('.answer-inner')) {
        var rec = currentRec();
        if (rec && rec.originalAnswer) body.innerHTML = '<div class="answer-clip"><div class="answer-inner">' + originalAnswerInnerHtml(rec.originalAnswer) + '</div></div>';
      }
    }
    panel.classList.toggle('is-open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    var labelEl = panel.querySelector('.at-label');
    if (labelEl) labelEl.textContent = willOpen ? '收起原题答案与解析' : '查看原题答案与解析';
    state.originAnswerOpen = willOpen;
    if (!willOpen) {
      setTimeout(function () { if (!panel.classList.contains('is-open')) body.innerHTML = ''; }, 420);
    }
  }

  async function fetchOriginalSolution(btn) {
    if (originalFetchBusy) return;
    var rec = currentRec();
    if (!rec || !rec.question) return;
    originalFetchBusy = true;
    btn.disabled = true; btn.textContent = '正在解原题…';
    var ok = false;
    try {
      var resp = await nativeChat(Core.makeOriginalSolutionRequest(rec.question), 180000);
      if (resp.status !== 200) { showToast(friendlyHttpError(resp, true), 4600); return; }
      var choice = resp.json && resp.json.choices && resp.json.choices[0];
      var content = choice && choice.message ? choice.message.content : '';
      var val;
      try { val = Core.validateOriginalSolution(Core.parseModelJson(content)); }
      catch (e) { val = { ok: false, errors: ['返回内容不是有效 JSON：' + e.message] }; }
      if (!val.ok) { showToast('原题解析没有通过质检：' + (val.errors || []).slice(0, 2).join('；'), 5200); return; }
      rec.originalAnswer = val.value;
      rec.originalAnswerAt = Date.now();
      saveRecords();
      state.originAnswerOpen = true;
      renderResult();
      ok = true;
      showToast('原题答案与解析已补上');
    } catch (e) {
      showToast('网络连接失败，请稍后再试', 4200);
    } finally {
      originalFetchBusy = false;
      if (!ok && btn.isConnected) { btn.disabled = false; btn.textContent = '补上原题解析'; }
    }
  }

  function openRecord(id) {
    var rec = null;
    for (var i = 0; i < records.length; i++) if (records[i].id === id) rec = records[i];
    if (!rec) return;
    state.recordId = id; state.variantIndex = 0; state.answerOpen = false; state.originAnswerOpen = false;
    state.returnScreen = state.screen === 'history' ? 'history' : 'home';
    if (rec.status === 'complete' && rec.variants && rec.variants.length === 3) showScreen('result', 'forward');
    else showErrorScreen(rec);
  }

  /* ─────────── history ─────────── */
  function renderHistory() {
    var chips = $('#filter-chips'), list = $('#history-list');
    if (!chips || !list) return;
    updateCounts();
    var subjects = [];
    records.forEach(function (r) { var s = r.subject || '数学错题'; if (subjects.indexOf(s) < 0) subjects.push(s); });
    if (state.filter !== 'all' && subjects.indexOf(state.filter) < 0) state.filter = 'all';
    chips.innerHTML = '<button type="button" class="filter-chip' + (state.filter === 'all' ? ' is-active' : '') + '" data-filter="all">全部</button>' +
      subjects.map(function (s) { return '<button type="button" class="filter-chip' + (state.filter === s ? ' is-active' : '') + '" data-filter="' + esc(s) + '">' + esc(s) + '</button>'; }).join('');

    var q = state.query.trim().toLowerCase();
    var filtered = records.filter(function (r) {
      if (state.filter !== 'all' && r.subject !== state.filter) return false;
      if (!q) return true;
      return (r.question + ' ' + r.subject + ' ' + (r.tags || []).join(' ')).toLowerCase().indexOf(q) >= 0;
    });

    if (!records.length) {
      list.innerHTML = '<div class="empty-result"><div class="er-ico"><svg class="icon"><use href="#i-book"/></svg></div><strong>错题本还是空的</strong><p class="empty-hint">上传第一道不会的题，它会自动出现在这里，随时可以回看。</p></div>';
      return;
    }
    if (!filtered.length) {
      list.innerHTML = '<div class="empty-result"><div class="er-ico"><svg class="icon"><use href="#i-search"/></svg></div><strong>没找到这道错题</strong><p class="empty-hint">换个关键词试试，或者清除筛选看全部记录。</p><div class="er-actions"><button type="button" class="mini-btn" data-clear-filter>清除筛选和搜索</button></div></div>';
      return;
    }

    var groups = [];
    filtered.forEach(function (r) {
      var g = groupLabel(r.createdAt);
      var bucket = null;
      for (var i = 0; i < groups.length; i++) if (groups[i].name === g) bucket = groups[i];
      if (!bucket) { bucket = { name: g, items: [] }; groups.push(bucket); }
      bucket.items.push(r);
    });

    list.innerHTML = groups.map(function (g) {
      return '<div class="history-group-label">' + esc(g.name) + '</div>' + g.items.map(function (rec) {
        var status = '';
        if (rec.status === 'complete') status = '<span class="record-status"><svg class="icon"><use href="#i-check"/></svg>已生成 ' + rec.variants.length + ' 道</span>';
        else if (rec.status === 'error') status = '<span class="record-status failed-ink">出题没成功 · 点开重试</span>';
        else status = '<span class="record-status">正在出题…</span>';
        var tags = (rec.tags || []).slice(0, 2).map(function (t) { return '<span class="record-tag">' + esc(t) + '</span>'; }).join('');
        return '<button type="button" class="record-card tone-' + esc(rec.tone) + '" data-record-id="' + esc(rec.id) + '">' +
          '<span class="record-mark">' + esc(rec.glyph) + '</span>' +
          '<span class="record-main">' +
            '<span class="record-meta"><span class="record-date">' + esc(fmtDate(rec.createdAt) + ' · ' + rec.source) + '</span>' + status + '</span>' +
            '<span class="record-q">' + esc(rec.question) + '</span>' +
            '<span class="record-foot"><span class="record-tags">' + tags + '</span><span class="record-source">回看 <svg class="icon"><use href="#i-arrow-right"/></svg></span></span>' +
          '</span>' +
        '</button>';
      }).join('');
    }).join('');
  }

  /* ─────────── me & connect ─────────── */
  function renderMe() {
    updateCounts();
    var hasKey = !!state.apiKey;
    $('#conn-title').textContent = hasKey ? 'DeepSeek 已连接' : '还没连接 DeepSeek';
    $('#conn-sub').textContent = 'DeepSeek 官方 · ' + Core.MODEL;
    var st = $('#conn-status');
    if (hasKey) { st.innerHTML = '<i></i>正常'; st.classList.remove('failed-ink'); }
    else { st.innerHTML = '<i></i>未连接'; st.classList.add('failed-ink'); }
    $('#key-hint').textContent = hasKey ? maskKey(state.apiKey) : '未填写';
    var bankEl = $('#me-bank');
    if (bankEl) bankEl.textContent = ((BANK && BANK.questions) ? BANK.questions.length : 0) + ' 道';
  }

  function goConnect() {
    state.connectReturn = state.screen === 'me' ? 'me' : (state.apiKey ? 'home' : 'welcome');
    var inp = $('#api-key-input'); inp.value = ''; inp.type = 'password';
    var btn = $('#test-key-btn'); btn.disabled = false; btn.classList.remove('is-loading'); btn.innerHTML = '<span>测试连接</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>';
    $('.key-input-wrap').classList.remove('is-invalid');
    inp.placeholder = 'sk-••••••••••••••••••••';
    showScreen('connect', 'forward');
  }

  async function testKeyFlow() {
    if (keyBusy) return;
    var inp = $('#api-key-input'), key = inp.value.trim();
    if (!key) {
      showToast('请先粘贴你的 API Key'); inp.focus();
      $('.key-input-wrap').classList.add('is-invalid');
      setTimeout(function () { $('.key-input-wrap').classList.remove('is-invalid'); }, 500);
      return;
    }
    keyBusy = true;
    var btn = $('#test-key-btn'), original = btn.innerHTML;
    btn.disabled = true; btn.classList.add('is-loading');
    btn.innerHTML = '<span>正在测试连接…</span><svg class="icon" aria-hidden="true"><use href="#i-refresh"/></svg>';
    var resp = await nativeTestKey(key);
    keyBusy = false; btn.classList.remove('is-loading');
    if (resp.status === 200) {
      state.apiKey = key;
      if (Native && typeof Native.saveKey === 'function') { try { Native.saveKey(key); } catch (e) {} }
      btn.disabled = false;
      btn.innerHTML = '<span>连接成功，进入首页</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>';
      showToast('连接成功！');
      setTimeout(function () {
        inp.value = '';
        btn.innerHTML = original;
        if (state.connectReturn === 'me') showScreen('me', 'back'); else showScreen('home', 'forward');
      }, 750);
    } else {
      btn.disabled = false; btn.innerHTML = original;
      showToast(friendlyHttpError(resp, true), 4600);
      $('.key-input-wrap').classList.add('is-invalid');
      setTimeout(function () { $('.key-input-wrap').classList.remove('is-invalid'); }, 500);
      inp.focus();
    }
  }

  async function testExistingConnection(btn) {
    if (connBusy) return;
    if (!state.apiKey) { showToast('还没有填写 API Key。点「更换 Key」去连接吧。'); return; }
    connBusy = true;
    var original = btn.innerHTML;
    btn.disabled = true; btn.classList.add('is-loading');
    btn.innerHTML = '<span>测试中…</span><svg class="icon" aria-hidden="true"><use href="#i-refresh"/></svg>';
    var resp = await nativeTestKey(state.apiKey);
    connBusy = false; btn.disabled = false; btn.classList.remove('is-loading'); btn.innerHTML = original;
    if (resp.status === 200) showToast('连接正常，可以开始出题了');
    else showToast(friendlyHttpError(resp, true), 4600);
  }

  /* ─────────── event wiring ─────────── */
  document.addEventListener('click', function (e) {
    var el = e.target;
    if (!(el instanceof Element)) return;
    var m;

    if ((m = el.closest('[data-open-sheet]'))) { openSheet(); return; }
    if (el.closest('[data-close-sheet]')) { closeSheet(); return; }
    if ((m = el.closest('[data-upload-mode]'))) { chooseMode(m.dataset.uploadMode); return; }
    if ((m = el.closest('[data-tab]'))) { switchTab(m.dataset.tab); return; }
    if ((m = el.closest('[data-go]'))) { if (m.dataset.go === 'connect') goConnect(); return; }
    if (el.closest('[data-back]')) { goBack(); return; }
    if ((m = el.closest('[data-answer-toggle]'))) { toggleAnswer(m); return; }
    if ((m = el.closest('[data-origin-answer-toggle]'))) { toggleOriginAnswer(m); return; }
    if ((m = el.closest('[data-original-answer-fetch]'))) { fetchOriginalSolution(m); return; }
    if ((m = el.closest('.diff-tab'))) { switchVariant(Number(m.dataset.variant)); return; }
    if (el.closest('#next-btn')) { nextVariant(); return; }
    if ((m = el.closest('.filter-chip'))) { state.filter = m.dataset.filter || 'all'; renderHistory(); return; }
    if (el.closest('[data-clear-filter]')) {
      state.filter = 'all'; state.query = '';
      var si = $('#history-search'); if (si) si.value = '';
      renderHistory(); return;
    }
    if ((m = el.closest('[data-record-id]'))) { openRecord(m.dataset.recordId); return; }
    if (el.closest('#confirm-btn')) { confirmQuestion(); return; }
    if (el.closest('#retry-btn')) { var r = currentRec(); if (r) generateForRecord(r); return; }
    if (el.closest('#error-history-btn')) { showScreen('history', 'forward'); return; }
    if (el.closest('#error-key-btn')) { state.connectReturn = 'me'; goConnect(); return; }
    if ((m = el.closest('#test-conn'))) { testExistingConnection(m); return; }
    if (el.closest('#test-key-btn')) { testKeyFlow(); return; }
    if (el.closest('#key-eye')) {
      var inp = $('#api-key-input');
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      el.closest('#key-eye').setAttribute('aria-label', show ? '隐藏 Key' : '显示 Key');
      return;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'question-input') {
      autoGrow();
      if (state.screen === 'confirm' && !state.ocrBusy) setConfirmReady(e.target.value.trim().length >= 4);
    }
    if (e.target && e.target.id === 'history-search') { state.query = e.target.value; renderHistory(); }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  /* ─────────── init ─────────── */
  function init() {
    var loaded = loadRecords();
    records = loaded.items;
    try { state.apiKey = (Native && typeof Native.getKey === 'function') ? (Native.getKey() || '') : ''; } catch (e) { state.apiKey = ''; }
    saveRecords();
    updateCounts();

    // 让浏览器 QA 也能直接跳屏（只在 ?qa= 系列参数存在时用，安卓里不会用到）
    var qp = new URLSearchParams(location.search);
    var qa = qp.get('qa');
    if (qa) {
      state.apiKey = state.apiKey || 'sk-qa-demo-key';
      // QA 可给一个固定 recordId，便于截图/检测某个状态
      showScreen(homeOrQaScreen(qa), 'none');
      return;
    }

    if (state.apiKey) showScreen('home', 'none');
    else showScreen('welcome', 'none');
  }

  function homeOrQaScreen(qa) {
    var allowed = ['welcome', 'home', 'confirm', 'loading', 'result', 'history', 'me', 'connect', 'error'];
    if (allowed.indexOf(qa) >= 0) return qa;
    return 'home';
  }

  init();
})();
