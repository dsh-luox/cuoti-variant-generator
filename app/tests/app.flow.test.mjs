// 手机版 Web 界面真实流程测试：本地 HTTP + 无头 Chrome + 注入 CuotiNative 模拟桥（不产生任何 API 费用）
// 覆盖：首次欢迎→Key 连接（错误/成功）、纯文字上传、生成、答案默认隐藏→点按展开、三档切换、
//       拍照上传 → OCR → 核对 → 生成、安全重试（质检不通过自动返工）、记录持久化、标题居中。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const WWW = path.join(ROOT, 'www');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9361;
const valid = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'sample-valid.json'), 'utf8'));
const QA_Q = '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。';
const QA_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n4sAAAAASUVORK5CYII=';

let pass = 0, fail = 0;
const failures = [];
function check(cond, label, extra) {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; failures.push(label); console.log('FAIL', label, extra === undefined ? '' : (typeof extra === 'string' ? extra : JSON.stringify(extra))); }
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(WWW, p);
    if (!file.startsWith(WWW)) { res.writeHead(403); res.end(); return; }
    const data = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const httpPort = server.address().port;
const PAGE_URL = 'http://127.0.0.1:' + httpPort + '/index.html';

const mockInject = `(() => {
  const VALID = ${JSON.stringify(valid)};
  window.__QA_QUESTION = ${JSON.stringify(QA_Q)};
  window.__QA_ORIGINAL = ${JSON.stringify(valid.original)};
  window.__QA_IMG = ${JSON.stringify(QA_IMG)};
  window.__qa = { requests: [], genCalls: 0, gen: null, httpFail: null, ocrCalls: 0 };
  function reply(id, status, obj, delay) { setTimeout(() => window.__cuotiHttpResult(id, status, JSON.stringify(obj)), delay || 30); }
  window.CuotiNative = {
    getKey: function () { return localStorage.getItem('__qa_key') || ''; },
    saveKey: function (k) { localStorage.setItem('__qa_key', k); return true; },
    testKey: function (id, key) {
      if (key === 'sk-test-valid-key-1234') reply(id, 200, { object: 'list', data: [{ id: 'deepseek-flash' }] }, 20);
      else reply(id, 401, { error: { message: 'Authentication Fails (invalid api key)' } }, 20);
    },
    pickImage: function (mode) {
      setTimeout(() => window.__cuotiImageResult(JSON.stringify({ ok: true, source: mode === 'album' ? 'album' : 'camera', dataUrl: window.__QA_IMG })), 30);
    },
    chat: function (id, key, bodyString) {
      let body;
      try { body = JSON.parse(bodyString); } catch (e) { return reply(id, 400, { error: { message: 'bad request body' } }, 10); }
      const s0 = String(body.messages && body.messages[0] && body.messages[0].content || '');
      const kind = s0.indexOf('文字识别助手') >= 0 ? 'ocr' : (s0.indexOf('只解一道原错题') >= 0 ? 'orig' : 'gen');
      window.__qa.requests.push({ kind: kind, model: body.model, hasImage: !!(body.messages && body.messages[1] && Array.isArray(body.messages[1].content)) });
      if (window.__qa.httpFail) { const st = window.__qa.httpFail; window.__qa.httpFail = null; return reply(id, st, { error: { message: 'QA simulated error' } }, 40); }
      if (kind === 'ocr') {
        window.__qa.ocrCalls++;
        return setTimeout(() => window.__cuotiHttpResult(id, 200, JSON.stringify({ choices: [{ message: { content: JSON.stringify({ question: window.__QA_QUESTION, subject: '解三角形', tags: ['正弦定理', '余弦定理'], message: '' }) } }] })), 140);
      }
      if (kind === 'orig') {
        window.__qa.origCalls = (window.__qa.origCalls || 0) + 1;
        return reply(id, 200, { choices: [{ message: { content: JSON.stringify(window.__QA_ORIGINAL) } }] }, window.__qa.origDelay || 200);
      }
      window.__qa.genCalls++;
      const out = JSON.parse(JSON.stringify(VALID));
      if (window.__qa.gen && window.__qa.gen.badRemaining > 0) {
        window.__qa.gen.badRemaining--;
        out.variants[0].answer = 'B ≈ 0.5236';
      }
      reply(id, 200, { choices: [{ message: { content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: { prompt_tokens: 111, completion_tokens: 222, total_tokens: 333 }, model: 'deepseek-flash' }, (window.__qa.gen && window.__qa.gen.delay) || 650);
    }
  };
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cuoti-qa-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--force-color-profile=srgb', '--remote-debugging-port=' + PORT, '--user-data-dir=' + tmp, 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:' + PORT + '/json/version')).ok) break; } catch (e) {} await sleep(120); }
  const target = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map(); const jsErrors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') jsErrors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') jsErrors.push('CONSOLE ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const click = (sel) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return 'NOT_FOUND:'+${JSON.stringify(sel)}; el.click(); return 'OK';})()`);
  const waitFor = async (expr, ms = 9000) => { const start = Date.now(); while (Date.now() - start < ms) { if (await ev(expr)) return true; await sleep(100); } return false; };
  const snap = async () => { try { return JSON.parse(await ev(`JSON.stringify((()=>{
    const a=document.querySelector('.screen.is-active');
    const title=a && a.querySelector('.topbar-title');
    const tr=title?title.getBoundingClientRect():null;
    return {screen:a?a.dataset.screen:null, tab:document.querySelector('.tab.is-active')?.dataset.tab||null, tabHidden:document.querySelector('#tabbar').classList.contains('is-hidden'),
      sheet:document.querySelector('#sheet-layer').classList.contains('is-open'),
      qtext:document.querySelector('#qcard .qcard-text')?.textContent||'',
      answerOpen:!!document.querySelector('#qcard .answer-panel.is-open'),
      answerCount:document.querySelectorAll('#qcard .answer-value').length,
      originOpen:!!document.querySelector('.origin-answer-panel.is-open'),
      originAnswerCount:document.querySelectorAll('#origin-answer-slot .answer-value').length,
      originToggle:!!document.querySelector('[data-origin-answer-toggle]'),
      originMissing:!!document.querySelector('[data-original-answer-fetch]'),
      variant:[...document.querySelectorAll('.diff-tab')].findIndex(x=>x.classList.contains('is-active')),
      origin:document.querySelector('#origin-question')?.textContent||'',
      originSubject:document.querySelector('#origin-subject')?.textContent||'',
      toast:document.querySelector('#toast').textContent, toastOn:document.querySelector('#toast').classList.contains('is-show'),
      histCards:document.querySelectorAll('.record-card').length,
      homeRecent:document.querySelector('.recent-q')?.textContent||'',
      homeEmpty:!!document.querySelector('#home-recent .empty-card'),
      loadingEyebrow:document.querySelector('#loading-eyebrow')?.textContent||'',
      titleCenter: tr?Math.round(((tr.left+tr.width/2)-innerWidth/2)*100)/100:null,
      inputDisabled:document.querySelector('#question-input')?.disabled,
      inputVal:document.querySelector('#question-input')?.value||'',
      confirmDisabled:document.querySelector('#confirm-btn')?.disabled,
      recogLabel:document.querySelector('#recog-label')?.textContent||'',
      photoHidden:document.querySelector('#photo-card')?.classList.contains('is-hidden'),
      overlayHidden:document.querySelector('#ocr-overlay')?.hidden,
      helperDisplay:getComputedStyle(document.querySelector('.text-helper')).display,
      errorMsg:document.querySelector('#error-message')?.textContent||''
    };})())`)); } catch (e) { return {}; } };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: mockInject });
  await send('Page.navigate', { url: PAGE_URL });
  await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active') && !!window.CuotiNative`);
  await sleep(350);
  let s = await snap();
  check(s.screen === 'welcome' && s.tabHidden, '首次打开：显示欢迎页（无记录、要求先连接）', s);

  // 欢迎 → 连接页
  await click('.welcome-cta [data-go="connect"]'); await sleep(450);
  s = await snap(); check(s.screen === 'connect', '点开始使用 → 连接 DeepSeek 页面', s);
  check(s.titleCenter !== null && Math.abs(s.titleCenter) <= 1, '连接页 topbar 标题在屏幕水平居中', s.titleCenter);

  // 空 Key 拦截
  await click('#test-key-btn'); await sleep(250);
  s = await snap(); check(s.toastOn && s.toast.includes('请先粘贴'), '空 API Key 被拦住并提示', s.toast);
  // 错误 Key → 401
  await ev(`(()=>{const i=document.querySelector('#api-key-input'); i.value='sk-wrong-key-0000'; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await click('#test-key-btn'); await sleep(500);
  s = await snap(); check(s.toastOn && s.toast.includes('没有通过验证') && s.screen === 'connect', '错误 API Key：显示未通过验证，不离开连接页', s.toast);
  await sleep(900);
  // 正确 Key → 保存 → 进首页
  await ev(`(()=>{const i=document.querySelector('#api-key-input'); i.value='sk-test-valid-key-1234'; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await click('#test-key-btn'); await sleep(1300);
  s = await snap(); check(s.screen === 'home' && s.homeEmpty && s.tab === 'home', '正确 Key：测试通过 → 保存 Key → 首页（空错题本状态）', s);
  const savedKey = await ev(`localStorage.getItem('__qa_key')`);
  check(savedKey === 'sk-test-valid-key-1234', '通过后 Key 写入原生安全存储桥（模拟）');

  // 纯文字：上传 → 核对 → 生成 → 结果
  await click('.home-screen [data-open-sheet]'); await sleep(450);
  s = await snap(); check(s.sheet, '点上传错题 → 底部弹层打开');
  await click('[data-upload-mode="text"]'); await sleep(400);
  s = await snap();
  check(s.screen === 'confirm' && s.recogLabel === '题目文字' && s.photoHidden && s.helperDisplay !== 'none', '选粘贴或打字 → 题目文字模式 + 接下来会发生什么提示卡', s);
  check(s.confirmDisabled === true, '空文字时「开始出题」按钮不可点');
  await ev(`(()=>{const ta=document.querySelector('#question-input'); ta.value=${JSON.stringify(QA_Q)}; ta.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await sleep(100); s = await snap(); check(s.confirmDisabled === false, '输入题目文字后，确认按钮可点');
  await click('#confirm-btn'); await sleep(350);
  s = await snap(); check(s.screen === 'loading' && s.loadingEyebrow.includes('解三角形'), '确认 → 先保存记录再进入生成中（解三角形）', s);
  const gotResult1 = await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 8000);
  await sleep(450); // 等页面进入动画结束再量标题位置
  s = await snap();
  check(gotResult1 && s.origin === QA_Q && s.originSubject === '解三角形', '约 1 秒后进入结果页，显示原题', s);
  check(s.answerOpen === false && s.answerCount === 0 && s.originOpen === false && s.originAnswerCount === 0, '★★ 关键要求：结果页默认不渲染变式答案与原题答案（必须点按钮才出现）', {answerOpen:s.answerOpen, answerCount:s.answerCount, originOpen:s.originOpen, originAnswerCount:s.originAnswerCount});
  check(s.originToggle === true, 'v0.3：原题卡片里有「查看原题答案与解析」按钮');
  check(s.titleCenter !== null && Math.abs(s.titleCenter) <= 1, '★★ 修复点：变式结果标题在屏幕上端水平居中', s.titleCenter);
  check(s.variant === 0 && s.qtext.includes('a = 4'), '默认显示第 1 题：基础加固');

  // v0.3：原题的答案与解析（点开才出现）
  await click('[data-origin-answer-toggle]'); await sleep(500);
  s = await snap();
  const originAnswerText = await ev(`document.querySelector('#origin-answer-slot .answer-value')?.textContent||''`);
  const originStepCount = await ev(`document.querySelectorAll('#origin-answer-slot .steps li').length`);
  check(s.originOpen === true && s.originAnswerCount === 1 && s.answerCount === 0, 'v0.3：按下「查看原题答案与解析」原题解析才出现，变式答案仍藏起', {originOpen:s.originOpen, originAnswerCount:s.originAnswerCount, answerCount:s.answerCount});
  check(originAnswerText.includes('B = 30°') && originAnswerText.includes('c = 4') && originStepCount >= 2, 'v0.3：原题答案正确（B=30°，c=4）且有分步解析', {originAnswerText, originStepCount});
  await click('[data-origin-answer-toggle]'); await sleep(550);
  s = await snap(); check(s.originOpen === false && s.originAnswerCount === 0, 'v0.3：收起原题解析后内容也从 DOM 移除');

  // 点按钮才出现答案
  await click('[data-answer-toggle]'); await sleep(500);
  s = await snap();
  const answerValue = await ev(`document.querySelector('.answer-value')?.textContent || ''`);
  check(s.answerOpen === true && s.answerCount === 1 && answerValue.includes('B = 30°'), '★★ 按下「查看答案与解析」后，答案才出现', {open:s.answerOpen, value:answerValue});
  await click('[data-answer-toggle]'); await sleep(300);
  await sleep(250);
  s = await snap(); check(s.answerOpen === false && s.answerCount === 0, '收起答案后，答案内容从 DOM 中移除（隐藏彻底）', {open:s.answerOpen,count:s.answerCount});
  // 点当前难度不收起/不重播错误：打开答案后点当前tab应保持打开
  await click('[data-answer-toggle]'); await sleep(300);
  await click('.diff-tab[data-variant="0"]'); await sleep(200);
  s = await snap(); check(s.answerOpen === true && s.variant === 0, '再点已选中的难度 tab 不会把答案收起（防误触）', {open:s.answerOpen, variant:s.variant});
  await click('.diff-tab[data-variant="1"]'); await sleep(500);
  s = await snap(); check(s.variant === 1 && s.answerOpen === false && s.qtext.includes('a = √7'), '切到「同类巩固」：题目变、答案重新藏起', {variant:s.variant, open:s.answerOpen});
  await click('#next-btn'); await sleep(300);
  s = await snap(); check(s.variant === 2, '下一道 → 综合提高');
  await click('#next-btn'); await sleep(400);
  s = await snap(); check(s.screen === 'history' && s.histCards === 1 && s.tab === 'history', '最后一题：完成 → 回错题本，里面有 1 条记录', s);
  check((await ev(`document.querySelector('.record-date')?.textContent||''`)).includes('文字输入'), '错题本记录来源：文字输入');
  const firstCounts = JSON.parse(await ev(`JSON.stringify({h:document.querySelector('#history-count').textContent,v:document.querySelector('#variant-count').textContent})`));
  check(firstCounts.h === '1' && firstCounts.v === '3', '生成成功后错题本统计同步为 1 道错题 / 3 道变式（不是 0）', firstCounts);

  // 刷新页面：Key + 记录都应还在
  await send('Page.reload'); await sleep(1000);
  await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active') && !!window.CuotiNative`);
  await sleep(300);
  s = await snap();
  check(s.screen === 'home' && s.homeRecent === QA_Q, '刷新/重开：有 Key → 直接进首页，最近记录仍在（localStorage 持久化）', s);

  // 拍照上传 → 模拟相机返回 → OCR → 核对 → 生成
  await click('.home-screen [data-open-sheet]'); await sleep(450);
  await click('[data-upload-mode="photo"]'); await sleep(700);
  s = await snap();
  check(s.screen === 'confirm' && s.origin === '' && s.inputVal === QA_Q && s.inputDisabled === false && s.overlayHidden === true, '拍照 → 返回照片 → OCR 识别完成，文字自动填入核对框', s);
  check(s.recogLabel === '识别结果', '拍照模式标签是「识别结果」');
  const ocrInfo = await ev(`JSON.stringify({ocr:window.__qa.ocrCalls, reqs:window.__qa.requests.map(r=>r.kind), hasImage:window.__qa.requests.some(r=>r.kind==='ocr'&&r.hasImage), model:window.__qa.requests[0]&&window.__qa.requests[0].model})`).then(JSON.parse);
  check(ocrInfo.ocr === 1 && ocrInfo.hasImage && ocrInfo.model === 'deepseek-flash', 'OCR 请求带图片、模型 deepseek-flash、JSON 模式', ocrInfo);
  await click('#confirm-btn'); await sleep(350);
  s = await snap(); check(s.screen === 'loading', '拍照核对确认 → 生成中');
  await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 8000);
  s = await snap(); check(s.screen === 'result' && s.answerOpen === false && s.originToggle === true && s.originAnswerCount === 0, '拍照上传也得到结果与原题解析入口，答案默认收起', s);
  await click('.saved-chip'); await sleep(450);
  s = await snap(); check(s.histCards === 2 && (await ev(`document.querySelectorAll('.record-card')[0].textContent.includes('拍照上传')`)), '错题本现在有 2 条，新记录来源=拍照上传');
  await click('.record-card'); await sleep(450);
  s = await snap(); check(s.screen === 'result' && s.answerOpen === false && s.originToggle === true && s.originAnswerCount === 0, '点开错题本记录回看：变式答案和原题答案仍是收起的（刷新后原题解析也跟着记录保存）', s);
  await click('.topbar [data-back]'); await sleep(350);
  s = await snap(); check(s.screen === 'history', '结果页返回 → 回到错题本（记住来源路径）', s);

  // 自动返工：第一遍带上近似答案，程序验证不通过 → 自动重试第二遍成功
  await click('.tab[data-tab="home"]'); await sleep(300);
  await click('.home-screen [data-open-sheet]'); await sleep(450);
  await click('[data-upload-mode="text"]'); await sleep(350);
  await ev(`(()=>{const ta=document.querySelector('#question-input'); ta.value=${JSON.stringify(QA_Q)}; ta.dispatchEvent(new Event('input',{bubbles:true})); window.__qa.gen={badRemaining:1,delay:300}; window.__qa.genCalls=0; return true;})()`);
  await click('#confirm-btn'); await sleep(300);
  const gotRetry = await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 9000);
  s = await snap();
  check(gotRetry && (await ev('window.__qa.genCalls')) === 2, '质检拒绝近似答案（≈0.5236）→ 自动返工第二遍 → 成功', {screen:s.screen, calls:await ev('window.__qa.genCalls')});

  // 网络/余额类错误：402 → error screen，原题仍保存
  await click('.result-screen [data-back]'); await sleep(300);
  await click('.home-screen [data-open-sheet]'); await sleep(450);
  await click('[data-upload-mode="text"]'); await sleep(300);
  await ev(`(()=>{const ta=document.querySelector('#question-input'); ta.value=${JSON.stringify(QA_Q)}; ta.dispatchEvent(new Event('input',{bubbles:true})); window.__qa.httpFail=402; return true;})()`);
  await click('#confirm-btn'); await sleep(800);
  s = await snap();
  check(s.screen === 'error' && s.errorMsg.includes('余额不足') && s.errorMsg.includes('原题已保存'), 'HTTP 402 余额不足 → 进入失败页，说明原因并告知原题已保存', s);
  const countAfterFail = await ev(`document.querySelector('#history-count').textContent`);
  check(countAfterFail === '4', '失败也会留下一条错题记录（4 条），不丢原题', countAfterFail);
  // 重试 → 成功
  await ev(`window.__qa.gen={badRemaining:0,delay:1000}; window.__qa.genCalls=0;`);
  await click('#retry-btn'); await sleep(350);
  s = await snap(); check(s.screen === 'loading', '失败页点「重试出题」→ 重新进入生成中（不重复保存）');
  await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 8000);
  const countAfterRetry = await ev(`document.querySelector('#history-count').textContent`);
  check(countAfterRetry === '4' && (await ev('window.__qa.genCalls')) === 1, '重试成功后仍为 4 条（没有重复新增原题）');
  // 历史里应有失败状态已被清除
  await click('.saved-chip'); await sleep(400);
  const failedCards = await ev(`document.querySelectorAll('.record-status.failed-ink').length`);
  check(failedCards === 0, '重试成功后，该记录状态由失败恢复为已生成', failedCards);

  // 错题本搜索/筛选/清空
  await ev(`(()=>{const i=document.querySelector('#history-search'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,'xyz不存在'); i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await sleep(250); s = await snap();
  check(s.histCards === 0 && (await ev(`!!document.querySelector('[data-clear-filter]')`)), '错题本搜索无结果时出现「清除筛选和搜索」出口');
  await click('[data-clear-filter]'); await sleep(250); s = await snap();
  check(s.histCards === 4, '清除筛选后恢复 4 条记录');

  // 设置页测试连接 actually uses stored key
  await click('.tab[data-tab="me"]'); await sleep(400);
  s = await snap(); check(s.screen === 'me', '底部切到「我的」');
  const meSect = await ev(`JSON.stringify({title:document.querySelector('#conn-title').textContent,hint:document.querySelector('#key-hint').textContent,status:document.querySelector('#conn-status').textContent})`).then(JSON.parse);
  check(meSect.title.includes('已连接') && meSect.hint.includes('••') && !meSect.hint.includes('sk-test-valid-key-1234'), '「我的」页：连接已连接状态，Key 只以掩码显示，不显示原文', meSect);
  const bankShown = await ev(`JSON.stringify({ui:document.querySelector('#me-bank').textContent,total:window.CUOTI_BANK.questions.length})`).then(JSON.parse);
  check(bankShown.total >= 500 && bankShown.total <= 800 && bankShown.ui === bankShown.total + ' 道', '「我的」页显示本地真题库真实题数（' + bankShown.total + ' 道，500–800 内）', bankShown);
  await click('#test-conn'); await sleep(400);
  s = await snap(); check(s.toastOn && s.toast.includes('连接正常'), '「我的」测试连接：用已存 Key 测试通过', s.toast);

  // v0.3 旧记录兼容：v0.2 存下的记录没有 originalAnswer → 应显示“补上原题解析”，点后单独生成并保存
  await ev(`(()=>{const arr=JSON.parse(localStorage.getItem('cuoti_v1_records')||'[]'); const old=JSON.parse(JSON.stringify(arr[0])); delete old.originalAnswer; old.id='r-legacy-test'; old.createdAt=Date.now()-3600000; localStorage.setItem('cuoti_v1_records', JSON.stringify([old])); return true;})()`);
  await send('Page.reload'); await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active') && !!window.CuotiNative`); await sleep(350);
  await click('.tab[data-tab="history"]'); await sleep(350);
  await click('.record-card'); await sleep(450);
  s = await snap();
  check(s.screen === 'result' && s.originMissing === true && s.originOpen === false && s.originAnswerCount === 0, 'v0.3 旧版记录：没有原题解析时显示“补上原题解析”入口，不假装有答案', s);
  await ev(`window.__qa.origDelay=800; true`);
  await click('[data-original-answer-fetch]'); await sleep(200);
  const busyText = await ev(`document.querySelector('[data-original-answer-fetch]')?.textContent||''`);
  check(busyText.includes('正在解原题'), '点“补上原题解析”→ 请求中原题按钮显示“正在解原题…”', busyText);
  const gotOrig = await waitFor(`!!document.querySelector('.origin-answer-panel.is-open')`, 6000);
  s = await snap();
  const legacyAns = await ev(`document.querySelector('#origin-answer-slot .answer-value')?.textContent||''`);
  const legacySaved = JSON.parse(await ev(`(()=>{const a=JSON.parse(localStorage.getItem('cuoti_v1_records')||'[]'); return JSON.stringify({has:!!(a[0]&&a[0].originalAnswer),ans:a[0]&&a[0].originalAnswer?a[0].originalAnswer.answer:''});})()`));
  check(gotOrig && s.originOpen === true && s.originAnswerCount === 1 && legacyAns.includes('B = 30°') && s.answerOpen === false, 'v0.3 旧记录：补生成的原题答案已显示且变式答案仍藏起', {gotOrig, originOpen:s.originOpen, legacyAns});
  check(legacySaved.has === true && legacySaved.ans.includes('c = 4') && (await ev('window.__qa.origCalls')) === 1, 'v0.3 旧记录：补生成的原题解析写回 localStorage，下次回看不再重复请求');

  check(jsErrors.length === 0, '全程没有 JS 异常/console.error', jsErrors.slice(0, 4));

  // 额外：360dp 窄屏首页检查无横向溢出
  await click('.tab[data-tab="home"]'); await sleep(250);
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: false });
  await sleep(350);
  const narrow = JSON.parse(await ev(`JSON.stringify((()=>{const a=document.querySelector('.screen.is-active'); const h=document.querySelector('.hero-card').getBoundingClientRect(); return {docW:document.documentElement.scrollWidth, innerW:innerWidth, screenW:a.scrollWidth, heroRight:Math.round(h.right), vw:innerWidth};})())`));
  check(narrow.docW <= narrow.innerW && narrow.screenW <= narrow.innerW && narrow.heroRight <= narrow.vw + 1, '360dp 窄屏：首页无横向溢出', narrow);

  console.log('\nRESULT: passed=' + pass + ' failed=' + fail);
  if (fail) { console.log('FAILED:', failures); process.exitCode = 1; }
  ws.close();
} catch (e) {
  console.error('TEST ERROR', e);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.close(); } catch (e) {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}
