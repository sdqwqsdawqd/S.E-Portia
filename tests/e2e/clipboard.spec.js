import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const lines = (n) => Array.from({ length: n }, (_, i) => `<p>Строка ${i + 1}. Текст устава для проверки планшета.</p>`).join('');
const SECTIONS = [{ id: 'page1', label: 'Длинный' }, { id: 'page2', label: 'Короткий' }];
const CHARTER = {
  content: {
    page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines(90)}</div></div>`,
    page2: '<div class="content-block"><h2 class="block-title">Один</h2><div class="block-text"><p>Мало текста</p></div></div>',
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

const total = (page) => page.locator('#right-page-content > article.a4-page').count();
const label = (page) => page.locator('.pager-label');

test.describe('документ на планшете', () => {
  test('the sheet lies on a board under a metal clip, with the next sheets peeking out below', async ({ page }) => {
    await open(page);
    const board = await page.locator('#paperStack').evaluate((el) => ({
      bg: getComputedStyle(el).backgroundImage,
      clip: getComputedStyle(el, '::before').backgroundImage,
    }));
    expect(board.bg).not.toBe('none');
    expect(board.clip).toContain('clip.svg');
    await expect(page.locator('#right-page-content')).toHaveClass(/has-more/);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('#right-page-content')).not.toHaveClass(/has-more/);
  });

  test('a folded corner flips to the next page; there is none on the last page', async ({ page }) => {
    await open(page);
    const n = await total(page);
    const corner = page.locator('#right-page-content > article.a4-page.is-current .page-corner');
    await expect(corner).toHaveCount(1);
    await corner.click();
    await expect(label(page)).toHaveText(`Стр. 2 из ${n}`);
    for (let i = 2; i < n; i += 1) await page.keyboard.press('ArrowRight');
    await expect(label(page)).toHaveText(`Стр. ${n} из ${n}`);
    await expect(page.locator('#right-page-content > article.a4-page.is-current .page-corner')).toHaveCount(0);
  });

  test('the page lifts by the corner and goes up when flipping forward, comes back down when flipping back', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Следующая страница' }).click();
    const up = await page.locator('.paper-turn-sheet').evaluate((el) => getComputedStyle(el).animationName);
    expect(up).toBe('page-lift');
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Предыдущая страница' }).click();
    const back = await page.locator('#right-page-content > article.a4-page.is-current').evaluate((el) => getComputedStyle(el).animationName);
    expect(back).toBe('page-return');
  });

  test('the page buttons are quiet: not stuck over the text, the button at the end fades away', async ({ page }) => {
    await open(page);
    const look = await page.locator('.pager').evaluate((el) => ({ position: getComputedStyle(el).position, bg: getComputedStyle(el).backgroundColor }));
    expect(look.position).not.toBe('sticky');
    expect(look.bg).toBe('rgba(0, 0, 0, 0)');
    const prev = page.locator('.pager-prev');
    await expect(prev).toBeDisabled();
    await expect.poll(() => prev.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    // Под планшетом, а не поверх листа.
    const pagerTop = (await page.locator('.pager').boundingBox()).y;
    const boardBottom = await page.locator('#paperStack').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(pagerTop).toBeGreaterThanOrEqual(boardBottom - 1);
  });
});
