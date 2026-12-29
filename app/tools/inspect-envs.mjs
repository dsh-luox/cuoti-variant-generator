import fs from 'node:fs';
import path from 'node:path';
for (const f of ['2021/national_paper_b_liberal.tex', '2019/national_paper_1_liberal.tex', '2023/national_paper_b_liberal.tex', '2016/national_paper_1_liberal.tex']) {
  const s = fs.readFileSync(path.join(import.meta.dirname, 'gaokao-corpus/content', f), 'utf8').replace(/^\uFEFF/, '');
  const envs = [...s.matchAll(/\\begin\{([^}]+)\}/g)].map(m => m[1]); const cnt = {}; envs.forEach(e => cnt[e] = (cnt[e] || 0) + 1); console.log('\n###', f, JSON.stringify(cnt));
  console.log('unique envs', [...new Set(envs)].join(', '));
  console.log('--- after last \\section ---');
  const i = s.lastIndexOf('\\section'); console.log(s.slice(i, i + 1700));
  console.log('--- first 600 ---'); console.log(s.slice(0, 600));
}
