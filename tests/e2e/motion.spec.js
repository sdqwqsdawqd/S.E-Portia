import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const lines = (n) => Array.from({ length: n }, (_, i) => `<p>Строка ${i + 1}. Текст устава для проверки анимаций.</p>`).join('');
const SECTIONS = [{ id: 'page1', label: 'Длинный' }, { id: 'page2', label: 'Второй' }];
const CHARTER = {
  content: {
    page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines(90)}</div></div>`,
    page2: '<div class="content-block"><h2 class="block-title">Второй</h2><div class="block-text"><p>Текст</p></div></div>',
    __sections: JSON.stringify(SECTIONS),
  },
  revision: 2,
  updatedAt: null,
};

async function open(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

test('the «Анимации» switch turns off flipping, the string and the boot screen, and is remembered', async ({ page }) => {
  await open(page);
  const toggle = page.getByRole('switch', { name: 'Анимации' }).first();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  // Перелистывание без анимации: снимка-«листа» нет.
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('.paper-turn-sheet')).toHaveCount(0);
  // Струна не дрожит.
  const path = page.locator('.nav-list svg.string-nav path').first();
  const rest = await path.getAttribute('d');
  await page.locator('.nav-list .nav-item').nth(1).click();
  await page.waitForTimeout(40);
  expect(await path.getAttribute('d')).toBe(rest);
  // После перезагрузки (новая вкладка — заставка была бы полной) выбор сохранён, заставка тихая.
  const second = await page.context().newPage();
  await mockBackup(second, null);
  await mockSupabase(second, CHARTER);
  await second.goto('./', { waitUntil: 'commit' });
  await expect(second.locator('.boot-screen')).toHaveAttribute('data-mode', 'quiet');
  await expect(second.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(second.getByRole('switch', { name: 'Анимации' }).first()).toHaveAttribute('aria-checked', 'false');
});

test('animations are on by default: flipping shows the turning sheet', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('.paper-turn-sheet')).toHaveCount(1);
});
