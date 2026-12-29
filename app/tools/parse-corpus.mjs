// 解析 DxAThing/Gaokao-Math-Problems-Compilation 的 LaTeX 试卷 → 结构化草稿
// 输出：app/bank/draft/core.json + 汇总统计。只读原件，不改上游。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../www/core.js');
const HERE = import.meta.dirname;
const APP = path.resolve(HERE, '..');
const SRC_ROOT = path.join(HERE, 'gaokao-corpus', 'content');
const OUT = path.join(APP, 'bank', 'draft', 'questions-raw.json');
const COMMIT = process.env.CUOTI_CORPUS_COMMIT || '27ebe86b2b65b9106f37772af2878e6e0d7ff0ed';

const SOURCES = [
  { id: '2016-n1w', year: 2016, paper: '全国一卷（文科数学）', scope: '江西当年用全国一卷·文数', rel: '2016/national_paper_1_liberal.tex' },
  { id: '2017-n1w', year: 2017, paper: '全国一卷（文科数学）', scope: '江西当年用全国一卷·文数', rel: '2017/national_paper_1_liberal.tex' },
  { id: '2018-n1w', year: 2018, paper: '全国一卷（文科数学）', scope: '江西当年用全国一卷·文数', rel: '2018/national_paper_1_liberal.tex' },
  { id: '2019-n1w', year: 2019, paper: '全国一卷（文科数学）', scope: '江西当年用全国一卷·文数', rel: '2019/national_paper_1_liberal.tex' },
  { id: '2020-n1w', year: 2020, paper: '全国一卷（文科数学）', scope: '江西当年用全国一卷·文数', rel: '2020/national_paper_1_liberal.tex' },
  { id: '2021-nbw', year: 2021, paper: '全国乙卷（文科数学）', scope: '江西当年用全国乙卷·文数', rel: '2021/national_paper_b_liberal.tex' },
  { id: '2022-nbw', year: 2022, paper: '全国乙卷（文科数学）', scope: '江西当年用全国乙卷·文数', rel: '2022/national_paper_b_liberal.tex' },
  { id: '2023-nbw', year: 2023, paper: '全国乙卷（文科数学）', scope: '江西当年用全国乙卷·文数', rel: '2023/national_paper_b_liberal.tex' },
  { id: '2024-nh1', year: 2024, paper: '新高考全国一卷', scope: '江西新高考现行口径', rel: '2024/new_gaokao_paper_1.tex' },
  { id: '2025-n1', year: 2025, paper: '全国一卷', scope: '江西新高考现行口径', rel: '2025/national_paper_1.tex' },
  { id: '2026-n1', year: 2026, paper: '全国一卷', scope: '江西新高考现行口径', rel: '2026/national_paper_1.tex' }
];
SOURCES.forEach((s) => { s.tier = 'core'; });

