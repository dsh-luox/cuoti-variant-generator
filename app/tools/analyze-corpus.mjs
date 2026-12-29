// 初探：列出已下载试卷的 section、problem/answer/solution 数量
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, 'gaokao-corpus', 'content');
const files = [];
function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.tex')) files.push(p); } }
walk(root); files.sort();
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
  const counts = {};
  for (const env of ['problem', 'answer', 'solution', 'choices']) {
    counts[env] = (s.match(new RegExp('\\\\begin\\{' + env + '\\}', 'g')) || []).length;
  }
  const secs = [...s.matchAll(/\\section\{([^}]*)\}/g)].map(m => m[1]);
  console.log('\n=== ' + path.relative(root, f) + ' (' + s.length + ' chars) ===');
  console.log(JSON.stringify(counts), 'sections:', JSON.stringify(secs));
  console.log('chapter:', (s.match(/\\chapter\{[^}]*\}/g) || []).join(' | ') || '(无)');
  console.log('texfigure:', (s.match(/\\texfigure/g) || []).length, 'includegraphics:', (s.match(/\\includegraphics/g) || []).length, 'tabular:', (s.match(/\\begin\{tabular\}/g) || []).length);
}
