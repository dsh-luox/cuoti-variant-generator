// 把 parse-corpus.mjs 的原始草稿清洗成「正式参考题库」并写入 App 的 bank.js
// 规则：宁缺毋滥。只收有完整解答、答案可核验、不属于已知有错源卷的题。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../www/core.js');
const HERE = import.meta.dirname;
const APP = path.resolve(HERE, '..');
const SRC = path.join(APP, 'bank', 'draft', 'questions-raw.json');
const OUT_JSON = path.join(APP, 'bank', 'questions.active.json');
const OUT_JS = path.join(APP, 'www', 'bank.js');
const OUT_EXCLUDED = path.join(APP, 'bank', 'excluded.json');

const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'));

// 来自试读审计的已知问题源卷（导语 README 自己也说明偶有印刷/转写错漏）：
// - 2021 全国甲卷文/理：选择题与填空题的正确答案/解析在源里缺失（answer=见解析）
// - 2023 全国乙卷理：多个选择题答案与题干不一致（源里有“按本页现稿无解/无正确选项”的编辑备注）
const BAD_PAPERS = new Set(['2021-jaw', '2021-jal', '2023-nbl']);

const active = [];
const excluded = [];
const reasons = {};
const seenStem = new Set();

function reject(q, why) { excluded.push({ id: q.id, paperId: q.paperId, number: q.number, type: q.type, why }); reasons[why] = (reasons[why] || 0) + 1; }

for (const q of raw.questions) {
  if (BAD_PAPERS.has(q.paperId)) { reject(q, 'bad-source-paper'); continue; }
  if (!q.hasSolution || !q.solution || q.solution.length < 10) { reject(q, 'no-source-solution'); continue; }
  if (!q.stem || q.stem.length < 8) { reject(q, 'empty-stem'); continue; }
  const isChoice = q.type === '单选题' || q.type === '多选题';
  if (isChoice) {
    if (!Array.isArray(q.options) || q.options.length !== 4) { reject(q, 'choice-options-not-4'); continue; }
    const a = String(q.answer || '').trim();
    if (!/^[ABCD]+$/.test(a) || new Set(a).size !== a.length) { reject(q, 'bad-choice-answer'); continue; }
    if (q.type === '单选题' && a.length !== 1) { reject(q, 'single-answer-length'); continue; }
    if (q.type === '多选题' && a.length < 2) { reject(q, 'multi-answer-length'); continue; }
  } else {
    if (q.options && q.options.length) { reject(q, 'non-choice-has-options'); continue; }
    if (q.type === '填空题' && (!q.answer || q.answer === '见解析')) { reject(q, 'empty-fill-answer'); continue; }
    if (q.type === '解答题' && (!q.answer)) { reject(q, 'empty-answer'); continue; }
  }
  if (/按本页现稿|无正确选项|现稿下/.test(q.answer || '')) { reject(q, 'source-editor-note'); continue; }
  // 同一道题在不同卷（文/理同题、甲乙卷同题）重复出现时只保留第一条：
  // SOURCES 把 core 放前面，所以优先保留江西主卷这一条。
  const stemKey = String(q.stem).replace(/\s+/g, '');
  if (seenStem.has(stemKey)) { reject(q, 'duplicate-stem'); continue; }
  seenStem.add(stemKey);
  active.push(q);
}

// 用 Core.inferSubject（和 App 检索用同一个函数）再算一次主题，保证题库主题与查询主题一致。
// 这仍是关键词启发式，不冒充人工标注。
for (const q of active) {
  const inf = Core.inferSubject(q.stem);
  q.subject = inf.subject || '数学错题';
  q.knowledge = (inf.tags && inf.tags.length) ? inf.tags : [q.subject];
}

const sources = [];
const seenSrc = new Set();
for (const q of raw.questions) {
  if (seenSrc.has(q.paperId)) continue; seenSrc.add(q.paperId);
  sources.push({ id: q.paperId, year: q.year, paper: q.paper, tier: q.tier, path: q.source.path, url: q.source.url, license: q.source.license, upstream: q.source.upstream });
}
// 只保留有 active 题的卷
const activePaperIds = new Set(active.map((q) => q.paperId));
const activeSources = sources.filter((s) => activePaperIds.has(s.id));

