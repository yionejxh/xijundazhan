import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const dir = 'E:/WorkSpace_E/mytest/shots';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', error => errors.push(`PAGEERROR ${error.message}`));

await page.goto('http://127.0.0.1:5173/xjdz/?progress=244', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.screenshot({ path: `${dir}/01-start.png` });

await page.getByRole('button', { name: '选择关卡' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: '章节目录' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${dir}/02-chapters.png` });

await page.getByRole('button', { name: /紫潮来袭/ }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${dir}/03-levels-ch2.png` });

await page.getByRole('button', { name: /窄门突击/ }).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${dir}/04-game.png` });
const hud = await page.locator('#level-name').textContent();
const status = await page.locator('#status-text').textContent();
console.log('HUD:', hud, '|', status);

// 进入第一关，确认教学与拖拽仍可用。用全新上下文避免读到已推进的存档。
const fresh = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const first = await fresh.newPage();
first.on('pageerror', error => errors.push(`STAGE1 ${error.message}`));
await first.goto('http://127.0.0.1:5173/xjdz/', { waitUntil: 'networkidle' });
await first.waitForTimeout(500);
await first.getByRole('button', { name: /PLAY GAME|继续战役|开始游戏/ }).click();
await first.waitForTimeout(800);
await first.screenshot({ path: `${dir}/05-stage1.png` });
console.log('STAGE1 HUD:', await first.locator('#level-name').textContent());
await fresh.close();

// 手机竖屏：应回退为虚拟横屏，并先给出横屏提示。
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
mobile.on('pageerror', error => errors.push(`MOBILE ${error.message}`));
await mobile.goto('http://127.0.0.1:5173/xjdz/?progress=244', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(700);
await mobile.screenshot({ path: `${dir}/06-mobile-start.png` });
await mobile.waitForTimeout(2600);
await mobile.getByRole('button', { name: '选择关卡' }).click();
await mobile.waitForTimeout(400);
await mobile.screenshot({ path: `${dir}/07-mobile-chapters.png` });

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
