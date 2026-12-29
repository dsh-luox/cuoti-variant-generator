// Headless Chrome (CDP) → 390 × 844 手机屏幕截图（2x）
// 用法：node shoot.mjs [只截某一张，如 home]
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname);
const PAGE = pathToFileURL(path.join(ROOT, process.env.CUOTI_PROTO === 'built' ? 'index.html' : path.join('src', 'index.html'))).href;
const OUT = path.join(ROOT, 'screens');
fs.mkdirSync(OUT, { recursive: true });

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9347;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cuoti-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--force-color-profile=srgb', '--remote-debugging-port=' + PORT, '--user-data-dir=' + tmp, 'about:blank'
], { stdio: 'ignore', windowsHide: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevtools() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + PORT + '/json/version');
      if (r.ok) return r.json();
    } catch {}
    await sleep(150);
  }
  throw new Error('Chrome DevTools did not start');
}

const SHOTS = [
  { name: '01-welcome', query: 'shot=welcome' },
  { name: '02-home', query: 'shot=home' },
  { name: '03-upload-sheet', query: 'shot=sheet' },
  { name: '04-confirm', query: 'shot=confirm' },
  { name: '05-loading', query: 'shot=loading' },
  { name: '06-result-basic-open', query: 'shot=result' },
  { name: '06-result-basic-closed', query: 'shot=result&open=0' },
  { name: '07-result-solid', query: 'shot=result-solid' },
  { name: '08-result-challenge', query: 'shot=result-challenge' },
  { name: '09-history', query: 'shot=history' },
  { name: '10-me', query: 'shot=me' },
  { name: '11-connect', query: 'shot=connect' },
  { name: '12-confirm-text', query: 'shot=confirm&mode=text' }
];

const wanted = process.argv[2];

try {
  await waitForDevtools();
  const t = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

  let seq = 0;
  const pending = new Map();
  const problems = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    } else {
      if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('LOG ' + m.params.entry.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('CONSOLE ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });

  for (const s of SHOTS) {
    if (wanted && !s.name.includes(wanted)) continue;
    problems.length = 0;
    await send('Page.navigate', { url: PAGE + '?' + s.query });
    let ready = false;
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      try {
        const r = await send('Runtime.evaluate', { expression: 'document.readyState === "complete" && !!document.querySelector(".screen.is-active")', returnByValue: true });
        if (r.result.value) { ready = true; break; }
      } catch {}
    }
    if (!ready) throw new Error('page not ready: ' + s.name);
    await send('Runtime.evaluate', { expression: '(async()=>{ if (document.fonts && document.fonts.ready) await document.fonts.ready; return true; })()', awaitPromise: true, returnByValue: true });
    await sleep(180);
    const info = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `JSON.stringify((() => {
        const a = document.querySelector('.screen.is-active');
        const r = a ? a.getBoundingClientRect() : null;
        return {
          screen: a ? a.dataset.screen : null,
          viewport: [innerWidth, innerHeight],
          doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
          active: a ? { scrollH: a.scrollHeight, clientH: a.clientHeight, scrollW: a.scrollWidth, clientW: a.clientWidth } : null,
          phone: (() => { const p = document.querySelector('.phone'); if (!p) return null; const b = p.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })(),
          texts: document.querySelectorAll('.screen.is-active .toast').length
        };
      })())`
    });
    console.log(s.name, '→', info.result.value, problems.length ? problems : '');
    const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    fs.writeFileSync(path.join(OUT, s.name + '.png'), Buffer.from(png.data, 'base64'));
  }
  ws.close();
} finally {
  try { chrome.kill(); } catch {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