// 补充参考卷：不是江西考生直接使用的卷子，只作命题风格/题量扩充的参考（报告要求扩到 500–800）。
const SUPPLEMENT = [];
for (const y of [2021, 2022, 2023]) {
  SUPPLEMENT.push(
    { id: `${y}-nh1`, year: y, paper: '新高考全国一卷（参考卷）', scope: '新高考I卷·参考卷', rel: `${y}/new_gaokao_paper_1.tex` },
    { id: `${y}-nh2`, year: y, paper: '新高考全国二卷（参考卷）', scope: '新高考II卷·参考卷', rel: `${y}/new_gaokao_paper_2.tex` },
    { id: `${y}-jaw`, year: y, paper: '全国甲卷（文科数学·参考卷）', scope: '全国甲卷·文数·参考卷', rel: `${y}/national_paper_a_liberal.tex` },
    { id: `${y}-jal`, year: y, paper: '全国甲卷（理科数学·参考卷）', scope: '全国甲卷·理数·参考卷', rel: `${y}/national_paper_a_science.tex` },
    { id: `${y}-nbl`, year: y, paper: '全国乙卷（理科数学·参考卷）', scope: '全国乙卷·理数·参考卷', rel: `${y}/national_paper_b_science.tex` }
  );
}
SUPPLEMENT.push(
  { id: '2024-nh2', year: 2024, paper: '新高考全国二卷（参考卷）', scope: '新高考II卷·参考卷', rel: '2024/new_gaokao_paper_2.tex' },
  { id: '2024-jaw', year: 2024, paper: '全国甲卷（文科数学·参考卷）', scope: '全国甲卷·文数·参考卷', rel: '2024/national_paper_a_liberal.tex' },
  { id: '2024-jal', year: 2024, paper: '全国甲卷（理科数学·参考卷）', scope: '全国甲卷·理数·参考卷', rel: '2024/national_paper_a_science.tex' },
  { id: '2025-n2', year: 2025, paper: '全国二卷（参考卷）', scope: '全国二卷·参考卷', rel: '2025/national_paper_2.tex' },
  { id: '2026-n2', year: 2026, paper: '全国二卷（参考卷）', scope: '全国二卷·参考卷', rel: '2026/national_paper_2.tex' }
);
// 老全国卷的 II / III 卷（文科、理科）作为补充参考；2016–2018 的题也有完整解析。
SUPPLEMENT.push(
  { id: '2016-n2w', year: 2016, paper: '全国二卷（文科数学·参考卷）', scope: '全国II卷·文数·参考卷', rel: '2016/national_paper_2_liberal.tex' },
  { id: '2016-n2l', year: 2016, paper: '全国二卷（理科数学·参考卷）', scope: '全国II卷·理数·参考卷', rel: '2016/national_paper_2_science.tex' },
  { id: '2016-n3w', year: 2016, paper: '全国三卷（文科数学·参考卷）', scope: '全国III卷·文数·参考卷', rel: '2016/national_paper_3_liberal.tex' },
  { id: '2016-n3l', year: 2016, paper: '全国三卷（理科数学·参考卷）', scope: '全国III卷·理数·参考卷', rel: '2016/national_paper_3_science.tex' },
  { id: '2017-n2w', year: 2017, paper: '全国二卷（文科数学·参考卷）', scope: '全国II卷·文数·参考卷', rel: '2017/national_paper_2_liberal.tex' },
  { id: '2017-n2l', year: 2017, paper: '全国二卷（理科数学·参考卷）', scope: '全国II卷·理数·参考卷', rel: '2017/national_paper_2_science.tex' },
  { id: '2018-n2w', year: 2018, paper: '全国二卷（文科数学·参考卷）', scope: '全国II卷·文数·参考卷', rel: '2018/national_paper_2_liberal.tex' }
);
for (const s of SUPPLEMENT) { s.tier = 'supplement'; SOURCES.push(s); }

function readBalanced(s, pos) {
  if (s[pos] !== '{') return null;
  let depth = 0;
  for (let i = pos; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return { content: s.slice(pos + 1, i), end: i + 1 }; }
  }
  return null;
}
function skipWs(s, i) { while (i < s.length && /\s/.test(s[i])) i++; return i; }
function readGroupsAfter(s, i, count) {
  const groups = [];
  let p = skipWs(s, i);
  for (let k = 0; k < count; k++) {
    const g = readBalanced(s, p);
    if (!g) break;
    groups.push(g.content);
    p = skipWs(s, g.end);
  }
  return { groups, end: p };
}
function readSolutionCommand(s, from) {
  const re = /\\solution\b/g; re.lastIndex = from;
  const m = re.exec(s);
  if (!m) return null;
  let p = skipWs(s, m.index + m[0].length);
  // optional star
  if (s[p] === '*') p = skipWs(s, p + 1);
  const g = readBalanced(s, p);
  return g ? { content: g.content, start: m.index, end: g.end } : null;
}
function detectType(sectionTitle) {
  if (/多选/.test(sectionTitle)) return '多选题';
  if (/单选/.test(sectionTitle)) return '单选题';
  if (/填/.test(sectionTitle)) return '填空题';
  if (/解答|选考/.test(sectionTitle)) return '解答题';
  return sectionTitle || '解答题';
}
function clean(s) { return s.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim(); }
function countChoices(s, pos) {
  const { groups } = readGroupsAfter(s, pos, 4);
  return groups;
}
function stripCommandsAndWhitespace(s) {
  // remove layout declarations/figure wrapper commands only (keep content natural for prompt)
  let t = s;
  t = t.replace(/\\texfigure\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g, '\n[题图]\n');
  t = t.replace(/\\FigureLayoutDeclare\{[^{}]*\}(?:\{[^{}]*\}){2,3}/g, '');
  t = t.replace(/\\solutionfigure\s*\{[\s\S]*?\}\s*/g, '');
  t = t.replace(/\\label\{[^{}]*\}/g, '');
  return clean(t);
}

let total = 0, withAnswer = 0, withSolution = 0, withFigure = 0, choiceCnt = 0;
const questions = [];
const summary = [];