// 解析里可能内嵌 TikZ 图源（\solutionfigure{\texfigure{...}{...}}）。
// 这些图既没随题库发送，也对读解析没帮助，去掉命令并留一句提示，避免提示词里出现大段 \texfigure 源码。
function removeBalancedCommand(src, command) {
  const s = String(src);
  const search = '\\' + command;
  let out = '', i = 0;
  while (true) {
    const idx = s.indexOf(search, i);
    if (idx < 0) { out += s.slice(i); break; }
    let p = idx + search.length;
    while (p < s.length && /\s/.test(s[p])) p++;
    if (s[p] !== '{') { out += s.slice(i, p); i = p; continue; }
    let depth = 0;
    for (; p < s.length; p++) {
      if (s[p] === '\\') { p++; continue; }
      if (s[p] === '{') depth++;
      else if (s[p] === '}') { depth--; if (depth === 0) { p++; break; } }
    }
    out += s.slice(i, idx);
    i = p;
  }
  return out;
}
function cleanSolution(s) {
  let t = String(s);
  t = removeBalancedCommand(t, 'solutionfigure');
  t = removeBalancedCommand(t, 'texfigure');
  t = t.replace(/\\FigureLayoutDeclare\{[^{}]*\}(?:\{[^{}]*\}){2,3}/g, '');
  t = t.replace(/\\includegraphics\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g, '');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

let strippedSolutionFigures = 0;
const compact = active.map((q) => {
  const cleanedSolution = cleanSolution(q.solution);
  if (cleanedSolution !== q.solution) strippedSolutionFigures++;
  const o = {
    id: q.id, year: q.year, paper: q.paper, paperId: q.paperId, number: q.number,
    type: q.type, tier: q.tier, subject: q.subject, knowledge: q.knowledge,
    stem: q.stem, answer: q.answer, solution: cleanedSolution
  };
  if (q.options && q.options.length) o.options = q.options;
  if (q.optional) o.optional = true;
  if (q.needsFigure) o.needsFigure = true;
  o.sourcePath = q.source.path;
  return o;
});

function countBy(arr, keyFn) { const o = {}; for (const x of arr) { const k = keyFn(x); o[k] = (o[k] || 0) + 1; } return o; }

const bank = {
  version: 2,
  updatedAt: '2026-12-21',
  status: 'ready',
  name: '错题变式 · 高考数学真题参考库（第一版）',
  count: compact.length,
  stats: {
    totalActive: compact.length,
    totalImported: raw.questions.length,
    excluded: excluded.length,
    noFigure: compact.filter((q) => !q.needsFigure).length,
    needsFigure: compact.filter((q) => q.needsFigure).length,
    solutionFiguresStripped: strippedSolutionFigures,
    byType: countBy(compact, (q) => q.type),
    byYear: countBy(compact, (q) => String(q.year)),
    byTier: countBy(compact, (q) => q.tier),
    bySubject: countBy(compact, (q) => q.subject)
  },
  source: {
    repo: 'DxAThing/Gaokao-Math-Problems-Compilation',
    repoUrl: 'https://github.com/DxAThing/Gaokao-Math-Problems-Compilation',
    upstream: 'deekur/gaokaomath（CC BY 4.0）',
    license: 'CC BY-SA 4.0',
    commit: '27ebe86b2b65b9106f37772af2878e6e0d7ff0ed',
    retrievedAt: '2026-12-21',
    modificationNote: '从 LaTeX 源码解析、去选项/图示命令、结构化字段并筛选；原题、答案、解析文字未改写。',
    note: '公开开源汇编，不等于教育部官方发布；已做结构完整性与来源一致性检查，但逐题人工/老教师复核、分值与难度标注仍待继续。部分原题依赖图形（needsFigure=true），为保留真题原貌一并入库，但 App 的检索优先跳过它们。'
  },
  fieldsNote: {
    stem: '原题文本，含 LaTeX 数学式（供模型参考，不直接作为 App 界面展示）',
    answer: '选择题为选项字母；填空题/选择题为原答案文本；解答题为“见解析”（解答内容在 solution）',
    solution: '原库解析文本（LaTeX）',
    subject: '按题干启发式归类，不是人工标注',
    knowledge: '关键词启发式，不是人工标注',
    score: '暂未录入（待核对原卷评分标准）',
    difficulty: '暂未录入（待人工标注）'
  },
  sources: activeSources,
  excludedSummary: { count: excluded.length, reasons },
  questions: compact
};

fs.writeFileSync(OUT_JSON, JSON.stringify(bank), 'utf8');
let bankJs = '/* 错题变式 · 本地高考数学真题参考库（v0.2 第一版）\n' +
  '   数据来源：DxAThing/Gaokao-Math-Problems-Compilation (CC BY-SA 4.0)，上游 deekur/gaokaomath (CC BY 4.0)。\n' +
  '   已对来源、题干结构、答案格式、解答完整性做过程序核验；逐题人工复核/分值与难度标注仍待继续。\n' +
  '   questions 在 App 本地内存中用于检索，最多取 5 道进入提示词，不会整库发给模型。 */\n' +
  'window.CUOTI_BANK = ' + JSON.stringify(bank).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';\n';
fs.writeFileSync(OUT_JS, bankJs, 'utf8');
fs.writeFileSync(OUT_EXCLUDED, JSON.stringify({ count: excluded.length, reasons, items: excluded }, null, 1), 'utf8');

console.log('ACTIVE', compact.length, 'EXCLUDED', excluded.length, JSON.stringify(reasons));
console.log('STATS', JSON.stringify(bank.stats));
console.log('SIZE bank.js', (fs.statSync(OUT_JS).size / 1024).toFixed(0) + ' KB');
console.log('sources active', activeSources.length);
