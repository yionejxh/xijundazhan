/**
 * 菌丝外观上的能量计量：1 点能量 = 1 颗能量块。
 * 玩家数一数块数就能知道这条菌丝里存了多少能量，和管身上标注的数字一致。
 */

/** 单条菌丝最多画多少颗：正常长度 10-40 点，留出余量防止极端值拖慢绘制。 */
export const MAX_ENERGY_BLOCKS = 64;

export function energyBlockCount(length: number): number {
  if (!Number.isFinite(length) || length <= 0) return 0;
  return Math.max(1, Math.min(MAX_ENERGY_BLOCKS, Math.round(length)));
}

/**
 * 切断时菌丝分成两段，把总块数按各段可见长度分配。
 * 合计必须严格等于 total，否则两半的块数加起来和数字对不上。
 */
export function splitBlocks(total: number, spans: number[]): number[] {
  const counts = spans.map(() => 0);
  const active = spans
    .map((span, index) => ({ span: Number.isFinite(span) ? Math.max(0, span) : 0, index }))
    .filter(item => item.span > 0.001);
  if (total <= 0 || active.length === 0) return counts;
  const sum = active.reduce((acc, item) => acc + item.span, 0);
  const shares = active.map(item => ({ index: item.index, value: total * item.span / sum }));
  let assigned = 0;
  for (const share of shares) {
    const base = Math.floor(share.value);
    counts[share.index] = base;
    assigned += base;
  }
  const order = [...shares].sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)));
  for (let cursor = 0; assigned < total; cursor += 1) {
    counts[order[cursor % order.length].index] += 1;
    assigned += 1;
  }
  return counts;
}
