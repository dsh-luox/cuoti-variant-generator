// 把 src/ 的 HTML/CSS/JS 内联成一个可直接双击打开的单文件原型：index.html
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let html = read('src/index.html');
const css = read('src/styles.css');
const data = read('src/data.js');
const app = read('src/app.js');

if (!html.includes('<link rel="stylesheet" href="styles.css">')) throw new Error('stylesheet link missing');
if (!html.includes('<script src="data.js"></script>') || !html.includes('<script src="app.js"></script>')) throw new Error('script tags missing');

// Use function replacements: a string replacement would treat sequences like "$$" or "$&" in the JS as patterns.
html = html.replace('<link rel="stylesheet" href="styles.css">', () => '<style>\n' + css + '\n</style>');
html = html.replace('<script src="data.js"></script>', () => '<script>\n' + data + '\n</script>');
html = html.replace('<script src="app.js"></script>', () => '<script>\n' + app + '\n</script>');
html = html.replace('<title>错题变式 · 界面提案 v1</title>', () => '<title>错题变式 · 界面提案 v1（可交互原型）</title>');

fs.writeFileSync(path.join(ROOT, 'index.html'), html, 'utf8');
console.log('built index.html', fs.statSync(path.join(ROOT, 'index.html')).size, 'bytes');
