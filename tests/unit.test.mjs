import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSpec, IntentError } from '../js/schema.js';
import { specFromRules, editFromRules } from '../js/rules.js';
import { specFromLLM, buildRequest } from '../js/llm.js';
import { nearestFree, firstFree, isFree } from '../js/grid.js';

const now = new Date('2026-12-23T12:00');
const note = { type: 'note', title: 'Not', text: 'a' };
const reply = (text, status = 200) => async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status });

test('şema dışı tanımlar reddedilir', () => {
  for (const s of [null, [], {}, { ...note, type: 'html' }, { ...note, w: 99 }, { ...note, color: 'red;x' }, { ...note, text: 5 },
    { type: 'link', title: 'x', url: 'javascript:alert(1)' }, { type: 'countdown', title: 'x', target: 'yarın' },
    { type: 'chart', title: 'x', points: [{ label: 'a', value: 'b' }] }, { type: 'clock', title: 'x', timezone: 'Mars/Base' }]) {
    assert.throws(() => validateSpec(s), IntentError, JSON.stringify(s));
  }
});
test('bilinmeyen alanlar taşınmaz', () => assert.equal('html' in validateSpec({ ...note, html: '<b>' }), false));
test('anlaşılmayan ya da eksik istek kutu uydurmaz', () => {
  for (const t of ['asdf qwer', 'hava durumu', 'grafik çiz', '32 ocak 2027 için geri sayım']) assert.throws(() => specFromRules(t, now), IntentError, t);
});
test('geçmiş gün gelecek yıla taşınır', () => assert.equal(specFromRules('5 mart geri sayım', now).target, '2027-03-05T09:00'));

test('düzenleme istenen alanı değiştirir, kalanı korur', () => {
  const c = specFromRules('Final geri sayım 15 ocak 2027', now);
  assert.deepEqual(editFromRules(c, 'geri sayıma ilerleme çubuğu ekle', now), { ...c, showProgress: true });
  assert.equal(editFromRules(c, 'başlığı Test Finali yap', now).title, 'Test Finali');
  assert.equal(editFromRules(c, 'sarı yap', now).color, 'yellow');
  assert.equal(editFromRules(c, 'büyüt', now).w, c.w + 1);
  const l = specFromRules('yapılacaklar: a, b', now);
  assert.deepEqual(editFromRules(l, 'ekle: c', now).items, ['a', 'b', 'c']);
  assert.deepEqual(editFromRules(l, 'a maddesini sil', now).items, ['b']);
  assert.equal(editFromRules(specFromRules('İstanbul hava', now), 'Samsun yap', now).city, 'Samsun');
  assert.throws(() => editFromRules(c, 'dans et', now), IntentError);
});

test('LLM isteği deterministik ve şemalı', () => {
  const r = buildRequest('saat', now);
  assert.equal(r.generationConfig.temperature, 0);
  assert.equal(r.generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
  assert.deepEqual(buildRequest('saat', now), r);
});
test('LLM: geçerli çıktı doğrulanır, bozuk çıktı ve hatalar anlaşılır mesaja döner', async () => {
  assert.equal((await specFromLLM('x', { key: 'k', fetchFn: reply(JSON.stringify(note)) })).type, 'note');
  await assert.rejects(specFromLLM('x', { key: 'k', fetchFn: reply('{bozuk') }), /bozuk/);
  await assert.rejects(specFromLLM('x', { key: 'k', fetchFn: reply('{"type":"script","title":"x"}') }), /geçersiz/);
  await assert.rejects(specFromLLM('x', { key: 'k', fetchFn: reply('', 429) }), /Kota/);
  await assert.rejects(specFromLLM('x', { key: 'k', fetchFn: async () => { throw new TypeError('net'); } }), /ulaşılamadı/);
  const hang = (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
  await assert.rejects(specFromLLM('x', { key: 'k', timeout: 20, fetchFn: hang }), /zamanında/);
});

test('yerleşim çakışmaz', () => {
  const boxes = [{ id: 1, x: 0, y: 0, w: 12, h: 2 }];
  const s = nearestFree({ x: 0, y: 0, w: 3, h: 2 }, boxes);
  assert.deepEqual(s, { x: 0, y: 2 });
  assert.deepEqual(firstFree({ w: 3, h: 2 }, [{ id: 1, x: 0, y: 0, w: 4, h: 2 }]), { x: 4, y: 0 });
  assert.ok(isFree({ ...s, w: 3, h: 2 }, boxes));
});

test('şehir adı eklerden arınır, kendisi kırpılmaz', () => {
  for (const [t, c] of [['Samsun hava durumu', 'Samsun'], ["Samsun'da hava nasıl", 'Samsun'], ['samsunda hava', 'Samsun'], ['Niğde hava', 'Niğde'], ['bugün Aydın hava durumu', 'Aydın'], ['New York hava durumu', 'New York']]) assert.equal(specFromRules(t, now).city, c, t);
});
