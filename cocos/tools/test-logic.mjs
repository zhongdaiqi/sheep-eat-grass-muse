// 纯逻辑自测：先 tsc 编译 logic/levels 到 /tmp，再 node 运行本文件。
// 用法: node tools/test-logic.mjs [编译输出目录，默认 /tmp/cocos-logic-test]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const dir = process.argv[2] || '/tmp/cocos-logic-test';
const L = require(dir + '/logic.js');
const { LEVELS } = require(dir + '/levels.js');
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fail++; };

// 暴露判定：中心同色被围住不可吃，边缘可吃
{
  const b = L.readBoard(['000', '010', '000']);
  ok(L.exposedCells(b, 1).length === 0, '被围住的中心草皮不可吃');
  ok(L.exposedCells(b, 0).length === 8, '外圈草皮全部暴露');
  b[0][1] = -1;
  ok(L.exposedCells(b, 1).length === 1, '邻格吃掉后中心暴露');
}
// 同色判定：绿羊不能吃红草
{
  let s = L.setup(1);
  const redBefore = s.board.flat().filter(c => c === 3).length;
  const r = L.play(s, 0); // 绿羊
  ok(r.eaten.every(e => e.color === 0), '绿羊只吃绿草');
  ok(r.state.board.flat().filter(c => c === 3).length === redBefore, '红草未被绿羊吃掉');
}
// 每关：羊口数合计=草皮数、可解、按路线打通关、吃完消失
LEVELS.forEach((def, i) => {
  const s = L.setup(i + 1);
  const bites = s.lanes.flat().reduce((a, x) => a + x.bites, 0);
  ok(bites === s.total, `第${i + 1}关 ${def.name} 羊口数=${bites} 草皮=${s.total}`);
  const t0 = Date.now();
  const route = L.findRoute(s);
  ok(!!route, `第${i + 1}关可解 route=${route ? route.join('') : 'NONE'} (${Date.now() - t0}ms)`);
  if (route) {
    let cur = s, eatenTotal = 0;
    for (const lane of route) { const r = L.play(cur, lane); cur = r.state; eatenTotal += r.eaten.length; }
    ok(cur.result === 'win' && cur.remaining === 0 && eatenTotal === s.total,
       `第${i + 1}关按路线通关 steps=${cur.steps}`);
  }
  // 随机乱派模拟：不崩溃，结果只能 win/loss/null
  let seed = 42 + i;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let trial = 0; trial < 200; trial++) {
    let cur = L.setup(i + 1);
    for (let step = 0; step < 60 && !cur.result; step++) {
      const lanes = [0, 1, 2, 3].filter(l => cur.lanes[l].length);
      if (!lanes.length) break;
      cur = L.play(cur, lanes[Math.floor(rnd() * lanes.length)]).state;
    }
    if (![null, 'win', 'loss'].includes(cur.result)) { ok(false, `第${i + 1}关随机模拟异常结果`); break; }
  }
  ok(true, `第${i + 1}关随机模拟200局无崩溃`);
});
// 救援：卡死后 +1 圈解除，上限3次
{
  let s = L.setup(6);
  // 故意乱派到卡死（若没卡死则跳过断言细节）
  for (let step = 0; step < 60 && !s.result; step++) {
    const lanes = [0, 1, 2, 3].filter(l => s.lanes[l].length);
    if (!lanes.length) break;
    s = L.play(s, lanes[step % lanes.length]).state;
  }
  if (s.result === 'loss') {
    const r = L.rescue(s);
    ok(!!r && r.pens.length === s.pens.length + 1 && r.rescues === 1, '救援+1等候圈');
  } else ok(true, '救援测试：乱派未卡死（result=' + s.result + '），跳过');
  ok(L.rescue(L.setup(1)) === null, '未卡死不能救援');
}
console.log(fail ? `\n${fail} FAIL` : '\nALL PASS');
process.exit(fail ? 1 : 0);
