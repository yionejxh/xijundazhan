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

/** 点到线段的最短距离（aspect = 画布宽 / 高）。 */
export function pointSegmentDistance(point: Point, a: Point, b: Point, aspect = 1): number {
  const p = scaled(point.x, point.y, aspect);
  const start = scaled(a.x, a.y, aspect);
  const end = scaled(b.x, b.y, aspect);
  return pointSegmentDistanceScaled(p, start, end);
}

function pointSegmentDistanceScaled(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** 两线段最短距离；真正相交时为 0。用于划线切割：只有擦过才算切到。 */
export function segmentDistance(
  a1: Point,
  a2: Point,
  b1: Point,
  b2: Point,
  aspect = 1,
): number {
  const A1 = scaled(a1.x, a1.y, aspect);
  const A2 = scaled(a2.x, a2.y, aspect);
  const B1 = scaled(b1.x, b1.y, aspect);
  const B2 = scaled(b2.x, b2.y, aspect);
  const cross = orientation(A1, A2, B1) * orientation(A1, A2, B2) < 0
    && orientation(B1, B2, A1) * orientation(B1, B2, A2) < 0;
  if (cross) return 0;
  // 端点相碰、共线重叠、T 形相接这些退化情况，用四个端点距离就能覆盖。
  return Math.min(
    pointSegmentDistanceScaled(A1, B1, B2),
    pointSegmentDistanceScaled(A2, B1, B2),
    pointSegmentDistanceScaled(B1, A1, A2),
    pointSegmentDistanceScaled(B2, A1, A2),
  );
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
