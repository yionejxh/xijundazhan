// 临时审计脚本：统计关卡数量、名称唯一性、难度曲线与布局差异。
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { levels, validateLevels } = await server.ssrLoadModule('/src/levels.ts');
await server.close();

console.log('总关卡数:', levels.length);
validateLevels(levels);
console.log('validateLevels: OK');

const names = new Set(levels.map(l => l.name));
console.log('唯一关卡名:', names.size);

const chapterCount = {};
for (const level of levels) chapterCount[level.chapterId] = (chapterCount[level.chapterId] || 0) + 1;
console.log('章节分布:', chapterCount);

// 每章玩家初始能量、敌方总能量、敌方数量、菌核数量
for (const chapterId of Object.keys(chapterCount)) {
  const group = levels.filter(l => l.chapterId === chapterId);
  const avg = (fn) => (group.reduce((sum, l) => sum + fn(l), 0) / group.length).toFixed(1);
  const ally = avg(l => l.nodes.filter(n => n.team === 'friendly').reduce((s, n) => s + n.strength, 0));
  const foe = avg(l => l.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral').reduce((s, n) => s + n.strength, 0));
  const foeCount = avg(l => l.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral').length);
  const terrain = avg(l => (l.cores ?? []).length);
  console.log(`${chapterId}: 关=${group.length} 我方能量=${ally} 敌方能量=${foe} 敌数=${foeCount} 菌核=${terrain}`);
}

// 检查是否存在完全相同的节点坐标集合（忽略数值）
const signatures = new Map();
let coordDup = 0;
for (const level of levels) {
  const sig = level.nodes.map(n => `${n.x.toFixed(3)},${n.y.toFixed(3)},${n.team}`).sort().join('|');
  if (signatures.has(sig)) {
    coordDup += 1;
    if (coordDup <= 5) console.log('坐标布局重复:', signatures.get(sig), '<->', level.id);
  } else {
    signatures.set(sig, level.id);
  }
}
console.log('坐标布局完全重复数:', coordDup);

// 难度曲线：按章统计敌方初始总能量
console.log('前 20 关概览:');
for (const level of levels.slice(0, 20)) {
  const foe = level.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral');
  console.log(`  ${level.id} ${level.name} 敌数=${foe.length} 敌能量=${foe.reduce((s, n) => s + n.strength, 0)}`);
}
