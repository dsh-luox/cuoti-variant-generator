/* 界面原型用的示例数据（并非真实题库；正式版会由本地真题库检索 + 模型实时生成） */
window.CUOTI_DATA = {
  brand: '错题变式',
  counts: { recorded: 3, variants: 9 },
  records: [
    {
      id: 'tri',
      subject: '解三角形',
      glyph: '△',
      tone: 'lilac',
      group: '今天',
      date: '12月21日',
      time: '19:52',
      source: '拍照上传',
      question: '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c，已知 a = 2√3，b = 2，A = 60°，求角 B 和边 c。',
      tags: ['解三角形', '正弦定理', '大边对大角'],
      tip: '由 <span class="fm">sin B = 1/2</span> 会得到 30° 或 150°。先看边：b 小于 a，所以 B 小于 A，150° 要舍去。',
      variants: [
        {
          level: '基础加固',
          tone: 'sage',
          type: '填空题',
          stars: 1,
          minutes: 1,
          point: '正弦定理 · 大边对大角',
          question: '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c。已知 a = 4，b = 2√2，A = 45°，则 B = ______。',
          answer: 'B = 30°',
          steps: [
            '由正弦定理 <span class="fm">a / sin A = b / sin B</span>，得 <span class="fm">sin B = b · sin A / a</span>。',
            '代入数据：<span class="fm">sin B = 2√2 × sin 45° ÷ 4 = 2√2 × (√2 / 2) ÷ 4 = 1/2</span>。',
            '因为 <span class="fm">b = 2√2 &lt; a = 4</span>，所以 <span class="fm">B &lt; A = 45°</span>。故 <span class="fm">B = 30°</span>，舍去 150°。'
          ],
          reference: '示例 · 全国一卷风格 · 解三角形「给两边一角求角」',
          trap: '由 sin B = 1/2 会得到 30° 或 150°，别漏了用「大边对大角」检验。'
        },
        {
          level: '同类巩固',
          tone: 'violet',
          type: '解答题',
          stars: 2,
          minutes: 2,
          point: '余弦定理 · 解一元二次方程',
          question: '在 △ABC 中，角 A，B，C 的对边分别为 a，b，c。已知 A = 60°，a = √7，b = 2，求边 c。',
          answer: 'c = 3',
          steps: [
            '由余弦定理 <span class="fm">a² = b² + c² − 2bc · cos A</span>。',
            '代入 <span class="fm">a = √7，b = 2，A = 60°</span>：<span class="fm">7 = 4 + c² − 2 × 2 × c × 1/2</span>。',
            '化简得 <span class="fm">c² − 2c − 3 = 0</span>，解得 <span class="fm">c = 3</span> 或 <span class="fm">c = −1</span>。',
            '因为边长要大于 0，所以 <span class="fm">c = 3</span>。检验：<span class="fm">4 + 9 − 2 × 2 × 3 × 1/2 = 7 = a²</span>，成立。'
          ],
          reference: '示例 · 全国一卷风格 · 解三角形「已知两边及一角解三角形」',
          trap: '已知两边及其中一边的对角时，余弦定理往往更直接；解出二次方程后记得舍去负根。'
        },
        {
          level: '综合提高',
          tone: 'peach',
          type: '解答题',
          stars: 3,
          minutes: 6,
          point: '正弦定理 · 基本不等式 · 边角互化',
          question: '在 △ABC 中，内角 A，B，C 的对边分别为 a，b，c，且满足 <span class="nb">(2b − c) cos A = a cos C</span>。<br>(1) 求角 A；<br>(2) 若 a = √3，求 △ABC 周长的最大值。',
          answer: '(1) A = 60°<br>(2) 周长的最大值为 3√3',
          steps: [
            '由正弦定理，把边换成角：<span class="fm">(2 sin B − sin C) cos A = sin A cos C</span>。',
            '移项得 <span class="fm">2 sin B cos A = sin A cos C + sin C cos A = sin(A + C) = sin B</span>。',
            '因为 <span class="fm">sin B &gt; 0</span>，所以 <span class="fm">cos A = 1/2</span>。又 <span class="fm">0 &lt; A &lt; π</span>，故 <span class="fm">A = 60°</span>。',
            '由余弦定理：<span class="fm">a² = b² + c² − bc</span>，即 <span class="fm">3 = (b + c)² − 3bc</span>。设 <span class="fm">s = b + c</span>，则 <span class="fm">bc = (s² − 3) / 3</span>。',
            '由基本不等式 <span class="fm">bc ≤ (b + c)² / 4</span>，得 <span class="fm">(s² − 3) / 3 ≤ s² / 4</span>，解得 <span class="fm">s² ≤ 12</span>，即 <span class="fm">s ≤ 2√3</span>。',
            '当且仅当 <span class="fm">b = c = √3</span> 时取等号，此时 △ABC 为等边三角形。周长最大值为 <span class="fm">a + b + c = √3 + 2√3 = 3√3</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 解三角形「边角互化 + 基本不等式求最值」',
          trap: '第 (2) 问要写出取等条件：当且仅当 b = c = √3 时成立；基本不等式别用反方向。'
        }
      ]
    },
    {
      id: 'seq',
      subject: '数列',
      glyph: '∑',
      tone: 'peach',
      group: '更早',
      date: '12月19日',
      time: '21:14',
      source: '文字输入',
      question: '已知等差数列 {aₙ} 中，a₁ = 1，a₃ = 5，求通项公式 aₙ 及前 n 项和 Sₙ。',
      tags: ['数列', '等差数列', '前 n 项和'],
      tip: '先把首项与公差写清楚，再套公式；求 Sₙ 时注意项数是 n，不是 n − 1。',
      variants: [
        {
          level: '基础加固',
          tone: 'sage',
          type: '填空题',
          stars: 1,
          minutes: 1,
          point: '等差数列 · 通项公式',
          question: '在等差数列 {aₙ} 中，若 a₂ = 3，a₅ = 9，则 a₈ = ______。',
          answer: '15',
          steps: [
            '设公差为 d。由 <span class="fm">a₅ − a₂ = 3d</span> 得 <span class="fm">3d = 9 − 3 = 6</span>，所以 <span class="fm">d = 2</span>。',
            '所以 <span class="fm">a₈ = a₅ + 3d = 9 + 3 × 2 = 15</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 数列「等差数列基本量」',
          trap: '下标之差等于项数之差：a₅ − a₂ 是 3 个公差，不是 4 个。'
        },
        {
          level: '同类巩固',
          tone: 'violet',
          type: '解答题',
          stars: 2,
          minutes: 3,
          point: '等差数列 · 前 n 项和',
          question: '已知等差数列 {aₙ} 的前 n 项和为 Sₙ，若 a₁ = 1，S₅ = 25，求 aₙ 与 Sₙ。',
          answer: 'aₙ = 2n − 1，Sₙ = n²',
          steps: [
            '由 <span class="fm">S₅ = 5a₁ + 10d</span>，代入得 <span class="fm">25 = 5 + 10d</span>，解得 <span class="fm">d = 2</span>。',
            '所以 <span class="fm">aₙ = a₁ + (n − 1)d = 1 + 2(n − 1) = 2n − 1</span>。',
            '<span class="fm">Sₙ = n(a₁ + aₙ) / 2 = n(1 + 2n − 1) / 2 = n²</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 数列「基本量法求和」',
          trap: '列 S₅ 的方程时，5a₁ 后面是 10d（即 5×4/2 个 d），系数别写成 5。'
        },
        {
          level: '综合提高',
          tone: 'peach',
          type: '解答题',
          stars: 3,
          minutes: 6,
          point: '等差数列 · 裂项相消求和',
          question: '已知等差数列 {aₙ} 满足 a₁ = 1，S₅ = 25。设 <span class="fm">bₙ = 1 / (aₙ · aₙ₊₁)</span>，求数列 {bₙ} 的前 n 项和 Tₙ。',
          answer: 'Tₙ = n / (2n + 1)',
          steps: [
            '由 <span class="fm">S₅ = 5a₁ + 10d = 25</span> 且 <span class="fm">a₁ = 1</span>，得 <span class="fm">d = 2</span>，所以 <span class="fm">aₙ = 2n − 1，aₙ₊₁ = 2n + 1</span>。',
            '<span class="fm">bₙ = 1 / [(2n − 1)(2n + 1)] = 1/2 × [1/(2n − 1) − 1/(2n + 1)]</span>。',
            '<span class="fm">Tₙ = b₁ + b₂ + … + bₙ = 1/2 × [(1 − 1/3) + (1/3 − 1/5) + … + (1/(2n − 1) − 1/(2n + 1))]</span>。',
            '中间项相消：<span class="fm">Tₙ = 1/2 × (1 − 1/(2n + 1)) = n / (2n + 1)</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 数列「裂项相消求和」',
          trap: '裂项后的系数 1/2 最容易漏；消项后只剩首尾两项。'
        }
      ]
    },
    {
      id: 'circle',
      subject: '圆与方程',
      glyph: '○',
      tone: 'mint',
      group: '更早',
      date: '12月17日',
      time: '20:36',
      source: '拍照上传',
      question: '已知圆 C 的方程为 x² + y² − 4x + 2y − 4 = 0，求圆心 C 的坐标和半径 r。',
      tags: ['圆与方程', '配方法', '直线与圆'],
      tip: '一般方程先配方成标准式再读圆心和半径；半径是配方后右边的算术平方根，不是平方。',
      variants: [
        {
          level: '基础加固',
          tone: 'sage',
          type: '填空题',
          stars: 1,
          minutes: 2,
          point: '圆的一般方程 · 配方法',
          question: '圆 x² + y² − 6x + 4y + 9 = 0 的圆心坐标为 ______，半径为 ______。',
          answer: '圆心 (3, −2)，半径 r = 2',
          steps: [
            '配方：<span class="fm">(x − 3)² − 9 + (y + 2)² − 4 + 9 = 0</span>，即 <span class="fm">(x − 3)² + (y + 2)² = 4</span>。',
            '所以圆心为 <span class="fm">(3, −2)</span>，半径 <span class="fm">r = √4 = 2</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 圆的方程「一般式化标准式」',
          trap: '配方时 (y + 2)² 展开的一次项是 +4y，圆心纵坐标是 −2，别写成 +2。'
        },
        {
          level: '同类巩固',
          tone: 'violet',
          type: '解答题',
          stars: 2,
          minutes: 4,
          point: '圆的一般方程 · 待定系数法',
          question: '求过三点 O(0, 0)，A(1, 1)，B(4, 2) 的圆的方程。',
          answer: 'x² + y² − 8x + 6y = 0（圆心 (4, −3)，半径 5）',
          steps: [
            '设圆的一般方程为 <span class="fm">x² + y² + Dx + Ey + F = 0</span>。过 O(0, 0) 得 <span class="fm">F = 0</span>。',
            '代入 A(1, 1)：<span class="fm">2 + D + E = 0</span>；代入 B(4, 2)：<span class="fm">20 + 4D + 2E = 0</span>。',
            '解得 <span class="fm">D = −8，E = 6</span>。所以圆的方程为 <span class="fm">x² + y² − 8x + 6y = 0</span>。',
            '化为标准式：<span class="fm">(x − 4)² + (y + 3)² = 25</span>，圆心 (4, −3)，半径 5。'
          ],
          reference: '示例 · 全国一卷风格 · 圆的方程「待定系数法求圆」',
          trap: '设一般式可以避免解二次方程组；代入三点时符号最容易出错。'
        },
        {
          level: '综合提高',
          tone: 'peach',
          type: '解答题',
          stars: 3,
          minutes: 6,
          point: '圆与方程 · 点到直线的距离最值',
          question: '已知点 P 在圆 C：x² + y² − 4x + 2y − 4 = 0 上，求点 P 到直线 l：x − y + 3 = 0 的距离的最大值和最小值。',
          answer: '最小值为 3√2 − 3，最大值为 3√2 + 3',
          steps: [
            '配方得 <span class="fm">(x − 2)² + (y + 1)² = 9</span>，圆心 <span class="fm">C(2, −1)</span>，半径 <span class="fm">r = 3</span>。',
            '圆心到直线的距离 <span class="fm">d = |2 − (−1) + 3| / √(1² + (−1)²) = 6 / √2 = 3√2</span>。',
            '因为 <span class="fm">d = 3√2 &gt; r = 3</span>，直线与圆相离。',
            '所以最小距离为 <span class="fm">d − r = 3√2 − 3</span>，最大距离为 <span class="fm">d + r = 3√2 + 3</span>。'
          ],
          reference: '示例 · 全国一卷风格 · 圆的方程「与直线距离的最值」',
          trap: '先比较 d 与 r 判断直线和圆的位置关系；最值是 d ± r，不是 d 本身。'
        }
      ]
    }
  ]
};
