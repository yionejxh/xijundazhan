import type { CoreSeed, Point } from './types';

// 棋盘用 0..1 归一化坐标，但画布不是正方形：涉及距离/面积时先把 x 乘上宽高比，
// 这样判定和屏幕上看到的一致。
function scaled(ax: number, ay: number, aspect: number): Point {
  return { x: ax * aspect, y: ay };
}

/** 线段是否穿过圆形菌核。aspect = 画布宽 / 高。 */
export function segmentHitsCore(
  from: Point,
  to: Point,
  core: CoreSeed,
  aspect = 1,
): boolean {
  const a = scaled(from.x, from.y, aspect);
  const b = scaled(to.x, to.y, aspect);
  const c = scaled(core.x, core.y, aspect);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-9) return Math.hypot(a.x - c.x, a.y - c.y) <= core.radius;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / lengthSquared));
  const nearestX = a.x + dx * t;
  const nearestY = a.y + dy * t;
  return Math.hypot(nearestX - c.x, nearestY - c.y) <= core.radius;
}

/** 点是否落在三角形内（用于闭合菌丝领地判定）。 */
export function pointInTriangle(
  point: Point,
  a: Point,
  b: Point,
  c: Point,
  aspect = 1,
): boolean {
  const p = scaled(point.x, point.y, aspect);
  const p1 = scaled(a.x, a.y, aspect);
  const p2 = scaled(b.x, b.y, aspect);
  const p3 = scaled(c.x, c.y, aspect);
  const area = (p2.x - p1.x) * (p3.y - p1.y) - (p3.x - p1.x) * (p2.y - p1.y);
  if (Math.abs(area) < 1e-9) return false;
  const d1 = ((p.x - p1.x) * (p3.y - p1.y) - (p3.x - p1.x) * (p.y - p1.y)) / area;
  const d2 = ((p2.x - p1.x) * (p.y - p1.y) - (p.x - p1.x) * (p2.y - p1.y)) / area;
  return d1 >= 0 && d2 >= 0 && d1 + d2 <= 1;
}

export function triangleCenter(a: Point, b: Point, c: Point): Point {
  return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
}
