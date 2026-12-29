// 数学严谨性提示 / 校验 / 检索 的自动测试。运行： node app/tests/core.test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const Core = require(path.join(here, '..', 'www', 'core.js'));
const valid = JSON.parse(fs.readFileSync(path.join(here, 'sample-valid.json'), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } }

/* ── 提示词和请求 ── */
test('模型名使用当前官方 deepseek-flash', () => {
  assert.equal(Core.MODEL, 'deepseek-flash');
  assert.equal(Core.makeGenerationRequest('q', []).model, 'deepseek-flash');
  assert.equal(Core.makeOcrRequest('data:image/jpeg;base64,AAA').model, 'deepseek-flash');
});
test('图像理解请求：OpenAI 兼容 image_url + JSON 输出 + 关思考提速', () => {
  const r = Core.makeOcrRequest('data:image/jpeg;base64,AAA');
  assert.equal(r.response_format.type, 'json_object');
  assert.deepEqual(r.thinking, { type: 'disabled' });
  const img = r.messages[1].content.find((c) => c.type === 'image_url');
  assert.equal(img.image_url.url, 'data:image/jpeg;base64,AAA');
  assert.ok(r.messages[0].content.includes('只输出一个 JSON 对象'));
});
test('出题请求：开启深度思考 + JSON 模式 + 带数学严谨要求', () => {
  const r = Core.makeGenerationRequest('在 △ABC 中，a=2√3，b=2，A=60°，求角 B 和边 c。', []);
  assert.equal(r.response_format.type, 'json_object');
  assert.deepEqual(r.thinking, { type: 'enabled' });
  assert.equal(r.reasoning_effort, 'high');
  assert.ok(r.max_tokens >= 16000);
  const all = r.messages.map((m) => m.content).join('\n');
  for (const key of ['老教师', '零错误', '歧义', '超纲', '无限小数', '≈', '三位及以上小数', '最简根式', '另一', '基础加固', '同类巩固', '综合提高', '只返回一个 JSON 对象', '数据要方便学生手算', '考法必须常见', '原题解析', 'original', '最多两问', '硬加第(3)问']) {
    assert.ok(all.includes(key), '缺少关键要求：' + key);
  }
});
test('v0.3 原题解析也是必答项：专用请求关闭不到，提示词要求逐问作答', () => {
  const r = Core.makeOriginalSolutionRequest('在 △ABC 中，a=2√3，b=2，A=60°，求角 B 和边 c。');
  assert.equal(r.model, 'deepseek-flash');
  assert.deepEqual(r.thinking, { type: 'enabled' });
  assert.equal(r.response_format.type, 'json_object');
  assert.ok(r.messages[0].content.includes('只解原题'));
  assert.ok(r.messages[0].content.includes('answer'));
  assert.ok(r.messages[0].content.includes('steps'));
  const user = Core.makeGenerationRequest('原题', []).messages[1].content;
  assert.ok(user.includes('original'));
  assert.ok(user.includes('原题也要有答案与分步解析'));
});
test('如果没传到参考题，不会对模型谎称有真题参考', () => {
  const r = Core.makeGenerationRequest('q', []);
  const user = r.messages[1].content;
  assert.ok(user.includes('暂无本地真题参考'));
  assert.ok(user.includes('不要编造或声称参考了具体某年某题'));
});
test('有参考题时只传检索到的几道（不是整库）', () => {
  const refs = [{ id: 'b1', year: 2024, paper: '全国一卷', number: 15, type: '解答题', knowledge: ['解三角形'], difficulty: '中等', stem: '题一', answer: '答一', analysis: '析一' }];
  const user = Core.makeGenerationRequest('q', refs).messages[1].content;
  assert.ok(user.includes('2024年 · 全国一卷 · 第15题'));
  assert.ok(user.includes('题一'));
});

/* ── 主题识别 & 检索 ── */
test('主题识别：三角形/数列/圆与方程', () => {
  assert.equal(Core.inferSubject('在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 A = 60°').subject, '解三角形');
  assert.equal(Core.inferSubject('已知等差数列 {aₙ} 中，a₁=1，a₃=5').subject, '数列');
  assert.equal(Core.inferSubject('已知圆 C 的方程为 x² + y² − 4x + 2y − 4 = 0').subject, '解析几何');
});
test('检索：空题库返回空数组（v0.1 不假装有真题）', () => {
  assert.deepEqual(Core.retrieveReferences('任意题', { questions: [] }, 5), []);
});
test('检索：从测试题库里按考点+相似度最多返回 limit 道', () => {
  const fixture = { questions: [
    { id: 'a', subject: '解三角形', stem: '在△ABC中，已知两边一角，用正弦定理求角。', knowledge: ['正弦定理','解三角形'], answer: '略', analysis: '' },
    { id: 'b', subject: '数列', stem: '已知等差数列求通项。', knowledge: ['等差数列'], answer: '略', analysis: '' },
    { id: 'c', subject: '解三角形', stem: '在△ABC中，已知两边及夹角，用余弦定理求第三边 c。', knowledge: ['余弦定理','解三角形'], answer: '略', analysis: '' },
    { id: 'd', subject: '解三角形', stem: '三角形的面积公式与外接圆半径。', knowledge: ['解三角形','面积'], answer: '略', analysis: '' },
    { id: 'e', subject: '解三角形', stem: '完全无关的另一道题 xyzw。', knowledge: ['解三角形'], answer: '略', analysis: '' }
  ]};
  const r = Core.retrieveReferences('在 △ABC 中，a = √7，b = 2，A = 60°，求边 c', fixture, 2);
  assert.equal(r.length, 2);
  assert.ok(r.some((x) => x.id === 'c'));
  assert.ok(!r.some((x) => x.id === 'b'));
});

