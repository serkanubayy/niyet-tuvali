import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { specFromRules } from '../js/rules.js';
import { specFromLLM } from '../js/llm.js';
import { validateSpec } from '../js/schema.js';

const { now, cases } = JSON.parse(await readFile(new URL('./golden.json', import.meta.url)));
const at = new Date(now);
const key = process.env.GEMINI_API_KEY;

for (const { intent, expect } of cases) {
  test(`kurallar: ${intent}`, () => {
    const spec = specFromRules(intent, at);
    assert.deepEqual(validateSpec(spec), spec);
    for (const k in expect) assert.deepEqual(spec[k], expect[k], k);
    assert.deepEqual(specFromRules(intent, at), spec, 'aynı girdi aynı çıktıyı vermeli');
  });
  // LLM'de metin alanları serbest olduğundan yalnızca şema ve type denetlenir.
  test(`gemini: ${intent}`, { skip: !key && 'GEMINI_API_KEY yok' }, async () => {
    assert.equal((await specFromLLM(intent, { key, now: at })).type, expect.type);
  });
}
