import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 进度数据库是纯 JS 模块，测试只关心行为
import { createProgressStore } from '../progress-store.mjs';

const save = (unlocked: number) => ({
  unlocked,
  completed: [],
  lastPlayed: unlocked,
  settings: { sound: true, music: true },
});

describe('进度数据库用户名占用', () => {
  it('用户名先到先得，其他设备写入会被拒绝且不覆盖原数据', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'xjd-'));
    const file = path.join(dir, 'progress-db.json');
    const store = createProgressStore(file);

    await store.writeEntry('jxh', save(5), 'device-a', false);
    await expect(store.writeEntry('jxh', save(0), 'device-b', false))
      .rejects.toMatchObject({ code: 'occupied' });

    const entry = await store.readEntry('jxh');
    expect(entry?.data.unlocked).toBe(5);

    await rm(dir, { recursive: true, force: true });
  });

  it('显式接管才能改写，且一次冲突不会卡死后续写入', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'xjd-'));
    const file = path.join(dir, 'progress-db.json');
    const store = createProgressStore(file);

    await store.writeEntry('jxh', save(5), 'device-a', false);
    await expect(store.writeEntry('jxh', save(0), 'device-b', false)).rejects.toThrow();

    const takeover = await store.writeEntry('jxh', save(9), 'device-b', true);
    expect(takeover.updatedAt).toBeGreaterThan(0);
    expect((await store.readEntry('jxh'))?.data.unlocked).toBe(9);

    // 队列在冲突之后仍然可用。
    await store.writeEntry('abc', save(1), 'device-c', false);
    expect((await store.readEntry('abc'))?.data.unlocked).toBe(1);

    await rm(dir, { recursive: true, force: true });
  });

  it('同一设备重复保存会更新自己的进度', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'xjd-'));
    const store = createProgressStore(path.join(dir, 'progress-db.json'));

    await store.writeEntry('jxh', save(2), 'device-a', false);
    await store.writeEntry('jxh', save(4), 'device-a', false);
    expect((await store.readEntry('jxh'))?.data.unlocked).toBe(4);

    await rm(dir, { recursive: true, force: true });
  });
});