for (const src of SOURCES) {
  const file = path.join(SRC_ROOT, src.rel);
  let raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const chapter = (raw.match(/\\chapter\{([^}]*)\}/) || [])[1] || '';
  const secMatches = [...raw.matchAll(/^\\section\{([^}]*)\}/gm)];
  let n = 0;
  const perSec = [];
  for (let si = 0; si < secMatches.length; si++) {
    const sec = secMatches[si];
    const title = sec[1];
    const start = sec.index + sec[0].length;
    const end = si + 1 < secMatches.length ? secMatches[si + 1].index : raw.length;
    const body = raw.slice(start, end);
    const probRe = /\\begin\{problem\}([\s\S]*?)\\end\{problem\}/g;
    const matches = [...body.matchAll(probRe)];
    perSec.push({ title, count: matches.length });
    for (let pi = 0; pi < matches.length; pi++) {
      const m = matches[pi];
      n++;
      const nextStart = pi + 1 < matches.length ? matches[pi + 1].index : body.length;
      const fullBlock = body.slice(m.index, nextStart);
      const pContent = m[1];
      const afterProblem = body.slice(m.index + m[0].length, nextStart);

      // choices
      let options = [];
      let stem = pContent;
      const cm = /\\choices\b/.exec(pContent);
      if (cm) {
        const pos = cm.index + cm[0].length;
        const parsed = readGroupsAfter(pContent, pos, 4);
        options = parsed.groups.map(clean);
        // remove the command + the consumed groups from stem
        const consumedEnd = parsed.end;
        stem = pContent.slice(0, cm.index) + pContent.slice(consumedEnd);
        choiceCnt++;
      }
      const am = /\\begin\{answer\}([\s\S]*?)\\end\{answer\}/.exec(fullBlock);
      const answer = am ? clean(am[1]) : '';
      let sol = '';
      const sm = /\\begin\{solution\}([\s\S]*?)\\end\{solution\}/.exec(fullBlock);
      if (sm) sol = clean(sm[1]);
      else { const sc = readSolutionCommand(body, m.index + m[0].length); if (sc && sc.start < nextStart) sol = clean(sc.content); }

      // strip answer/solution environments/commands from stem if they were nested inside problem
      stem = stem.replace(/\\begin\{answer\}[\s\S]*?\\end\{answer\}/g, '');
      stem = stem.replace(/\\begin\{solution\}[\s\S]*?\\end\{solution\}/g, '');
      stem = stripCommandsAndWhitespace(stem);
      const figureRe = /\\texfigure|\\includegraphics|\\FigureLayoutDeclare|\\begin\{center\}[\s\S]*?\\includegraphics|如图|图中|图\s*\d|图[12１２]|三视图|直观图|茎叶图|频率分布直方图|散点图/;
      const needsFigure = figureRe.test(pContent);
      const optional = /选考/.test(title);
      const type = detectType(title);
      const id = `gk-${src.id}-${String(n).padStart(2, '0')}`;
      const inferred = Core.inferSubject(stem);
      const item = {
        id,
        year: src.year,
        paper: src.paper,
        paperId: src.id,
        province: '江西',
        scope: src.scope,
        tier: src.tier,
        chapter,
        number: n,
        section: title,
        type,
        optional,
        choiceCount: options.length || undefined,
        stem,
        options: options.length ? options : undefined,
        answer: answer || '见解析',
        solution: sol || '',
        hasSolution: !!sol,
        needsFigure,
        subject: inferred.subject,
        knowledge: inferred.tags,
        difficulty: null,
        score: null,
        source: {
          repo: 'DxAThing/Gaokao-Math-Problems-Compilation',
          path: 'content/' + src.rel,
          url: `https://github.com/DxAThing/Gaokao-Math-Problems-Compilation/blob/${COMMIT}/content/${src.rel}`,
          license: 'CC BY-SA 4.0',
          upstream: 'deekur/gaokaomath (CC BY 4.0)',
          importedAt: new Date().toISOString().slice(0, 10),
          independentReview: 'pending'
        }
      };
      questions.push(item);
      total++; if (answer) withAnswer++; if (sol) withSolution++; if (needsFigure) withFigure++;
    }
  }
  summary.push({ id: src.id, chapter, sections: perSec, count: n });
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  meta: {
    name: '错题变式 · 高考数学真题参考库（核心批）',
    version: 'draft-core-2026-12-21',
    generatedAt: new Date().toISOString(),
    sourceNote: '从 DxAThing/Gaokao-Math-Problems-Compilation 的 LaTeX 源码整理（非官方发布，需继续逐题校对）；许可 CC BY-SA 4.0；上游 deekur/gaokaomath（CC BY 4.0）。',
    commit: COMMIT,
    count: questions.length
  },
  questions
}, null, 1), 'utf8');

console.log('TOTAL', total, 'withAnswer', withAnswer, 'withSolution', withSolution, 'needsFigure', withFigure, 'choices', choiceCnt);
for (const x of summary) console.log(x.id, x.chapter, x.count, JSON.stringify(x.sections));
console.log('WROTE', OUT);
