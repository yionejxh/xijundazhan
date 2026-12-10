import type { Point } from './types';

function edgeSeed(fromId: string, toId: string): number {
  return [...fromId, ...toId].reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

// 种子和方向的取值只跟这对 ID 有关，而绘制时同一对 ID 会被连续调用几十次，
// 所以缓存上一次的结果：形状完全一致，省掉每次几百次字符串展开与比较。
let memoFrom = '';
let memoTo = '';
let memoSeed = 0;
let memoForward = true;

function edgeInfo(fromId: string, toId: string): { seed: number; forward: boolean } {
  if (fromId !== memoFrom || toId !== memoTo) {
    memoFrom = fromId;
    memoTo = toId;
    memoSeed = edgeSeed(fromId, toId);
    memoForward = fromId.localeCompare(toId) <= 0;
  }
  return { seed: memoSeed, forward: memoForward };
}

export function tentaclePoint(
  from: Point,
  to: Point,
  fromId: string,
  toId: string,
  progress: number,
  time: number,
): Point {
  const t = Math.max(0, Math.min(1, progress));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const { seed, forward } = edgeInfo(fromId, toId);
  const bend = Math.sin(seed * 12.37) * Math.min(0.055, distance * 0.08) * (forward ? 1 : -1);
  const cx = (from.x + to.x) / 2 - (dy / distance) * bend;
  const cy = (from.y + to.y) / 2 + (dx / distance) * bend;
  const inverse = 1 - t;
  const x = inverse * inverse * from.x + 2 * inverse * t * cx + t * t * to.x;
  const y = inverse * inverse * from.y + 2 * inverse * t * cy + t * t * to.y;
  const canonicalT = forward ? t : 1 - t;
  const wave = Math.sin(canonicalT * distance * 24 - time * 2.4 + seed)
    * Math.sin(Math.PI * t) * 0.004 * (forward ? 1 : -1);
  return { x: x - (dy / distance) * wave, y: y + (dx / distance) * wave };
}
