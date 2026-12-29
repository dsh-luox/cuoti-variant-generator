// 正式题库审计 + 真实检索/接入测试。运行： node app/tests/bank.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const root = path.resolve(here, '..');
const Core = require(path.join(root, 'www', 'core.js'));
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'www', 'bank.js'), 'utf8'), ctx);
const bank = ctx.window.CUOTI_BANK;
const Q = bank.questions;
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } }
const byPaperCount = {};
for (const q of Q) byPaperCount[q.paperId] = (byPaperCount[q.paperId] || 0) + 1;

test('正式题库在 500–800 题目标区间，且与统计一致', () => {
  assert.ok(Q.length >= 500 && Q.length <= 800, '当前 ' + Q.length);
  assert.equal(bank.count, Q.length);
  assert.equal(bank.stats.totalActive, Q.length);
  assert.equal(bank.stats.excluded, 849 - Q.length);
});
test('题库有 35 个来源卷（含核心 11 套及补充卷），不再标“未建库”', () => {
  assert.equal(bank.sources.length, 35);
  assert.equal(bank.status, 'ready');
  assert.ok(bank.questions.length > 0);
  const core = bank.sources.filter((s) => s.tier === 'core');
  assert.equal(core.length, 11);
  assert.ok(core.some((s) => s.year === 2024 && s.paper.includes('新高考')));
  assert.ok(core.some((s) => s.year === 2025 && s.paper === '全国一卷'));
  assert.ok(core.some((s) => s.year === 2026 && s.paper === '全国一卷'));
  assert.ok(Q.filter((q) => q.tier === 'core').length === bank.stats.byTier.core);
});
test('2024–2026 年江西新高考全国一卷三套都完整入库（共57题）', () => {
  for (const [pid, n] of [['2024-nh1', 19], ['2025-n1', 19], ['2026-n1', 19]]) {
    assert.equal(byPaperCount[pid], n, pid);
  }
});
test('题目 id 唯一、必需字段完整、全部有解答和答案', () => {
  const seen = new Set();
  for (const q of Q) {
    assert.ok(!seen.has(q.id), '重复 ' + q.id); seen.add(q.id);
    for (const k of ['year', 'paper', 'paperId', 'number', 'type', 'subject', 'stem', 'answer', 'solution']) assert.ok(q[k] !== undefined && q[k] !== null && String(q[k]).length > 0, q.id + ' 缺 ' + k);
    assert.ok(q.stem.length >= 8, q.id + ' stem too short');
    assert.ok(q.solution.length >= 10, q.id + ' solution too short');
    assert.equal(typeof q.number, 'number'); assert.ok(q.number >= 1 && q.number <= 24);
  }
});
test('选择题选项恰好 4 项，答案字母合法；填空/解答不带选项', () => {
  for (const q of Q) {
    const choice = q.type === '单选题' || q.type === '多选题';
    if (choice) {
      assert.equal(q.options.length, 4, q.id + ' options');
      assert.match(q.answer, /^[ABCD]+$/, q.id + ' answer=' + q.answer);
      if (q.type === '单选题') assert.equal(q.answer.length, 1, q.id);
      else assert.ok(q.answer.length >= 2, q.id);
    } else {
      assert.ok(!q.options || q.options.length === 0, q.id + ' non-choice has options');
      if (q.type === '填空题') assert.notEqual(q.answer, '见解析', q.id);
    }
  }
});
test('每条都有可追溯出处（sourcePath 在来源清单中）', () => {
  const byPath = new Map(bank.sources.map((s) => [s.path, s]));
  for (const q of Q) assert.ok(byPath.has(q.sourcePath), q.id + ' sourcePath');
  assert.equal(new Set(Q.map((q) => q.sourcePath)).size, 35);
  const core = bank.sources.find((s) => s.id === '2025-n1');
  assert.ok(core.url.includes('27ebe86b2b65b9106f37772af2878e6e0d7ff0ed'));
  assert.ok(core.license.includes('CC BY-SA 4.0'));
  assert.ok(core.upstream.includes('deekur/gaokaomath'));
});
test('已排除已知有错源卷、缺解析的 112 题与重复题的 23 条', () => {
  assert.ok(!Q.some((q) => ['2021-jaw', '2021-jal', '2023-nbl'].includes(q.paperId)));
  assert.ok(!Q.some((q) => q.id === 'gk-2022-nbl-11'));
  const excluded = JSON.parse(fs.readFileSync(path.join(root, 'bank', 'excluded.json'), 'utf8'));
  assert.equal(excluded.count, 849 - Q.length);
  assert.ok(excluded.count === 213);
  assert.ok(excluded.reasons['no-source-solution'] >= 100);
  assert.ok(excluded.reasons['bad-source-paper'] === 69);
  assert.equal(excluded.reasons['duplicate-stem'], 23);
  assert.ok(Object.keys(excluded.reasons).includes('choice-options-not-4'));
});
test('正式库不存在重复题干（同一题在文/理卷重复时只保留一条）', () => {
  const keys = new Set(Q.map((q) => q.stem.replace(/\s+/g, '')));
  assert.equal(keys.size, Q.length);
});
test('所有元数据 JSON 可序列化、无 NaN/undefined、无脚本闭合注入', () => {
  const js = fs.readFileSync(path.join(root, 'www', 'bank.js'), 'utf8');
  assert.ok(!js.includes('</script>'));
  const parsed = JSON.parse(JSON.stringify(bank));
  assert.equal(parsed.questions.length, Q.length);
  assert.ok(bank.stats.noFigure > 500, '无图可用 ' + bank.stats.noFigure);
  assert.equal(bank.stats.noFigure + bank.stats.needsFigure, Q.length);
});
test('带图题标记保留但检索不会把它们送进提示词', () => {
  const q = '在正方体 ABCD-A1B1C1D1 中，E，F 分别为 AB，BC 的中点，求异面直线所成角。';
  const refs = Core.retrieveReferences(q, bank, 5);
  assert.ok(refs.length > 0 && refs.length <= 5);
  assert.ok(refs.every((r) => !r.needsFigure));
});
for (const [subj, query] of [
  ['解三角形', '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c。已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。'],
  ['数列', '已知等差数列 {a_n} 中，a1=1，a3=5，求前 n 项和 S_n。'],
  ['解析几何', '已知椭圆 C: x^2/4 + y^2/3 =1，求离心率。'],
  ['概率与统计', '一个盒子中有3个红球和2个白球，任取2个球，求至少一个红球的概率。']
]) {
  test('真实题库检索：' + subj + ' 返回 5 道以内的同科参考，不用带图题', () => {
    assert.equal(Core.inferSubject(query).subject, subj);
    const refs = Core.retrieveReferences(query, bank, 5);
    assert.ok(refs.length >= 1 && refs.length <= 5, 'refs=' + refs.length);
    assert.ok(refs.every((r) => !r.needsFigure));
    assert.ok(refs.some((r) => r.subject === subj));
    const prompt = Core.makeGenerationRequest(query, refs).messages[1].content;
    assert.equal((prompt.match(/【参考\d+】/g) || []).length, refs.length);
    assert.ok(prompt.length < 30000, '提示词长度 ' + prompt.length);
    assert.ok(prompt.includes('LaTeX'));
    assert.ok(!prompt.includes('暂无本地真题参考'));
  });
}
test('提示词不把“难度未填”当缺点直接展示，也不泄露整库', () => {
  const refs = Core.retrieveReferences('已知数列 a_n 满足 a_1=1，a_{n+1}=2a_n，求通项。', bank, 5);
  const f = Core.formatReferences(refs);
  assert.ok(!f.includes('难度：未填'));
  assert.ok(f.length < 15000);
  assert.ok(!f.includes('【参考6】'));
});
test('题库有真实答案例子：2025 全国一卷第1题（复数）', () => {
  const q = Q.find((x) => x.id === 'gk-2025-n1-01');
  assert.ok(q); assert.equal(q.type, '单选题'); assert.equal(q.answer, 'C');
  assert.ok(q.options.length === 4); assert.ok(q.stem.includes('1+5'));
  assert.ok(q.solution.includes('虚部'));
  assert.ok(q.sourcePath.includes('2025/national_paper_1.tex'));
});
test('题库难度/分值明确留空待校，不冒充已人工审核', () => {
  assert.ok(bank.source.note.includes('逐题人工'));
  assert.equal(bank.fieldsNote.difficulty.includes('待'), true);
  assert.equal(bank.fieldsNote.score.includes('待'), true);
});
test('v0.3 检索复盘修复：空题干不返回随机题；limit 受控在 1–10', () => {
  assert.deepEqual(Core.retrieveReferences('   ', bank, 5), []);
  assert.ok(Core.retrieveReferences('已知椭圆 C 的离心率', bank, 999).length <= 10);
});
test('v0.3 检索复盘修复：单选题参考带齐 A–D 选项，不再只给一个字母答案', () => {
  const choice = Q.find((q) => q.type === '单选题');
  const f = Core.formatReferences([choice]);
  assert.ok(f.includes('选项：A．'));
  assert.ok(f.includes('；D．'));
});
test('v0.3 检索复盘修复：所有解析已剥离 \\solutionfigure/\\texfigure 图源代码', () => {
  assert.equal(bank.stats.solutionFiguresStripped, 41);
  assert.ok(!Q.some((q) => /\\solutionfigure|\\texfigure|\\includegraphics/.test(q.solution)));
});
test('v0.3 检索复盘修复：主题归一化后，550 道无图题用自身题干都能检索回前 5（不丢自己）', () => {
  const usable = Q.filter((q) => !q.needsFigure);
  assert.equal(usable.length, 550);
  let miss = 0;
  for (const q of usable) {
    const refs = Core.retrieveReferences(q.stem, bank, 5);
    if (!refs.some((r) => r.id === q.id)) miss++;
  }
  assert.equal(miss, 0);
});

console.log(`\nRESULT: passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
