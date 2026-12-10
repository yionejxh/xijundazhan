// 难度曲线采样：用同一套基础策略跑各章节样本关，输出胜负、耗时与能量占比。
// 用法：node sim-curve.mjs [每章样本数]
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { levels } = await server.ssrLoadModule('/src/levels.ts');
const { Game } = await server.ssrLoadModule('/src/game.ts');
await server.close();

function play(level, seconds = 150) {
  const game = new Game(level, { ai: true });
  const steps = Math.round(60 * seconds);
  for (let step = 0; step < steps && game.status === 'running'; step += 1) {
    game.update(1 / 60);
    if (step % 30 !== 0) continue;
    const claimed = new Set(game.tentacles
      .filter(t => t.team === 'friendly' && t.state !== 'retracting' && t.state !== 'cutting')
      .map(t => t.to));
    for (const source of game.nodes) {
      if (source.team !== 'friendly' || source.strength < 20) continue;
      if (game.tentacles.some(t => t.from === source.id && t.state !== 'retracting' && t.state !== 'cutting')) continue;
      const open = game.nodes.filter(n => n.team !== source.team && n.id !== source.id && !game.blocksLine(source, n));
      const cost = n => Math.max(2, Math.ceil(Math.hypot((n.x - source.x) * 0.75, n.y - source.y) * 24));
      const aff = open.filter(n => source.strength - cost(n) >= 16);
      const byCost = (a, b) => (a.strength + a.shield) - (b.strength + b.shield) + (cost(a) - cost(b)) * 3;
      const target = aff.filter(n => n.team === 'neutral' && !claimed.has(n.id)).sort(byCost)[0]
        ?? aff.filter(n => n.team !== 'neutral' && !claimed.has(n.id)).sort(byCost)[0];
      if (target) { game.connect(source.id, target.id); claimed.add(target.id); }
    }
  }
  const sum = team => game.nodes.filter(n => n.team === team).reduce((acc, n) => acc + n.strength, 0);
  const ally = sum('friendly');
  const foe = game.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral').reduce((acc, n) => acc + n.strength, 0);
  return { status: game.status, elapsed: game.elapsed, ally, foe, share: ally + foe > 0 ? ally / (ally + foe) : 0 };
}

function stats(rows) {
  const wins = rows.filter(r => r.status === 'won').length;
  const share = rows.reduce((a, r) => a + r.share, 0) / rows.length;
  const time = rows.reduce((a, r) => a + r.elapsed, 0) / rows.length;
  return { wins, total: rows.length, share, time };
}

const perChapter = Number(process.argv[2] ?? 8);
const groups = new Map();
for (const level of levels) {
  const match = /^stage-(\d+)$/.exec(level.id);
  if (!match) continue;
  const index = Number(match[1]);
  const chapter = index <= 20 ? 1 : Math.min(8, 2 + Math.floor((index - 21) / 32));
  const bucket = groups.get(chapter) ?? [];
  bucket.push(level);
  groups.set(chapter, bucket);
}

const report = [];
for (const [chapter, all] of [...groups].sort((a, b) => a[0] - b[0])) {
  const picked = all.length <= perChapter
    ? all
    : Array.from({ length: perChapter }, (_, i) => all[Math.floor((i + 0.5) * all.length / perChapter)]);
  const rows = picked.map(level => ({ level, ...play(level) }));
  const s = stats(rows);
  report.push({ chapter, ...s, rows });
  console.log(`第 ${chapter} 章  胜 ${s.wins}/${s.total}  能量占比 ${(s.share * 100).toFixed(1)}%  平均 ${s.time.toFixed(0)}s`);
}

if (process.argv.includes('--detail')) {
  for (const group of report) {
    for (const row of group.rows) {
      console.log(`  ${row.level.id} ${row.level.name}  ${row.status} ${row.elapsed.toFixed(0)}s  己 ${row.ally.toFixed(0)} 敌 ${row.foe.toFixed(0)}  ${(row.share * 100).toFixed(0)}%`);
    }
  }
}
