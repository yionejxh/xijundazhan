import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { levels } = await server.ssrLoadModule('/src/levels.ts');
const { Game } = await server.ssrLoadModule('/src/game.ts');
await server.close();
function run(id) {
  const level = levels.find(l => l.id === `stage-${String(id).padStart(2, '0')}`);
  const game = new Game(level, { ai: true });
  for (let step = 0; step < 60 * 240 && game.status === 'running'; step += 1) {
    game.update(1 / 60);
    if (step % 30 !== 0) continue;
    const claimed = new Set(game.tentacles.filter(t => t.team === 'friendly' && t.state !== 'retracting' && t.state !== 'cutting').map(t => t.to));
    for (const source of game.nodes) {
      if (source.team !== 'friendly' || source.strength < 20) continue;
      if (game.tentacles.some(t => t.from === source.id && t.state !== 'retracting' && t.state !== 'cutting')) continue;
      const open = game.nodes.filter(n => n.team !== source.team && n.id !== source.id && !game.blocksLine(source, n));
      const cost = n => Math.max(2, Math.ceil(Math.hypot((n.x - source.x) * 0.75, n.y - source.y) * 24));
      const aff = open.filter(n => source.strength - cost(n) >= 16);
      const byCost = (a, b) => (a.strength + a.shield) - (b.strength + b.shield) + (cost(a) - cost(b)) * 3;
      const t = aff.filter(n => n.team === 'neutral' && !claimed.has(n.id)).sort(byCost)[0]
        ?? aff.filter(n => n.team !== 'neutral' && !claimed.has(n.id)).sort(byCost)[0];
      if (t) { game.connect(source.id, t.id); claimed.add(t.id); }
    }
  }
  return `${id} ${level.name}: ${game.status} @${game.elapsed.toFixed(1)}s`;
}
const ids = process.argv.slice(2).map(Number);
for (const id of (ids.length ? ids : [21, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 244])) console.log(run(id));
