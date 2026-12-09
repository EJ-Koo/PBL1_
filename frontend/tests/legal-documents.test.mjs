import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const documents = JSON.parse(readFileSync(new URL('../src/lib/legal-documents.json', import.meta.url), 'utf8'));
for (const key of ['terms', 'privacy']) {
  test(`${key}: displayed document includes the complete current draft`, () => {
    const source = readFileSync(new URL(`../../docs/${key}-draft.md`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(documents[key], source);
    assert.ok(source.includes('dydtksupabase@gmail.com'));
    assert.ok(source.includes('팀 확정 필요'));
  });
}
