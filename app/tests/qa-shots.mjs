// 手机版 App 外观截图（无头 Chrome + 模拟原生桥，只做视觉 QA；不影响 APK）
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const WWW = path.join(ROOT, 'www');
const OUT = path.join(ROOT, 'dist', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const valid = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'sample-valid.json'), 'utf8'));
const QA_Q = '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。';
const QA_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n4sAAAAASUVORK5CYII=';
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };
const server = http.createServer((req, res) => { try { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html'; const data = fs.readFileSync(path.join(WWW, p)); res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data); } catch (e) { res.writeHead(404); res.end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = 9363, DPORT = 9364;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cuoti-shots-'));
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--force-color-profile=srgb', '--remote-debugging-port=' + DPORT, '--user-data-dir=' + tmp, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = `(() => {
  const VALID = ${JSON.stringify(valid)};
  window.__QA_QUESTION = ${JSON.stringify(QA_Q)};
  window.__QA_IMG = ${JSON.stringify(QA_IMG)};
  window.__qa = { genCalls: 0, gen: { delay: 1800 }, httpFail: null };
  function reply(id, status, obj, delay) { setTimeout(() => window.__cuotiHttpResult(id, status, JSON.stringify(obj)), delay || 30); }
  window.CuotiNative = {
    getKey: function () { return localStorage.getItem('__qa_key') || ''; },
    saveKey: function (k) { localStorage.setItem('__qa_key', k); return true; },
    testKey: function (id, key) { reply(id, 200, { object: 'list', data: [{ id: 'deepseek-flash' }] }, 20); },
    pickImage: function (mode) { setTimeout(() => window.__cuotiImageResult(JSON.stringify({ ok: true, source: mode === 'album' ? 'album' : 'camera', dataUrl: window.__QA_IMG })), 30); },
    chat: function (id, key, bodyString) {
      const body = JSON.parse(bodyString);
      const kind = String(body.messages[0].content).indexOf('文字识别助手') >= 0 ? 'ocr' : 'gen';
      if (window.__qa.httpFail) { const st = window.__qa.httpFail; window.__qa.httpFail = null; return reply(id, st, { error: { message: 'QA simulated error' } }, 60); }
      if (kind === 'ocr') return reply(id, 200, { choices: [{ message: { content: JSON.stringify({ question: window.__QA_QUESTION, subject: '解三角形', tags: ['正弦定理', '余弦定理'], message: '' }) } }] }, 120);
      window.__qa.genCalls++;
      const out = JSON.parse(JSON.stringify(VALID));
      reply(id, 200, { choices: [{ message: { content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: { prompt_tokens: 111, completion_tokens: 222, total_tokens: 333 }, model: 'deepseek-flash' }, (window.__qa.gen && window.__qa.gen.delay) || 800);
    }
  };
})();`;
let ws;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:' + DPORT + '/json/version')).ok) break; } catch (e) {} await sleep(120); }
  const t = await (await fetch('http://127.0.0.1:' + DPORT + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  const click = (sel) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return 'NOT_FOUND'; el.click(); return 'OK';})()`);
  const waitFor = async (expr, ms = 9000) => { const start = Date.now(); while (Date.now() - start < ms) { if (await ev(expr)) return true; await sleep(100); } return false; };
  const shot = async (name) => { const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(png.data, 'base64')); console.log('shot', name); };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: mock });
  await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/index.html' });
  await waitFor(`document.readyState==='complete' && !!document.querySelector('.screen.is-active') && !!window.CuotiNative`);
  await sleep(450); await shot('01-welcome');
  await click('.welcome-cta [data-go="connect"]'); await sleep(500); await shot('02-connect');
  await ev(`(()=>{const i=document.querySelector('#api-key-input'); i.value='sk-test-valid-key-1234'; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
  await click('#test-key-btn'); await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'home'`, 4000); await sleep(600); await shot('03-home-empty');
  await click('.home-screen [data-open-sheet]'); await sleep(500); await click('[data-upload-mode="text"]'); await sleep(500);
  await ev(`(()=>{const ta=document.querySelector('#question-input'); ta.value=${JSON.stringify(QA_Q)}; ta.dispatchEvent(new Event('input',{bubbles:true})); ta.blur(); return true;})()`); await sleep(350); await shot('04-confirm-text');
  await click('#confirm-btn'); await sleep(450); await shot('05-loading');
  await waitFor(`document.querySelector('.screen.is-active')?.dataset.screen === 'result'`, 9000); await sleep(600); await shot('06-result-closed');
  await click('[data-origin-answer-toggle]'); await sleep(550); await shot('06b-origin-answer');
  await click('[data-origin-answer-toggle]'); await sleep(500);
  await click('[data-answer-toggle]'); await sleep(600); await shot('07-result-open');
  await click('.saved-chip'); await sleep(550); await shot('08-history');
  await click('.tab[data-tab="me"]'); await sleep(500); await shot('09-me');
  await click('.tab[data-tab="home"]'); await sleep(400);
  await click('.home-screen [data-open-sheet]'); await sleep(450); await click('[data-upload-mode="text"]'); await sleep(350);
  await ev(`(()=>{const ta=document.querySelector('#question-input'); ta.value=${JSON.stringify(QA_Q)}; ta.dispatchEvent(new Event('input',{bubbles:true})); window.__qa.httpFail=402; return true;})()`);
  await click('#confirm-btn'); await sleep(900); await shot('10-error');
  ws.close();
} finally { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.close(); } catch (e) {} await sleep(300); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
