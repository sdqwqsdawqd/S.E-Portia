import { test, expect } from '@playwright/test';
import { PNG } from 'pngjs';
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

  test('the corner of the sheet itself is folded: the page is cut there and its back lies on top', async ({ page }) => {
    await open(page);
    const sheet = page.locator('#right-page-content > article.a4-page.is-current');
    expect(await sheet.evaluate((el) => el.style.clipPath)).toMatch(/^polygon\(/);
    await expect(page.locator('#right-page-content .peel-layer .peel-flap')).toBeVisible();
    await expect(page.locator('.page-corner')).toHaveCount(0);
  });

  test('clicking the folded corner flips to the next page; the last page has no forward fold', async ({ page }) => {
    await open(page);
    const n = await total(page);
    await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').click();
    await expect(label(page)).toHaveText(`Стр. 2 из ${n}`);
    for (let i = 2; i < n; i += 1) await page.keyboard.press('ArrowRight');
    await expect(label(page)).toHaveText(`Стр. ${n} из ${n}`);
    await page.waitForTimeout(900);
    // Вперёд листать некуда — правого уголка нет; левый (назад) есть.
    await expect(page.locator('#right-page-content .peel-flap[data-corner="right"]:visible')).toHaveCount(0);
    await expect(page.locator('#right-page-content .peel-grip:not(.peel-grip-left)')).toHaveCount(0);
    await expect(page.locator('#right-page-content .peel-grip-left')).toHaveCount(1);
  });

  test('pulling the corner bends the sheet after the hand; let go early — it straightens, pull far — it turns', async ({ page }) => {
    await open(page);
    await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').scrollIntoViewIfNeeded();
    const grip = await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').boundingBox();
    const sheet = await page.locator('#right-page-content > article.a4-page.is-current').boundingBox();
    const cx = grip.x + grip.width - 6;
    const cy = grip.y + grip.height - 6;
    const flapArea = () => page.locator('#right-page-content .peel-flap').evaluate((el) => el.offsetWidth * el.offsetHeight);
    const rest = await flapArea();
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 120, cy - 140, { steps: 8 });
    expect(await flapArea()).toBeGreaterThan(rest * 4);
    await page.mouse.up();
    await page.waitForTimeout(600);
    await expect(label(page)).toHaveText(/^Стр\. 1 из/);
    expect(await flapArea()).toBeLessThan(rest * 1.5);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.2, sheet.y + sheet.height * 0.25, { steps: 12 });
    await page.mouse.up();
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
  });

  test('turning forward folds the old sheet away like paper; turning back unfolds the new one', async ({ page }) => {
    await open(page);
    await page.locator('.pager-next').click();
    await page.waitForTimeout(200);
    const turning = page.locator('.paper-turn-sheet');
    await expect(turning.locator('.peel-flap')).toHaveCount(1);
    // Под загибом видна новая страница, а не края нижних листов из снимка.
    await expect(turning.locator('.has-more')).toHaveCount(0);
    expect(await turning.locator('article.a4-page').first().evaluate((el) => el.style.clipPath)).toMatch(/^polygon\(/);
    await expect(turning).toHaveCount(0, { timeout: 3000 });
    await page.locator('.pager-prev').click();
    await page.waitForTimeout(200);
    expect(await page.locator('#right-page-content > article.a4-page.is-current').evaluate((el) => el.style.clipPath)).toMatch(/^polygon\(/);
    await expect(page.locator('.paper-turn-sheet')).toHaveCount(0, { timeout: 3000 });
    // После возврата — снова маленький загиб в покое.
    await expect(page.locator('#right-page-content .peel-layer .peel-flap')).toBeVisible();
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

  test('the next page already lies under the current one, so pulling the corner shows it, not a blank sheet', async ({ page }) => {
    await open(page);
    const nextSheet = page.locator('#right-page-content > article.a4-page.is-next');
    await expect(nextSheet).toHaveCount(1);
    const look = await nextSheet.evaluate((el) => {
      const cur = document.querySelector('#right-page-content > article.a4-page.is-current');
      return {
        visible: getComputedStyle(el).visibility,
        below: Number(getComputedStyle(el).zIndex) < Number(getComputedStyle(cur).zIndex),
        foot: el.querySelector('.a4-foot').textContent,
      };
    });
    expect(look.visible).toBe('visible');
    expect(look.below).toBe(true);
    expect(look.foot).toContain('СТР. 2');
  });

  test('flipping does not scroll the screen', async ({ page }) => {
    await open(page);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(50);
    await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').click();
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test('switching to another section does not flash the next page of the old section under the fold', async ({ page }) => {
    await open(page);
    // Первый раздел — на несколько страниц, стоим на первой; переходим во второй раздел.
    const copied = await page.evaluate(() => {
      document.querySelectorAll('.nav-list .nav-item')[1].click();
      const sheet = document.querySelector('.paper-turn-sheet');
      return { pages: sheet.querySelectorAll('article.a4-page').length, next: sheet.querySelectorAll('.is-next').length };
    });
    expect(copied).toEqual({ pages: 1, next: 0 });
  });

  test('a tooltip that sticks out past the edge of the folded sheet is not cut off', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const box = Array.from({ length: 8 }, (_, i) => `Пункт пояснения номер ${i + 1}, довольно длинный текст`).join('<br>');
    const lines = Array.from({ length: 80 }, (_, i) => `<p>Строка ${i + 1}</p>`).join('');
    await mockBackup(page, null);
    await mockSupabase(page, {
      content: {
        page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p><span class="tooltip">Слово<span class="tooltip-box tooltip-box-large">${box}</span></span> в начале строки</p>${lines}</div></div>`,
        __sections: JSON.stringify([{ id: 'page1', label: 'Раздел' }]),
      },
      revision: 2,
      updatedAt: null,
    });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    await expect(page.locator('#right-page-content .peel-flap')).toBeVisible();
    const tip = page.locator('#right-page-content > article.a4-page.is-current .tooltip').first();
    await tip.hover();
    await page.waitForTimeout(300);
    const hit = await page.evaluate(() => {
      const sheet = document.querySelector('#right-page-content > article.a4-page.is-current').getBoundingClientRect();
      const tipBox = document.querySelector('#right-page-content > article.a4-page.is-current .tooltip-box').getBoundingClientRect();
      // Точка подсказки левее края листа.
      const x = Math.max(tipBox.left + 6, 2);
      const y = tipBox.top + tipBox.height / 2;
      if (x >= sheet.left) return 'tooltip-inside';
      // Лист не ловит мышь (pointer-events: none) — на время проверки подсказка ловит; срез clip-path действует и на это.
      const boxEl = document.querySelector('#right-page-content > article.a4-page.is-current .tooltip-box');
      boxEl.style.pointerEvents = 'auto';
      const el = document.elementFromPoint(x, y);
      boxEl.style.pointerEvents = '';
      return el?.closest('.tooltip-box') ? 'visible' : 'cut';
    });
    expect(hit).toBe('visible');
  });

  test('after a flip the corner of the new page folds out smoothly, it is flat while the old sheet goes away', async ({ page }) => {
    await open(page);
    // Покадровая запись: пока уходит прежний лист — уголок ровный, потом растёт до обычного загиба.
    const frames = await page.evaluate(() => new Promise((resolve) => {
      const out = [];
      const area = () => {
        const flap = document.querySelector('#right-page-content > .peel-layer .peel-flap[data-corner="right"]');
        return flap && !flap.hidden ? Math.round(flap.offsetWidth * flap.offsetHeight) : 0;
      };
      document.querySelector('.pager-next').click();
      const t0 = performance.now();
      (function tick() {
        out.push({ turning: Boolean(document.querySelector('.paper-turn-sheet')), area: area() });
        if (performance.now() - t0 < 2500) requestAnimationFrame(tick); else resolve(out);
      })();
    }));
    const during = frames.filter((f) => f.turning).map((f) => f.area);
    const after = frames.filter((f) => !f.turning).map((f) => f.area);
    expect(during.length).toBeGreaterThan(0);
    during.forEach((v) => expect(v).toBe(0));
    const rest = after[after.length - 1];
    expect(rest).toBeGreaterThan(1000);
    // Был промежуточный размер: уголок отгибался плавно, а не появился сразу.
    expect(after.some((v) => v > 0 && v < rest)).toBe(true);
  });

  test('with animations off the corner does not follow the hand: a press just turns the page', async ({ page }) => {
    await open(page);
    await page.getByRole('switch', { name: 'Анимации' }).first().click();
    await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').scrollIntoViewIfNeeded();
    const g = await page.locator('#right-page-content .peel-grip:not(.peel-grip-left)').boundingBox();
    const area = () => page.evaluate(() => { const f = document.querySelector('#right-page-content .peel-flap'); return f.offsetWidth * f.offsetHeight; });
    // Наведение лишь сразу (без анимации) чуть увеличивает уголок; меряем после него.
    await page.mouse.move(g.x + g.width - 6, g.y + g.height - 6);
    const rest = await area();
    await page.mouse.down();
    await page.mouse.move(g.x - 150, g.y - 150, { steps: 6 });
    expect(await area()).toBe(rest);
    await page.mouse.up();
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
  });

  test('turning back by hand: the bottom-left corner is folded from page 2 on, pulling it shows the previous page and turns back', async ({ page }) => {
    await open(page);
    await expect(page.locator('#right-page-content .peel-grip-left')).toHaveCount(0);
    await page.locator('.pager-next').click();
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
    await expect(page.locator('.paper-turn-sheet')).toHaveCount(0, { timeout: 3000 });
    await page.waitForTimeout(400);
    await expect(page.locator('#right-page-content .peel-flap[data-corner="left"]')).toBeVisible();
    const grip = page.locator('#right-page-content .peel-grip-left');
    await grip.scrollIntoViewIfNeeded();
    const g = await grip.boundingBox();
    const sheet = await page.locator('#right-page-content > article.a4-page.is-current').boundingBox();
    const sx = g.x + 6;
    const sy = g.y + g.height - 6;
    // Немного потянули и отпустили — остались на странице 2; под загибом была страница 1.
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 120, sy - 120, { steps: 6 });
    await expect(page.locator('#right-page-content > article.a4-page.is-under .a4-foot')).toContainText('СТР. 1');
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
    await expect(page.locator('#right-page-content > article.a4-page.is-under')).toHaveCount(0);
    // Потянули далеко — назад на страницу 1.
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.8, sheet.y + sheet.height * 0.25, { steps: 12 });
    await page.mouse.up();
    await expect(label(page)).toHaveText(/^Стр\. 1 из/);
  });

  test('an open tooltip is drawn above the metal clip', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const box = Array.from({ length: 12 }, (_, i) => `Пункт пояснения номер ${i + 1}`).join('<br>');
    await mockBackup(page, null);
    await mockSupabase(page, {
      content: {
        page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p style="text-align: center"><span class="tooltip">Слово<span class="tooltip-box tooltip-box-large">${box}</span></span></p></div></div>`,
        __sections: JSON.stringify([{ id: 'page1', label: 'Раздел' }]),
      },
      revision: 2,
      updatedAt: null,
    });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    await page.locator('#right-page-content .tooltip').first().hover();
    await page.waitForTimeout(300);
    const spot = await page.evaluate(() => {
      const boxEl = document.querySelector('#right-page-content .tooltip-box');
      const stack = document.getElementById('paperStack').getBoundingClientRect();
      const zoom = Number(getComputedStyle(document.getElementById('paperStack')).getPropertyValue('--sheet-zoom')) || 1;
      // Середина прижимной планки зажима.
      const x = Math.round(stack.left + stack.width / 2);
      const y = Math.round(stack.top + 75 * zoom);
      const r = boxEl.getBoundingClientRect();
      return { x, y, inside: x > r.left && x < r.right && y > r.top && y < r.bottom };
    });
    expect(spot.inside).toBe(true);
    const shot = PNG.sync.read(await page.screenshot({ clip: { x: spot.x - 2, y: spot.y - 2, width: 4, height: 4 } }));
    // Тёмный фон подсказки (не латунь зажима).
    const onTop = shot.data[0] < 70 && shot.data[1] < 70 ? 'tooltip' : `clip rgb(${shot.data[0]},${shot.data[1]},${shot.data[2]})`;
    expect(onTop).toBe('tooltip');
  });

  test('a longer page lying under the current one does not stick out below it', async ({ page }) => {
    await open(page);
    // Сделаем следующую страницу длиннее текущей (как приклеенный хвост раздела).
    await page.evaluate(() => {
      const next = document.querySelector('#right-page-content > article.a4-page.is-next');
      next.classList.add('is-tall');
      next.querySelector('.a4-body').insertAdjacentHTML('beforeend', '<div style="height:400px"></div>');
    });
    await page.locator('.pager-next').click();
    await page.waitForTimeout(1200);
    await page.locator('.pager-prev').click();
    await page.waitForTimeout(1200);
    const sizes = await page.evaluate(() => {
      const cur = document.querySelector('#right-page-content > article.a4-page.is-current').getBoundingClientRect();
      const next = document.querySelector('#right-page-content > article.a4-page.is-next').getBoundingClientRect();
      return { cur: Math.round(cur.bottom), next: Math.round(next.bottom) };
    });
    expect(sizes.next).toBeLessThanOrEqual(sizes.cur + 1);
  });

  test('the sheet lies over the metal clip, and a turning sheet passes over it too', async ({ page }) => {
    await open(page);
    const spot = await page.evaluate(() => {
      const stack = document.getElementById('paperStack').getBoundingClientRect();
      const sheet = document.querySelector('#right-page-content > article.a4-page.is-current').getBoundingClientRect();
      // Нижняя часть планки зажима, там, где на неё ложится лист.
      return { x: Math.round(stack.left + stack.width / 2), y: Math.round(sheet.top + 12) };
    });
    const shot = PNG.sync.read(await page.screenshot({ clip: { x: spot.x - 2, y: spot.y - 2, width: 4, height: 4 } }));
    const [r, g, b] = shot.data;
    // Светлая бумага, а не латунь (у латуни синий заметно ниже красного).
    expect(r - b, `rgb(${r},${g},${b})`).toBeLessThan(40);
    expect(r).toBeGreaterThan(200);
    await page.locator('.pager-next').click();
    const z = await page.evaluate(() => ({
      clip: Number(getComputedStyle(document.getElementById('paperStack'), '::before').zIndex) || 0,
      turning: Number(getComputedStyle(document.querySelector('.paper-turn-sheet')).zIndex) || 0,
    }));
    expect(z.turning).toBeGreaterThan(z.clip);
  });
});
