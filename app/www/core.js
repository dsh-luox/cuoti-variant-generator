/* 错题变式 · 手机版 v0.3 — 公共核心（UI 无关）：提示词、检索、严格校验
   在浏览器里挂到 window.CuotiCore；在 Node 测试里可 require()。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CuotiCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const MODEL = 'deepseek-flash';
  const LEVELS = ['基础加固', '同类巩固', '综合提高'];
  const TONES = ['sage', 'violet', 'peach'];
  const TYPES = ['单选题', '多选题', '填空题', '解答题'];
  const CHOICE_TYPES = ['单选题', '多选题'];

  const TOPICS = [
    { subject: '解三角形', keywords: ['解三角形', '正弦定理', '余弦定理', '△ABC', '△abc', '三角形ABC', '对边', '外接圆', '内切圆'] },
    { subject: '三角函数', keywords: ['三角函数', '诱导公式', '图像变换', '最小正周期', 'sin', 'cos', 'tan'] },
    { subject: '数列', keywords: ['数列', '等差', '等比', '通项公式', '前n项和', '前 n 项和', '裂项', '递推'] },
    { subject: '立体几何', keywords: ['立体几何', '三棱锥', '四棱锥', '三棱柱', '圆柱', '圆锥', '棱长', '线面角', '二面角', '异面直线', '长方体', '正方体', '棱锥', '棱柱', '棱台', '表面积', '体积', '三视图', '直观图', '线面', '面面', '侧面', '底面'] },
    { subject: '概率与统计', keywords: ['概率', '分布列', '期望', '方差', '样本', '频率', '平均数', '中位数', '回归', '独立性检验', '二项分布', '超几何分布', '茎叶图', '直方图', '饼图', '抽样', '调查', '统计', '观测值', '列联表', '相关系数'] },
    { subject: '解析几何', keywords: ['椭圆', '双曲线', '抛物线', '直线与圆', '圆的方程', '圆', '圆心', '半径', '斜率', '焦点', '准线', '离心率', 'xOy', '极坐标', '参数方程'] },
    { subject: '函数与导数', keywords: ['函数', '导数', '单调区间', '极值', '切线', '零点', '定义域', '值域', 'f(x)', '\\log', '\\ln'] },
    { subject: '平面向量', keywords: ['向量', '数量积', '共线', '单位向量', '\\vec', '\\overrightarrow'] },
    { subject: '复数', keywords: ['复数', '虚数', '共轭', '虚部', '实部', '\\i'] },
    { subject: '计数原理', keywords: ['排列', '组合数', '二项式', '展开式', '计数原理', '分类加法', '分步乘法'] },
    { subject: '集合与逻辑', keywords: ['集合', '交集', '并集', '补集', '充分条件', '必要条件', '充要条件', '充分不必要'] },
    { subject: '不等式', keywords: ['基本不等式', '一元二次不等式', '最大值', '最小值', '取值范围'] }
  ];

  const APPROX_RE = /≈|约等于|约为|大约|无限小数|循环小数/;
  const NON_ANSWER_RE = /无解|不存在|无法确定|条件不足|略$/;

  function asString(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }
  function clampText(s) { return asString(s).replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim(); }
  function normForCompare(s) { return asString(s).replace(/\s+/g, '').replace(/[，。；：、,.!?！？;:'"“”‘’（）()【】\[\]]/g, ''); }

  function bigramsOf(s) {
    const t = normForCompare(s);
    const set = new Set();
    for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
    return set;
  }
  function similarity(a, b) {
    const A = bigramsOf(a), B = bigramsOf(b);
    if (!A.size || !B.size) return normForCompare(a) && normForCompare(a) === normForCompare(b) ? 1 : 0;
    let common = 0;
    A.forEach((x) => { if (B.has(x)) common++; });
    return (2 * common) / (A.size + B.size);
  }

  function normalizeForInfer(text) {
    return asString(text)
      .replace(/\\triangle/g, '△')
      .replace(/\\sin/g, 'sin')
      .replace(/\\cos/g, 'cos')
      .replace(/\\tan/g, 'tan')
      .replace(/\\log/g, 'log')
      .replace(/\\ln/g, 'ln')
      .replace(/\\pi/g, 'π')
      .replace(/\\i(?![a-zA-Z])/g, ' i ')
      .replace(/\\vec|\\overrightarrow/g, '向量')
      .replace(/\\left|\\right/g, '')
      .replace(/\\[a-zA-Z]+/g, ' ');
  }

  function inferSubject(text) {
    const t = normalizeForInfer(text);
    let best = { subject: '数学错题', tags: [], score: 0 };
    for (const topic of TOPICS) {
      let score = 0;
      const hit = [];
      for (const k of topic.keywords) {
        if (t.includes(k)) { score += 1; hit.push(k); }
      }
      if (t.includes(topic.subject)) score += 2;
      if (score > best.score) best = { subject: topic.subject, tags: hit.slice(0, 3), score };
    }
    if (!best.tags.length || best.score === 0) return { subject: '数学错题', tags: ['高考数学'] };
    // 把命中的英文关键词换回更适合展示的考点名
    const pretty = best.tags.map((k) => k === 'sin' || k === 'cos' || k === 'tan' ? '三角函数' : k);
    return { subject: best.subject, tags: Array.from(new Set(pretty)).slice(0, 3) };
  }

  /* ─────────── JSON 解析：容忍模型把 JSON 包在 ``` 或前后解释里 ─────────── */
  function parseModelJson(text) {
    if (text && typeof text === 'object') return text;
    let s = asString(text).trim();
    if (!s) throw new Error('模型返回了空内容');
    // 去掉 ```json ... ``` 围栏
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    try { return JSON.parse(s); } catch (_) { /* 继续尝试截取最外层花括号 */ }
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(s.slice(start, end + 1));
    }
    throw new Error('模型的返回不是有效 JSON');
  }

  /* ─────────── 本地真题参考检索（题库结构见 bank.js；题库为空时返回 []） ─────────── */
  function retrieveReferences(question, bank, limit) {
    limit = Math.max(1, Math.min(10, Number(limit) || 5));
    const rawList = bank && Array.isArray(bank.questions) ? bank.questions : (Array.isArray(bank) ? bank : []);
    // 题库里带图的真题只保留在库里，不送进提示词：提示词里没有图，硬参考会误导模型。
    const list = rawList.filter((x) => x && !x.needsFigure);
    if (!list.length) return [];
    const qs = asString(question).trim();
    if (!qs) return [];
    const inferred = inferSubject(qs).subject;
    // 参考题是 LaTeX 源码、学生输入是纯文本：做字符相似度前先去掉 LaTeX 命令外壳
    const plain = (s) => asString(s)
      .replace(/\\left|\\right/g, ' ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[\\{}$()（）\[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const qSet = bigramsOf(plain(qs));
    const scored = [];
    for (const item of list) {
      const text = [item.subject || '', item.stem || '', (item.knowledge || []).join(' '), (item.tags || []).join(' '), item.paper || ''].join(' ');
      let score = 0;
      if (item.subject && item.subject === inferred) score += 3;
      if (item.tier === 'core') score += 0.35;
      const topic = TOPICS.find((x) => x.subject === inferred);
      if (topic) {
        for (const k of topic.keywords) {
          const inQ = qs.includes(k) || qs.toLowerCase().includes(k.toLowerCase());
          if (inQ && text.includes(k)) score += 2;
        }
      }
      const itemSet = bigramsOf(plain(item.stem || ''));
      let common = 0;
      qSet.forEach((x) => { if (itemSet.has(x)) common++; });
      if (qSet.size && itemSet.size) score += 4 * (2 * common) / (qSet.size + itemSet.size);
      if (score >= 2.2) scored.push({ score, item });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((x) => x.item);
  }

  function formatReferences(refs) {
    if (!refs || !refs.length) return '（本次暂无本地真题参考。请直接按全国一卷的命题风格与难度命题，不要编造或声称参考了具体某年某题。）';
    const lines = [];
    refs.forEach((r, i) => {
      const where = [r.year ? r.year + '年' : '', r.paper || '', r.number ? '第' + r.number + '题' : ''].filter(Boolean).join(' · ');
      const diff = r.difficulty ? '；难度：' + r.difficulty : '';
      let sol = r.analysis || r.solution || '暂无';
      if (sol.length > 1400) sol = sol.slice(0, 1400) + '……（解析较长，后略）';
      const opts = Array.isArray(r.options) && r.options.length
        ? '选项：' + r.options.map((o, k) => 'ABCD'[k] + '．' + o).join('；') + '\n'
        : '';
      lines.push('【参考' + (i + 1) + '】' + (where || r.id || '') + '\n' +
        '题型：' + (r.type || '未填') + '；考点：' + ((r.knowledge || r.tags || []).join('、') || '未填') + diff + '\n' +
        opts +
        '题干：' + (r.stem || '') + '\n' +
        '答案：' + (r.answer || '暂无') + '\n' +
        '解析要点：' + sol);
    });
    return lines.join('\n\n');
  }

  /* ─────────── 提示词 ─────────── */
  const OCR_SYSTEM = [
    '你是一位严谨的高中数学题目文字识别助手，只负责“把图片里的题目抄准确”，不解答、不改正、不补写条件。',
    '请识别图片中最主要的一道数学题（若有多道，选最上面/最完整的一道），逐字抄录题干文字与设问，包括其中的选项。',
    '数学符号尽量用常见 Unicode：√、²、³、°、△、∈、≤、≥、±、π、∠、⊥、∥；分数写成 a/b 或用文字表述；不要用 LaTeX，不要用 Markdown 代码块。',
    '不要脑补看不清的内容：看不清的地方用 □ 表示，并在 message 里说明。',
    '请只输出一个 JSON 对象，字段：{"question":"识别出的题目文字，无法识别则空字符串","subject":"最可能的数学板块，如 解三角形/数列/函数与导数","tags":["可能的考点 0~3 个"],"message":"看不清或不是数学题时的简短原因，否则空字符串"}。'
  ].join('\n');

  function makeOcrRequest(dataUrl) {
    return {
      model: MODEL,
      thinking: { type: 'disabled' },
      response_format: { type: 'json_object' },
      max_tokens: 2200,
      messages: [
        { role: 'system', content: OCR_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: '请识别这张图片里的数学题，只输出规定的 JSON。' },
            { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } }
          ]
        }
      ]
    };
  }

  const GENERATION_SYSTEM = [
    '你是一位有30年教龄的中国高中数学特级教师，长期研究高考全国卷命题与阅卷。你的任务分两步：先按【本次原错题】的原文把它完整解出来（original），再以这道错题为起点，命制3道全新的变式题（variants），并给出完全正确的答案解析。你出的题必须经得起老教师逐字审读：零错误、零歧义、零超纲、数据友好、考法常见。',
    '',
    '【零、先解原题 original——原题解析也是必答项，不可省】',
    '1. 原样理解【本次原错题】，按它实际的小问逐问解答；原题若有多个小问，每一问都要给出最终答案，不能只写“见解析”或只答一部分。',
    '2. original.answer 写原题的最终答案（如 (1) A=60°；(2) 最大值为 3√3）；original.steps 写分步解析（2–8 步，每步说清依据与变形）；original.selfCheck 写你如何回验（代回/另法验证）。',
    '3. 只解原题，不要改写原题的条件；原题的解析同样必须遵守下面的精确性、数据友好与零错误要求。',
    '',
    '【一、变式要求】',
    '1. 围绕原错题的核心考点出题，但不能照抄原题或参考题；不能只是把数字、字母换一换。三道变式彼此也不能是“同一个模板只改数字”；至少使用两种不同的变式思路（比如换条件结构、逆向设问、换表述或情境、由特殊到一般、与相邻知识小综合等）。',
    '2. 难度梯度固定，必须按这个顺序：',
    '   - 第1题「基础加固」：同考点、台阶略低，帮学生把最基本的方法走通（stars = 1）。',
    '   - 第2题「同类巩固」：同考点、难度接近原题（stars = 2）。',
    '   - 第3题「综合提高」：同考点稍难，可以小综合，最多涉及两个知识点（stars = 3）。',
    '3. 每道题都要“新”：不是常见真题的原样重现，也不要使用“如图”“下表”等依赖图形、图表、测量或查表的题——所有条件必须写在文字里，靠文字就能作答。',
    '4. 【考法必须常见、有参考价值】每一道变式、每一个小问都必须是近十年全国卷/新高考卷里常见、有代表性的设问方式。不要为了显得难而自创冷门小问、生硬延伸或“多绕一步”的追问。解答题一般不超过两小问（最多两问）：如果常见考法通常只有一问或两问，就按常见的一问/两问来，严禁为了凑综合提高硬加第(3)问；像在解析几何题最后硬加“求直线在 y 轴上截距 t 的取值范围”这种不常见的追问就不要出。命题前先问自己：这道题在真实高考卷里会出现吗？考法多不多？做完有没有参考价值？没有把握就换。',
    '5. 【数据要方便学生手算】先设计数据，再命题；难度来自思路与转化，不来自坏算数：',
    '   - 整数系数优先取 −20～20 内的常用数；分母尽量不超过 12；角度用 30°/45°/60°/90°/120°/135°/150° 等特殊角；',
    '   - 根式只用常见的简单最简根式（如 √2、√3、√5、√6、√7、√10 等），根号内不要出现大于 10 的整数，绝不要嵌套根式或把根号套在括号表达式上；',
    '   - 最终答案必须是学生一眼能认出的简洁结果：整数、最简分数、≤2 位有限小数、简单最简根式、π 的简单倍数或特殊角；不要出现 5 位以上整数、分母大于 12 的分数、√143 这类陌生根式或任何近似值；',
    '   - 如果解到某一步发现数据变丑、根号化不干净或答案不简洁，必须换数据重新设计题目，不能硬着头皮输出近似答案。',
    '',
    '【二、严谨性——按老教师审题的标准，逐条自查】',
    '1. 条件必须充分、相容、无遗漏；设问明确；变量范围、单位、取等条件等都要写清楚。',
    '2. 解答要满足全部条件，无增根、无漏解、不多解、不超纲；只能用中国普通高中数学必修/选择性必修内容和全国卷常见方法，不用大学知识或竞赛技巧。',
    '3. 不出偏题、怪题、歧义题；不自创符号。',
    '4. 你必须在草稿里把每道题完整解一遍，再用另一种方法或代入回验；确保答案唯一、每一问都答到。',
    '5. 每道变式的 selfCheck 要写清你的具体检验（如代回检验/另法验证），不能写空话。',
    '',
    '【三、答案必须干净、精确——极重要】',
    '1. 最终答案优先是整数、最简分数、有限的简洁小数（最多两位）、最简根式、π 的倍数、30° 的整数倍等特殊角。',
    '2. 严禁把无限小数、循环小数或近似值当作答案。最终答案和解析步骤中不得出现“≈”“约等于”“约为”“大约”“无限小数”等字样；answer 中不得出现三位及以上小数，也不得出现“...”或省略号。',
    '3. 如果你在审题时发现某道题会得到不漂亮的非精确结果，必须重新设计这道题，而不是输出近似答案。不要把难题硬做成无法精确表达的问法。',
    '4. 答案必须最简化：例如根号要化简、分数约到最简；不要回答“无解”“不存在”“无法确定”“略”——请改成有明确唯一结果的设问。',
    '',
    '【四、题型与格式】',
    '1. 每道题从「单选题、多选题、填空题、解答题」里选一种。',
    '2. 单选题/多选题：options 必须恰好4项，每项只写内容，不要带“A.”前缀；answer 必须明确给出正确选项字母和内容。填空题/解答题：options 必须是空数组 []。',
    '3. 原题与变式的题干、选项、答案、解析全部用纯文本 + 常见 Unicode 数学符号（√、²、³、°、△、∈、≤、≥、±、π、∠、⊥ 等）；不要用 LaTeX，不要用 Markdown。',
    '4. steps 是给高三学生看的分步解析，3–8 步，每步说清依据与变形；最后结论必须与 answer 完全一致。trap 是这道变式的易错提醒，一句话。',
    '5. reference 写“本题参考了哪类考法”，必须写真实、常见的全国卷考法（例如“全国卷 · 解三角形 · 给两边一角求角”）。若本次提供了参考真题，可以写“参考【年份·卷别·题号】的考法”，但绝不能编造没有给过你的年份或题号，也不得照抄参考题或只改数字。',
    '6. tip 是原错题的易错点拨（1–2句），不要写成广告或空话。',
    '',
    '【五、输出格式】',
    '只返回一个 JSON 对象，不要 ``` 代码块，不要任何多余文字；JSON 必须能被 JSON.parse 直接解析。结构如下：',
    '{"original":{"answer":"原题最终答案（逐问给出）","steps":["第1步…","第2步…"],"selfCheck":"对原题的检验"},',
    ' "subject":"数学板块，如 解三角形/数列/函数与导数","tags":["考点1","考点2"],"tip":"原错题易错点拨",',
    ' "variants":[',
    '  {"level":"基础加固","type":"填空题","stars":1,"minutes":2,"point":"本题考查点","question":"完整题干","options":[],"answer":"最终答案","steps":["第1步…","第2步…"],"reference":"考法参照","trap":"易错提醒","selfCheck":"你做了什么检验（如：代回检验/另法验证）"},',
    '  {"level":"同类巩固","type":"解答题","stars":2,"minutes":4,"point":"…","question":"…","options":[],"answer":"…","steps":["…"],"reference":"…","trap":"…","selfCheck":"…"},',
    '  {"level":"综合提高","type":"解答题","stars":3,"minutes":6,"point":"…","question":"…","options":[],"answer":"…","steps":["…"],"reference":"…","trap":"…","selfCheck":"…"}',
    ' ]}'
  ].join('\n');

  const ORIGINAL_SOLUTION_SYSTEM = [
    '你是一位有30年教龄的中国高中数学特级教师。这次只解一道原错题（只解原题，不出变式题），按题目实际小问逐问作答。',
    '要求：解答必须严谨，零错误、零歧义、不超纲；自己先完整解一遍，再用另一种方法或代回检验。',
    '答案必须精准、最简：优先整数、最简分数、≤2位有限小数、简单最简根式、π的简单倍数或特殊角。不得出现“≈”“约等于”“约为”“大约”“无限小数”等字样；答案不得有三位及以上小数、省略号、“无解/不存在/无法确定/略”。最终答案和解析步骤都要用常见 Unicode 数学符号纯文本，不要用 LaTeX、不要 Markdown。',
    '数据要方便学生手算：根号内不要大于10的整数、不要嵌套根式；不要5位以上大整数、分母大于12的分数。若原题数据本身如此，按原题作答，不要自行改题。',
    '只返回一个 JSON 对象，不要代码块、不要多余文字，字段固定为：{"answer":"原题最终答案，逐问给出","steps":["第1步…","第2步…"],"selfCheck":"你做了什么回验"}。steps 至少2步，每步说清依据与变形。'
  ].join('\n');

  function makeOriginalSolutionRequest(question) {
    return {
      model: MODEL,
      thinking: { type: 'enabled' },
      reasoning_effort: 'high',
      response_format: { type: 'json_object' },
      max_tokens: 10000,
      messages: [
        { role: 'system', content: ORIGINAL_SOLUTION_SYSTEM },
        { role: 'user', content: '【原题】\n' + question + '\n\n请只解这道原题。按题目实际设问逐问给出最终答案与分步解析，只输出规定的 JSON。' }
      ]
    };
  }

  function makeGenerationRequest(question, refs) {
    const user = [
      '【本次原错题】只含题目文字。请先独立解出这道原题（original），再围绕它的核心考点命制变式：',
      question,
      '',
      '【本地参考真题】（只作考法、结构、难度参照；禁止照抄；如果某个“答案/解析”是“暂无”，不要臆测它）',
      formatReferences(refs),
      '（说明：参考题用 LaTeX 源码保存，是给你准确读数学式的；你新出的 3 道变式仍必须按系统要求用常见 Unicode 数学符号纯文本输出，不要输出 LaTeX。）',
      '',
      '请按系统要求：先解原题→再命题→自己完整解答并复核（草稿不输出）→最后只输出规定的 JSON。原题也要有答案与分步解析（original）；答案必须精确、最简，不能出现近似值、无限小数。数据要方便学生手算，考法要常见，不能自创冷门小问。'
    ].join('\n');
    return {
      model: MODEL,
      thinking: { type: 'enabled' },
      reasoning_effort: 'high',
      response_format: { type: 'json_object' },
      max_tokens: 24000,
      messages: [
        { role: 'system', content: GENERATION_SYSTEM },
        { role: 'user', content: user }
      ]
    };
  }

  /* ─────────── 严格校验（模型输出不可盲信） ─────────── */
  function dataSanityErrors(text, where) {
    const errs = [];
    const s = asString(text);
    if (!s) return errs;
    if (/√\s*[（(]/.test(s) || /√[^0-9\s]{0,6}√/.test(s)) errs.push(where + ' 出现了带括号或嵌套的根式，数据不够简洁');
    let m;
    const rr = /√\s*(\d+)/g;
    while ((m = rr.exec(s))) {
      if (Number(m[1]) > 10) errs.push(where + ' 出现了 √' + m[1] + '（根号内数字大于 10，应换数据或化简）');
    }
    const big = s.match(/\d{5,}/g);
    if (big) errs.push(where + ' 出现了 5 位以上大整数 ' + big[0] + '（数据不友好）');
    const fr = /(\d+)\s*[\/／]\s*(\d+)/g;
    while ((m = fr.exec(s))) {
      const num = Number(m[1]), den = Number(m[2]);
      if (den > 12 || num > 99) errs.push(where + ' 出现了不友好的分数 ' + m[1] + '/' + m[2]);
    }
    return errs;
  }

  function countSubquestions(q) {
    const s = asString(q);
    const a = (s.match(/[（(]\s*[1-9１-９]\s*[)）]/g) || []).length;
    const b = (s.match(/[①②③④⑤⑥]/g) || []).length;
    return Math.max(a, b);
  }

  // 只解原题（用于 v0.3 起的主生成，以及旧记录的“补上原题解析”）
  function validateOriginalSolution(input) {
    const errors = [];
    let obj;
    try { obj = typeof input === 'string' ? parseModelJson(input) : input; }
    catch (e) { return { ok: false, errors: ['不是有效的 JSON：' + e.message], value: null }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['原题解析不是一个 JSON 对象'], value: null };
    const answer = clampText(obj.answer);
    const steps = Array.isArray(obj.steps) ? obj.steps.map(clampText).filter(Boolean) : [];
    const selfCheck = clampText(obj.selfCheck);
    if (!answer || answer === '见解析') errors.push('原题缺少明确的最终答案 answer');
    if (steps.length < 2) errors.push('原题解析至少需要 2 步');
    if (APPROX_RE.test(answer)) errors.push('原题答案出现了近似值/无限小数相关字样');
    if (/\d+\.\d{3,}/.test(answer)) errors.push('原题答案含有三位及以上小数');
    if (/\.\.\.|……/.test(answer)) errors.push('原题答案含有省略号');
    if (NON_ANSWER_RE.test(answer)) errors.push('原题答案是无解/不确定等不合格形式');
    steps.forEach((s, i) => {
      if (APPROX_RE.test(s)) errors.push('原题解析第' + (i + 1) + '步出现了近似值/无限小数相关字样');
    });
    dataSanityErrors(answer, '原题答案').forEach((e) => errors.push(e));
    return { ok: errors.length === 0, errors, value: { answer, steps, selfCheck } };
  }

  function validateGeneration(input, originalQuestion) {
    const errors = [];
    let obj;
    try { obj = typeof input === 'string' ? parseModelJson(input) : input; }
    catch (e) { return { ok: false, errors: ['不是有效的 JSON：' + e.message], value: null }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['顶层不是一个 JSON 对象'], value: null };

    if (!Array.isArray(obj.variants) || obj.variants.length !== 3) {
      errors.push('variants 必须是长度 3 的数组');
      return { ok: false, errors, value: null };
    }

    const originalResult = validateOriginalSolution(obj.original);
    originalResult.errors.forEach((e) => errors.push(e));
    const out = {
      original: originalResult.value,
      subject: clampText(obj.subject) || inferSubject(originalQuestion).subject,
      tags: Array.isArray(obj.tags) ? obj.tags.map(clampText).filter(Boolean).slice(0, 5) : [],
      tip: clampText(obj.tip),
      variants: []
    };
    if (!out.tip) errors.push('缺少原错题的 tip');
    if (!out.tags.length) out.tags = inferSubject(originalQuestion).tags;

    const seen = [];
    const checkExact = (text, where) => {
      const s = asString(text);
      if (APPROX_RE.test(s)) errors.push(where + ' 出现了近似值/无限小数相关字样');
    };

    for (let i = 0; i < 3; i++) {
      const v = obj.variants[i];
      const at = '第' + (i + 1) + '题';
      if (!v || typeof v !== 'object') { errors.push(at + '不是对象'); continue; }
      const level = clampText(v.level);
      const type = clampText(v.type);
      const stars = Number(v.stars);
      const minutes = Number(v.minutes);
      const point = clampText(v.point);
      const question = clampText(v.question);
      const answer = clampText(v.answer);
      const options = Array.isArray(v.options) ? v.options.map(clampText).filter(Boolean) : [];
      const steps = Array.isArray(v.steps) ? v.steps.map(clampText).filter(Boolean) : [];
      const reference = clampText(v.reference);
      const trap = clampText(v.trap);
      const selfCheck = clampText(v.selfCheck);

      if (level !== LEVELS[i]) errors.push(at + ' level 必须是「' + LEVELS[i] + '」');
      if (!TYPES.includes(type)) errors.push(at + ' 题型不在允许范围内');
      if (!Number.isInteger(stars) || stars !== i + 1) errors.push(at + ' stars 必须为 ' + (i + 1));
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 30 || !Number.isInteger(minutes)) errors.push(at + ' minutes 必须是 1–30 的整数');
      if (!point) errors.push(at + ' 缺少考点 point');
      if (question.length < 4) errors.push(at + ' 题干太短或缺失');
      if (!answer) errors.push(at + ' 缺少答案');
      if (!Array.isArray(v.steps) || steps.length < 2) errors.push(at + ' 至少需要2步解析');
      if (!reference) errors.push(at + ' 缺少考法参照');
      if (!trap) errors.push(at + ' 缺少易错提醒 trap');

      if (CHOICE_TYPES.includes(type)) {
        if (options.length !== 4) errors.push(at + ' 是选择题，options 必须恰好4项');
        if (!/[ABCD]/.test(answer)) errors.push(at + ' 是选择题，答案必须包含选项字母');
      } else if (options.length) {
        errors.push(at + ' 不是选择题，options 应为空数组');
      }

      const answerNoSpace = answer.replace(/\s+/g, '');
      if (!answerNoSpace) errors.push(at + ' 答案为空');
      checkExact(answer, at + ' 答案');
      steps.forEach((s, k) => checkExact(s, at + ' 解析第' + (k + 1) + '步'));
      if (/\d+\.\d{3,}/.test(answer)) errors.push(at + ' 答案含有三位及以上小数（不要输出近似/不干净的小数）');
      if (/\.\.\.|……/.test(answer)) errors.push(at + ' 答案含有省略号');
      if (NON_ANSWER_RE.test(answer)) errors.push(at + ' 答案是无解/不确定等不合格形式');
      dataSanityErrors(answer, at + ' 答案').forEach((e) => errors.push(e));
      dataSanityErrors(question, at + ' 题干').forEach((e) => errors.push(e));
      if (type === '解答题' && countSubquestions(question) > 2) errors.push(at + ' 解答题小问超过 2 个：不要硬加第(3)问，按常见考法出题');
      if (/\\[a-zA-Z]+|\\\(|\\\[/.test([question, answer].concat(steps, options).join(' '))) errors.push(at + ' 使用了 LaTeX 代码：必须改成常见 Unicode 数学符号纯文本');

      if (question) {
        const simOriginal = originalQuestion ? similarity(question, originalQuestion) : 0;
        if (simOriginal >= 0.88) errors.push(at + ' 与原题过于相似（不能只改数字/照抄）');
        for (let k = 0; k < seen.length; k++) {
          if (similarity(question, seen[k]) >= 0.88) errors.push(at + ' 与另一道变式过于相似（三道题不能只是同一个模板）');
        }
        seen.push(question);
      }

      out.variants.push({ level, type, stars: Number.isInteger(stars) ? stars : i + 1, minutes: Number.isFinite(minutes) ? minutes : ([2, 4, 6][i]), tone: TONES[i], point, question, options, answer, steps, reference, trap, selfCheck });
    }

    if (out.variants.length === 3) {
      for (let i = 1; i < 3; i++) {
        if (out.variants[i].minutes < out.variants[i - 1].minutes) errors.push('建议用时没有随难度递增');
      }
    }

    if (errors.length) return { ok: false, errors, value: out };
    if (out.tags.length === 0) out.tags = inferSubject(originalQuestion).tags;
    return { ok: true, errors: [], value: out };
  }

  return {
    MODEL, LEVELS, TONES, TYPES, CHOICE_TYPES, TOPICS,
    OCR_SYSTEM, GENERATION_SYSTEM, ORIGINAL_SOLUTION_SYSTEM,
    asString, clampText, normalizeForInfer, inferSubject, parseModelJson, retrieveReferences, formatReferences,
    makeOcrRequest, makeGenerationRequest, makeOriginalSolutionRequest,
    validateOriginalSolution, validateGeneration, similarity
  };
});