/* ── 严格校验 ── */
test('合法样例 JSON 通过校验并标准化为三档', () => {
  const res = Core.validateGeneration(valid, '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。');
  assert.equal(res.ok, true, res.errors.join('；'));
  assert.equal(res.value.variants.length, 3);
  assert.deepEqual(res.value.variants.map((v) => v.tone), ['sage', 'violet', 'peach']);
  assert.equal(res.value.original.answer, 'B = 30°，c = 4');
  assert.ok(res.value.original.steps.length === 3);
});
test('v0.3 拒绝：没有 original 原题解析', () => {
  const a = clone(valid); delete a.original;
  const res = Core.validateGeneration(a, '原题');
  assert.equal(res.ok, false);
  assert.ok(res.errors.join('；').includes('原题'));
});
test('v0.3 拒绝：原题答案含 ≈ 或原题解析少于2步', () => {
  let a = clone(valid); a.original.answer = 'B ≈ 30°，c = 4';
  assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.original.steps = ['只有一步'];
  assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.original.answer = '见解析';
  assert.equal(Core.validateGeneration(a, '原题').ok, false);
});
test('原题解析单独校验：合法通过，近似/缺步骤/见解析被拒', () => {
  assert.equal(Core.validateOriginalSolution(valid.original).ok, true);
  assert.equal(Core.validateOriginalSolution({ ...valid.original, answer: 'B ≈ 30°' }).ok, false);
  assert.equal(Core.validateOriginalSolution({ ...valid.original, steps: ['一步'] }).ok, false);
  assert.equal(Core.validateOriginalSolution({ ...valid.original, answer: '见解析' }).ok, false);
});
test('v0.3 数据体检：拒绝根号内 >10、带括号/嵌套根式、大整数、分母>12的分数', () => {
  for (const bad of ['B = 2√143', 'B = √(1+2√3)', 'B = 100000', 'B = 17/14']) {
    const a = clone(valid); a.variants[0].answer = bad;
    const res = Core.validateGeneration(a, '原题');
    assert.equal(res.ok, false, '应拒绝数据：' + bad);
  }
});
test('v0.3 考法形式：解答题超过两小问（硬加第3问）被拒', () => {
  const a = clone(valid);
  a.variants[1].question = '已知数列 {a_n} 满足 a_1=1，a_{n+1}=2a_n。\n(1) 求通项公式；\n(2) 求前 n 项和；\n(3) 求某个额外量的范围。';
  const res = Core.validateGeneration(a, '原题');
  assert.equal(res.ok, false);
  assert.ok(res.errors.join('；').includes('小问超过 2'));
});
test('允许 JSON 包在 markdown 代码围栏或前后解释里', () => {
  const s = '好的，下面是结果：\n```json\n' + JSON.stringify(valid) + '\n```\n请查收';
  const res = Core.validateGeneration(s, '原题');
  assert.equal(res.ok, true, res.errors.join('；'));
});
test('拒绝：不是 JSON / 空内容', () => {
  assert.equal(Core.validateGeneration('不是 JSON', '原题').ok, false);
  assert.equal(Core.validateGeneration('', '原题').ok, false);
});
test('拒绝：少于3道或 level 顺序不对', () => {
  const a = clone(valid); a.variants.pop(); assert.equal(Core.validateGeneration(a, '原题').ok, false);
  const b = clone(valid); b.variants[0].level = '同类巩固'; assert.equal(Core.validateGeneration(b, '原题').ok, false);
});
test('拒绝：答案含 ≈ / 约等于 / 三位以上小数 / 省略号 / 无解', () => {
  for (const bad of ['约 5.333', 'x ≈ 1.414', '5.3333', '4.237', '答案不存在', '答案是 1.2...']) {
    const a = clone(valid); a.variants[0].answer = bad;
    const res = Core.validateGeneration(a, '原题');
    assert.equal(res.ok, false, '应当拒绝：' + bad);
  }
});
test('拒绝：steps 里出现近似符号 ≈', () => {
  const a = clone(valid); a.variants[1].steps[2] = '于是 c ≈ 3.0。';
  assert.equal(Core.validateGeneration(a, '原题').ok, false);
});
test('拒绝：stars 与档位不匹配 / 缺 steps / 缺 trap / 缺 reference', () => {
  let a = clone(valid); a.variants[1].stars = 3; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].steps = ['只有一步']; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].trap = ''; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].reference = ''; assert.equal(Core.validateGeneration(a, '原题').ok, false);
});
test('拒绝：选择题 options 不是4项，或非选择题却带 options', () => {
  let a = clone(valid); a.variants[0].type = '单选题'; a.variants[0].options = ['A. 1','B. 2']; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].options = ['1','2','3','4']; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].type = '单选题'; a.variants[0].options = ['1','2','3','4']; a.variants[0].answer = 'B'; assert.equal(Core.validateGeneration(a, '原题').ok, true);
});
test('拒绝：照抄原题（只差一个字母/数字）', () => {
  const orig = '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。';
  const a = clone(valid);
  a.variants[0].question = '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 a。';
  assert.equal(Core.validateGeneration(a, orig).ok, false);
});
test('拒绝：两道变式只是同一个模板只改数字', () => {
  const a = clone(valid);
  a.variants[1].question = a.variants[0].question.replace('a = 4', 'a = 8').replace('b = 2√2', 'b = 4√2');
  assert.equal(Core.validateGeneration(a, '原题').ok, false);
});
test('minutes 必须随难度不下降，且为1–30的整数', () => {
  let a = clone(valid); a.variants[2].minutes = 1; assert.equal(Core.validateGeneration(a, '原题').ok, false);
  a = clone(valid); a.variants[0].minutes = 1.5; assert.equal(Core.validateGeneration(a, '原题').ok, false);
});

console.log(`\nRESULT: passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
