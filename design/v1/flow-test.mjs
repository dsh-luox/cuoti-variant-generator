// Interactive flow test against the prototype (no external deps, uses Node 26 WebSocket + Chrome CDP)
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname);
const PAGE = pathToFileURL(path.join(ROOT, process.env.CUOTI_PROTO === 'built' ? 'index.html' : path.join('src', 'index.html'))).href;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9348;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cuoti-flow-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--user-data-dir=' + tmp, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0, failed = 0;
function check(cond, label, extra = '') {
  if (cond) { passed++; console.log('PASS', label); }
  else { failed++; console.log('FAIL', label, extra); }
}

let ws;
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch('http://127.0.0.1:' + PORT + '/json/version')).ok) break; } catch {}
    await sleep(150);
  }
  const t = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) {
      const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
      m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('CONSOLE ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.text || '') + ' ' + JSON.stringify(r.exceptionDetails.exception));
    return r.result.value;
  };
  const click = (sel) => evalJS(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return 'NOT_FOUND'; el.click(); return 'OK';})()`);
  const waitFor = async (expression, ms = 8000) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (await evalJS(expression)) return true;
      await sleep(100);
    }
    return false;
  };
  const snap = () => evalJS(`JSON.stringify((()=>{
    const a=document.querySelector('.screen.is-active');
    return { screen:a&&a.dataset.screen, tab:document.querySelector('.tab.is-active')?.dataset.tab || null,
      tabHidden:document.querySelector('#tabbar').classList.contains('is-hidden'),
      sheetOpen:document.querySelector('#sheet-layer').classList.contains('is-open'),
      question:document.querySelector('#question-input')?.value || '',
      origin:document.querySelector('#origin-question')?.textContent || '',
      qtext:document.querySelector('#qcard .qcard-text')?.textContent || '',
      answerOpen:!!document.querySelector('.answer-panel.is-open'),
      variant:[...document.querySelectorAll('.diff-tab')].findIndex(x=>x.classList.contains('is-active')),
      toast:document.querySelector('#toast').textContent,
      toastOn:document.querySelector('#toast').classList.contains('is-show'),
      histCount:document.querySelectorAll('.record-card').length,
      homeRecent:document.querySelector('.recent-q')?.textContent || '',
      loadingPct:document.querySelector('#loading-pct')?.textContent || ''
    };})())`).then(JSON.parse);

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: PAGE });
  await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active')`);

  let s = await snap();
  check(s.screen === 'home' && s.tab === 'home' && !s.tabHidden, '初始：首页 + 底部导航「今天」', JSON.stringify(s));

  // home → sheet → photo
  await click('.home-screen [data-open-sheet]');
  await sleep(500);
  s = await snap();
  check(s.sheetOpen, '点「上传错题」打开底部弹层', JSON.stringify(s));
  await click('[data-upload-mode="photo"]');
  await sleep(500);
  s = await snap();
  check(s.screen === 'confirm' && !s.sheetOpen && s.question.includes('a = 2√3'), '选「拍照」→ 核对页，带识别文字', JSON.stringify(s));

  // edit text and confirm
  await evalJS(`(()=>{const ta=document.querySelector('#question-input'); ta.value = ta.value + '（我改的）'; ta.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await click('#confirm-btn');
  await sleep(500);
  s = await snap();
  check(s.screen === 'loading' && Number(s.loadingPct) >= 0 && Number(s.loadingPct) < 100, '确认 → 进入生成中，进度开始走', JSON.stringify(s));
  const newCount = await evalJS(`document.querySelector('#history-count').textContent`);
  check(newCount === '4', '确认上传先新增一条错题记录（3 → 4），再开始生成', 'count=' + newCount);
  const done = await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 8000);
  s = await snap();
  check(done && s.screen === 'result', '约 4 秒后自动进入变式结果', JSON.stringify(s));
  check(s.origin.includes('（我改的）'), '结果页显示修改后的原题文字', s.origin);
  check(!s.answerOpen, '答案默认收起（不剧透）', JSON.stringify(s));
  check(s.variant === 0 && s.qtext.includes('a = 4'), '默认展示第 1 道：基础加固', s.qtext);

  // answer toggle
  await click('[data-answer-toggle]');
  await sleep(300);
  s = await snap();
  check(s.answerOpen, '点「查看答案与解析」展开答案', JSON.stringify(s));
  check((await evalJS(`document.querySelector('.qcard .answer-value')?.textContent`) || '').includes('B = 30°'), '基础题答案 B = 30° 已渲染');
  await click('[data-answer-toggle]');
  await sleep(300);
  s = await snap(); check(!s.answerOpen, '再点一次可以收起答案');

  // diff tab switch + next
  await click('.diff-tab[data-variant="1"]');
  await sleep(300);
  s = await snap();
  check(s.variant === 1 && s.qtext.includes('a = √7') && !s.answerOpen, '切到「同类巩固」：题目更新且答案重新收起', JSON.stringify(s));
  await click('#next-btn');
  await sleep(300);
  s = await snap();
  check(s.variant === 2 && s.qtext.includes('周长的最大值'), '「下一道」→ 综合提高', JSON.stringify(s));
  await click('#next-btn');
  await sleep(200);
  s = await snap();
  check(s.toastOn && s.toast.includes('演示版'), '最后一道的「再来一组」在演示版给出提示', s.toast);

  // history via saved chip
  await click('.saved-chip');
  await sleep(500);
  s = await snap();
  check(s.screen === 'history' && s.tab === 'history' && s.histCount === 4, '「已存错题本」→ 错题本列表，4 条记录都在（含刚上传的）', JSON.stringify(s));

  // search
  await evalJS(`(()=>{const i=document.querySelector('#history-search'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,'圆'); i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await sleep(250);
  s = await snap(); const oneCard = await evalJS(`document.querySelector('.record-card')?.dataset.recordId || ''`);
  check(s.histCount === 1 && oneCard === 'circle', '搜索「圆」只剩 1 条对应错题', JSON.stringify({ count: s.histCount, id: oneCard }));
  await evalJS(`(()=>{const i=document.querySelector('#history-search'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,''); i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await sleep(200);
  await click('.filter-chip[data-filter="数列"]');
  await sleep(250);
  s = await snap(); const ids = await evalJS(`JSON.stringify([...document.querySelectorAll('.record-card')].map(x=>x.dataset.recordId))`);
  check(s.histCount === 1 && ids.includes('seq'), '筛选「数列」→ 只显示数列记录', ids);
  await click('.record-card');
  await sleep(500);
  s = await snap();
  check(s.screen === 'result' && s.origin.includes('等差数列') && s.variant === 0, '点开历史记录 → 回看该错题的变式结果', JSON.stringify(s));
  await click('.topbar [data-back]');
  await sleep(500);
  s = await snap();
  check(s.screen === 'history' && s.tab === 'history', '结果页返回 → 回到错题本', JSON.stringify(s));

  // tabs
  await click('.tab[data-tab="me"]');
  await sleep(400);
  s = await snap(); check(s.screen === 'me' && s.tab === 'me', '底部切到「我的」');
  await click('#test-conn');
  await sleep(1000);
  s = await snap(); check(s.toastOn && s.toast.includes('连接正常'), '点「测试连接」→ 给出连接正常提示', s.toast);
  await click('.link-btn[data-go="connect"]');
  await sleep(400);
  s = await snap(); check(s.screen === 'connect', '「更换 Key」→ 连接页');
  // empty key validation
  await click('#test-key-btn');
  await sleep(200);
  s = await snap(); check(s.toastOn && s.toast.includes('请先粘贴'), '空 Key 会被拦住并提示', s.toast);
  await evalJS(`(()=>{const i=document.querySelector('#api-key-input'); i.value='sk-test-not-real'; return true;})()`);
  await click('#test-key-btn');
  await sleep(1300);
  s = await snap(); check(s.screen === 'connect' && s.toast.includes('连接成功'), '填了 Key 后测试：演示性成功提示', JSON.stringify(s));
  const home2 = await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'home'`, 3500);
  s = await snap(); check(home2 && s.screen === 'home', '测试连接后进入首页', JSON.stringify(s));
  check(s.homeRecent.includes('（我改的）'), '首页「最近记录」同步为修改后的题目', s.homeRecent);

  // back behaviour: home -> recent -> result -> back -> home
  await click('.recent-card');
  await sleep(300);
  await click('.result-screen [data-back]');
  await sleep(300);
  s = await snap(); check(s.screen === 'home', '首页最近记录 → 结果 → 返回，仍回到首页');

  // aside quick jumps
  await click('.aside-nav [data-jump="sheet"]');
  await sleep(300);
  s = await snap(); check(s.screen === 'home' && s.sheetOpen, '旁栏「03 上传方式」直达弹层');
  await click('.sheet-backdrop');
  await sleep(300);
  s = await snap(); check(!s.sheetOpen, '点遮罩关闭弹层');
  await click('.aside-nav [data-jump="result-challenge"]');
  await sleep(400);
  s = await snap(); check(s.screen === 'result' && s.variant === 2 && s.answerOpen, '旁栏「11 综合提高」直达对应题并展开解析', JSON.stringify(s));

  // scroll to bottom to make sure content is reachable in challenge
  await evalJS(`(()=>{const a=document.querySelector('.screen.is-active'); a.scrollTop=a.scrollHeight; return true;})()`);
  await sleep(250);
  const bottomVisible = await evalJS(`(()=>{const a=document.querySelector('.screen.is-active'); return a.scrollHeight - a.scrollTop - a.clientHeight < 4;})()`);
  check(bottomVisible, '综合提高页可滚动到底');
  const hasSelfcheck = await evalJS(`!!document.querySelector('.selfcheck')`);
  check(hasSelfcheck, '解析末尾有自检与「仍请核对」提示');

  // 文字输入 → 应匹配到「数列」示例模板，考点/来源/加载文案应跟着题走
  await send('Page.navigate', { url: PAGE });
  await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active')`);
  await sleep(300);
  await click('.home-screen [data-open-sheet]'); await sleep(450);
  await click('[data-upload-mode="text"]'); await sleep(400);
  const textModeUI = await evalJS(`JSON.stringify({label:document.querySelector('.label-row label').textContent.trim(), helper:getComputedStyle(document.querySelector('.text-helper')).display, value:document.querySelector('#question-input').value})`).then(JSON.parse);
  check(textModeUI.label === '题目文字' && textModeUI.helper !== 'none' && textModeUI.value === '', '文字输入：标题改为「题目文字」并出现「接下来会发生什么」提示卡', JSON.stringify(textModeUI));
  await evalJS(`(()=>{const ta=document.querySelector('#question-input'); ta.value='已知等差数列 {aₙ} 中，a₁ = 1，a₃ = 5，求通项公式 aₙ 及前 n 项和 Sₙ。'; ta.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await click('#confirm-btn'); await sleep(350);
  const seqEyebrow = await evalJS(`document.querySelector('#loading-eyebrow').textContent`);
  check(seqEyebrow.includes('数列'), '文字上传「数列」题：加载页考点标题随题变为「数列」', seqEyebrow);
  const seqDone = await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 8000);
  s = await snap();
  const seqOrigin = await evalJS(`JSON.stringify({subject:document.querySelector('#origin-subject').textContent, tip:document.querySelector('#origin-tip').textContent, source:document.querySelector('#origin-date').textContent, firstQ:document.querySelector('.qcard-text').textContent.slice(0,30)})`).then(JSON.parse);
  check(seqDone && seqOrigin.subject === '数列' && seqOrigin.firstQ.includes('等差数列') && seqOrigin.tip.includes('首项与公差'), '文字上传「数列」题：结果页的考点、易错点、变式都属于数列', JSON.stringify(seqOrigin));

  await click('.saved-chip'); await sleep(450);
  const newTop = await evalJS(`JSON.stringify({count:document.querySelectorAll('.record-card').length, top:document.querySelector('.record-card .record-date').textContent, source:document.querySelector('.record-card .record-mark').textContent})`).then(JSON.parse);
  check(newTop.count === 4 && newTop.top.includes('文字输入'), '文字上传来源正确显示为「文字输入」，新记录排在最前', JSON.stringify(newTop));

  check(errors.length === 0, '全程没有 JS 异常/console error', errors.join(' | '));
  console.log('\nRESULT: passed=' + passed + ' failed=' + failed);
} catch (e) {
  console.error('TEST ERROR', e);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  if (failed > 0) process.exitCode = 1;
}
