// 更接近真人的参考策略：被攻击时优先反打，其次抢中立，最后才推进。
// 用来确认难度抬升后仍然可解，而不是只看“不会防守的机器人”输赢。
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const { levels } = await server.ssrLoadModule('/src/levels.ts');
const { Game } = await server.ssrLoadModule('/src/game.ts');
await server.close();

function play(level, seconds = 180) {
  const game = new Game(level, { ai: true });
  const steps = Math.round(60 * seconds);
  for (let step = 0; step < steps && game.status === 'running'; step += 1) {
    game.update(1 / 60);
    if (step % 20 !== 0) continue;
    const busy = new Set(game.tentacles
      .filter(t => t.state !== 'retracting' && t.state !== 'cutting')
      .map(t => t.from));
    const claimed = new Set(game.tentacles
      .filter(t => t.team === 'friendly' && t.state !== 'retracting' && t.state !== 'cutting')
      .map(t => t.to));
    const cost = (a, b) => Math.max(2, Math.ceil(Math.hypot((b.x - a.x) * 0.75, b.y - a.y) * 24));
    const threats = new Map();
    for (const link of game.tentacles) {
      if (link.team === 'friendly' || link.state === 'retracting' || link.state === 'cutting') continue;
      const victim = game.nodes.find(n => n.id === link.to);
      const attacker = game.nodes.find(n => n.id === link.from);
      if (!victim || !attacker || victim.team !== 'friendly') continue;
      const list = threats.get(victim.id) ?? [];
      list.push(attacker);
      threats.set(victim.id, list);
    }
    // 先救火：被咬的菌球反打最弱的攻击者。
    for (const [victimId, attackers] of threats) {
      const victim = game.nodes.find(n => n.id === victimId);
      if (!victim || victim.strength < 10 || busy.has(victim.id)) continue;
      const target = attackers
        .filter(n => n.strength >= 4 && !claimed.has(n.id) && !game.blocksLine(victim, n))
        .sort((a, b) => (a.strength + a.shield) - (b.strength + b.shield))[0];
      if (!target) continue;
      if (victim.strength - cost(victim, target) < 4) continue;
      game.connect(victim.id, target.id);
      claimed.add(target.id);
      busy.add(victim.id);
    }
    for (const source of game.nodes) {
      if (source.team !== 'friendly' || source.strength < 18 || busy.has(source.id)) continue;
      const open = game.nodes.filter(n => n.team !== source.team && n.id !== source.id && !game.blocksLine(source, n));
      const afford = open.filter(n => source.strength - cost(source, n) >= 12);
      const byCost = (a, b) => (a.strength + a.shield) - (b.strength + b.shield) + (cost(source, a) - cost(source, b)) * 3;
      const target = afford.filter(n => n.team === 'neutral' && !claimed.has(n.id)).sort(byCost)[0]
        ?? afford.filter(n => n.team !== 'neutral' && !claimed.has(n.id)).sort(byCost)[0];
      if (target) { game.connect(source.id, target.id); claimed.add(target.id); busy.add(source.id); }
    }
  }
  const sum = team => game.nodes.filter(n => n.team === team).reduce((a, n) => a + n.strength, 0);
  return { status: game.status, elapsed: game.elapsed, ally: sum('friendly'), foe: game.nodes.filter(n => n.team !== 'friendly' && n.team !== 'neutral').reduce((a, n) => a + n.strength, 0) };
}

const perChapter = Number(process.argv[2] ?? 12);
const onlyChapter = Number(process.argv[3] ?? 0);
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
for (const [chapter, all] of [...groups].sort((a, b) => a[0] - b[0])) {
  if (onlyChapter && chapter !== onlyChapter) continue;
  const picked = all.length <= perChapter
    ? all
    : Array.from({ length: perChapter }, (_, i) => all[Math.floor((i + 0.5) * all.length / perChapter)]);
  const results = picked.map(level => ({ level, ...play(level) }));
  const wins = results.filter(r => r.status === 'won').length;
  const lost = results.filter(r => r.status === 'lost').length;
  const time = results.reduce((a, r) => a + r.elapsed, 0) / results.length;
  console.log(`第 ${chapter} 章  胜 ${wins}/${results.length}  负 ${lost}  超时 ${results.length - wins - lost}  平均 ${time.toFixed(0)}s`);
  if (process.argv.includes('--detail')) {
    for (const r of results) console.log(`  ${r.level.id} ${r.level.name} ${r.status} ${r.elapsed.toFixed(0)}s 己${r.ally.toFixed(0)} 敌${r.foe.toFixed(0)}`);
  }
}
