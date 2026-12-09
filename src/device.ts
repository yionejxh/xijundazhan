const DEVICE_KEY = 'microbe-defense-device-id';
let cached: string | null = null;

function createId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// 设备唯一标识：进度数据库用它判断某个用户名是否属于本机。
// catch 掉隐私模式下的存储异常，失败时退回内存内的临时 ID。
export function deviceId(): string {
  if (cached) return cached;
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored) {
      cached = stored;
      return stored;
    }
  } catch { /* 隐私模式 */ }
  cached = createId();
  try {
    localStorage.setItem(DEVICE_KEY, cached);
  } catch { /* 隐私模式 */ }
  return cached;
}

// 设备短码：只用于界面展示，方便玩家确认"这个名字挂在哪台设备上"。
export function deviceTag(): string {
  return deviceId().replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
}
