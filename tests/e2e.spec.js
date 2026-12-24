import { test, expect } from '@playwright/test';

const login = async (page, name = 'deneme') => { await page.getByLabel('Kullanıcı adı').fill(name); await page.getByLabel('Parola').fill('test-1234'); await page.getByRole('button', { name: 'Tuvali aç' }).click(); await expect(page.locator('#app')).toBeVisible(); };
const ask = async (page, text) => { await page.getByLabel('İsteğin').fill(text); await page.getByRole('button', { name: 'Gönder' }).click(); };
const add = async (page, text) => { await ask(page, text); await page.getByRole('button', { name: 'Evet' }).click(); };
const pos = (l) => l.evaluate((n) => ['--x', '--y', '--w', '--h'].map((k) => +n.style.getPropertyValue(k)));
const dragBy = async (page, l, dx, dy) => { const b = await l.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up(); };

test.beforeEach(async ({ page }) => {
  await page.route('**/geocoding-api.open-meteo.com/**', (r) => r.fulfill({ json: { results: [{ latitude: 41, longitude: 29 }] } }));
  await page.route('**/api.open-meteo.com/**', (r) => r.fulfill({ json: { current: { temperature_2m: 9.4, weather_code: 3, wind_speed_10m: 12 } } }));
  await page.clock.setFixedTime(new Date('2026-12-23T12:00:00+03:00'));
  await page.goto('/');
});

test('Z1-Z7: girişten kalıcılığa tam akış', async ({ page }) => {
  await login(page);
  const boxes = page.locator('.box');
  await expect(boxes).toHaveCount(0);
  await expect(page.getByText('Tuvalin boş.')).toBeVisible();

  await ask(page, 'Final sınavıma geri sayım koy: 15 Ocak 2027 09:00');
  await expect(page.getByText('Saklayayım mı?')).toBeVisible();
  await page.getByRole('button', { name: 'Hayır' }).click();
  await expect(boxes).toHaveCount(0);

  await add(page, 'Final sınavıma geri sayım koy: 15 Ocak 2027 09:00');
  await add(page, 'Yapılacaklar: rapor yaz, test et');
  await add(page, 'İstanbul hava durumu');
  await expect(boxes).toHaveCount(3);
  await expect(page.locator('[data-type=weather]')).toContainText('9°');

  const cd = page.locator('[data-type=countdown]');
  const col = (await page.locator('#canvas').boundingBox()).width / 12;
  await dragBy(page, cd.locator('.grip'), col * 2, 84 * 4);
  expect(await pos(cd)).toEqual([2, 4, 4, 2]);
  await dragBy(page, cd.locator('.resize'), col * 2, 84);
  expect(await pos(cd)).toEqual([2, 4, 6, 3]);

  await cd.hover(); await cd.getByRole('button', { name: /değiştir/ }).click();
  await ask(page, 'geri sayıma ilerleme çubuğu ekle');
  await expect(cd.locator('progress')).toBeVisible();

  await page.getByRole('checkbox', { name: 'rapor yaz' }).check();
  const w = page.locator('[data-type=weather]');
  await w.hover(); await w.getByRole('button', { name: /sil/ }).click();
  await expect(boxes).toHaveCount(2);

  await page.reload();
  await expect(boxes).toHaveCount(2);
  expect(await pos(cd)).toEqual([2, 4, 6, 3]);
  await expect(cd.locator('progress')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'rapor yaz' })).toBeChecked();

  await page.getByRole('button', { name: 'Çıkış' }).click();
  await login(page, 'baskasi');
  await expect(boxes).toHaveCount(0);
  await page.getByRole('button', { name: 'Çıkış' }).click();
  await login(page);
  await expect(boxes).toHaveCount(2);
});

test('yanlış parola tuvali açmaz', async ({ page }) => {
  await login(page); await page.getByRole('button', { name: 'Çıkış' }).click();
  await page.getByLabel('Kullanıcı adı').fill('deneme'); await page.getByLabel('Parola').fill('baska-parola'); await page.getByRole('button', { name: 'Tuvali aç' }).click();
  await expect(page.locator('#login-error')).toContainText('eşleşmiyor');
  await expect(page.locator('#app')).toBeHidden();
});

test('Z9: Gemini hatası ve bozuk çıktı sayfayı çökertmez, yerel motor devreye alınabilir', async ({ page }) => {
  let mode = 'fail';
  await page.route('**/generativelanguage.googleapis.com/**', (r) => mode === 'fail' ? r.fulfill({ status: 500, body: '' })
    : r.fulfill({ json: { candidates: [{ content: { parts: [{ text: mode === 'evil' ? '{"type":"html","title":"<img src=x onerror=alert(1)>"}' : JSON.stringify({ type: 'note', title: '<b>x</b>', text: '<img src=x onerror=alert(1)>' }) }] } }] } }));
  await login(page);
  await page.getByRole('button', { name: /Motor/ }).click();
  await page.getByLabel('Gemini API anahtarı').fill('sahte-test-degeri');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await ask(page, 'New York saati');
  await expect(page.locator('#message')).toContainText('500');
  await page.getByRole('button', { name: 'Yerel motorla dene' }).click();
  await page.getByRole('button', { name: 'Evet' }).click();
  await expect(page.locator('.box')).toHaveCount(1);
  mode = 'evil'; await ask(page, 'x');
  await expect(page.locator('#message')).toContainText('geçersiz');
  mode = 'text'; await add(page, 'x');
  await expect(page.locator('[data-type=note]')).toContainText('<img src=x');
  await expect(page.locator('.box img')).toHaveCount(0);
});

test('bozuk kayıt tuvali kilitlemez', async ({ page }) => {
  await login(page); await add(page, 'Not: sağlam');
  await page.evaluate(() => { const k = 'niyet:boxes:deneme'; const b = JSON.parse(localStorage[k]); b.push({ id: 'x', spec: { type: 'yok' } }); localStorage[k] = JSON.stringify(b); });
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(1);
  await expect(page.locator('#message')).toContainText('atlandı');
});

test('klavye ve mobil', async ({ page }) => {
  await login(page); await add(page, 'Not: taşı beni');
  const n = page.locator('.box'); await n.locator('.grip').focus();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
  expect(await pos(n)).toEqual([1, 0, 3, 3]);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('ekran görüntüsü: boş ve dolu tuval', async ({ page }) => {
  await login(page, 'serkan');
  await expect(page).toHaveScreenshot('bos-tuval.png', { maxDiffPixelRatio: 0.01 });
  for (const t of ['Final sınavıma geri sayım koy: 15 Ocak 2027 09:00', 'Sarı yapılacaklar: raporu yaz, testleri çalıştır, videoyu yükle', 'İstanbul hava durumu', 'Çalışma saatleri grafiği: Pzt 3, Sal 5, Çar 2, Per 6', 'Su sayacı hedef 8', 'Mavi not: kütüphane kitabını iade et']) await add(page, t);
  await page.locator('#message').evaluate((n) => { n.hidden = true; });
  await page.mouse.move(5, 795);
  await expect(page).toHaveScreenshot('dolu-tuval.png', { maxDiffPixelRatio: 0.01 });
});

test('yavaş bağlantıda erken tıklama girişi boşa düşürmez', async ({ page }) => {
  await page.route('**/js/app.js', async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('button', { name: 'Tuvali aç' })).toBeDisabled();
  await login(page);
});
