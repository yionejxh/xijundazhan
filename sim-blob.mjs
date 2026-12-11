// 「集火流」机器人：所有能量灌给一只菌球，再由它去打最弱的敌人。
// 用来验证玩家反馈的打法是否还能无脑赢。
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { levels } = await server.ssrLoadModule('/src/levels.ts');
const { Game } = await server.ssrLoadModule('/src/game.ts');
await server.close();

function play(level, seconds = 200) {
  const game = new Game(level, { ai: true });
  for (let step = 0; step < 60 * seconds && game.status === 'running'; step += 1) {
    game.update(1 / 60);
    if (step % 24 !== 0) continue;
    const mine = game.nodes.filter(n => n.team === 'friendly');
    if (!mine.length) continue;
    // 主球：能量最高的一只
    const blob = mine.reduce((a, b) => (b.strength > a.strength ? b : a));
    // 其它菌球把能量输送给主球（没有线就连一条）
    for (const node of mine) {
      if (node.id === blob.id || node.strength < 12) continue;
      const exists = game.tentacles.some(t => t.from === node.id && t.to === blob.id && t.state !== 'retracting' && t.state !== 'cutting');
      if (!exists) game.connect(node.id, blob.id);
    }
    // 主球去打最弱的敌人
    const foes = game.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral' && !game.blocksLine(blob, n));
    if (foes.length && blob.strength > 25) {
      const weakest = foes.reduce((a, b) => ((b.strength + b.shield) < (a.strength + a.shield) ? b : a));
      const exists = game.tentacles.some(t => t.from === blob.id && t.to === weakest.id && t.state !== 'retracting' && t.state !== 'cutting');
      if (!exists) game.connect(blob.id, weakest.id);
    }
  }
  return game.status;
}

const perChapter = Number(process.argv[2] ?? 12);
const only = Number(process.argv[3] ?? 0);
const groups = new Map();
for (const level of levels) {
  const m = /^stage-(\d+)$/.exec(level.id);
  if (!m) continue;
  const i = Number(m[1]);
  const chapter = i <= 20 ? 1 : Math.min(8, 2 + Math.floor((i - 21) / 32));
  const bucket = groups.get(chapter) ?? [];
  bucket.push(level);
  groups.set(chapter, bucket);
}
for (const [chapter, all] of [...groups].sort((a, b) => a[0] - b[0])) {
  if (only && chapter !== only) continue;
  const picked = all.length <= perChapter
    ? all
    : Array.from({ length: perChapter }, (_, i) => all[Math.floor((i + 0.5) * all.length / perChapter)]);
  const results = picked.map(level => play(level));
  const wins = results.filter(s => s === 'won').length;
  console.log(`第 ${chapter} 章  集火流胜 ${wins}/${results.length}`);
}
