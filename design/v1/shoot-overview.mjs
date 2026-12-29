import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname);
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9349;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cuoti-overview-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--force-color-profile=srgb', '--remote-debugging-port=' + PORT, '--user-data-dir=' + tmp, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch('http://127.0.0.1:' + PORT + '/json/version')).ok) break; } catch {} await sleep(150); }
  const t = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 2280, height: 1400, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, 'overview.html')).href });
  await sleep(1500);
  await send('Runtime.evaluate', { expression: '(async()=>{await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode?i.decode().catch(()=>{}):Promise.resolve())); return true;})()', awaitPromise: true });
  await sleep(500);
  const info = await send('Runtime.evaluate', { returnByValue: true, expression: `JSON.stringify({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,imgs:[...document.images].map(i=>[i.getAttribute('src'),i.naturalWidth,i.naturalHeight])})` });
  console.log(info.result.value);
  const ih = JSON.parse(info.result.value).h;
  await send('Emulation.setDeviceMetricsOverride', { width: 2280, height: ih, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 2280, height: ih, scale: 1 } });
  fs.writeFileSync(path.join(ROOT, 'overview.png'), Buffer.from(png.data, 'base64'));
  console.log('overview.png', fs.statSync(path.join(ROOT, 'overview.png')).size, 'bytes', errors.length ? errors : 'no errors');
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
