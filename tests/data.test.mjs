// These checks run against the actual JSON, so new content is checked as well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateDataset, gradeTest, countWords } from '../dist/js/engine.js';

const sections = ['reading', 'listening', 'writing', 'vocabulary'];
const datasets = Object.fromEntries(await Promise.all(sections.map(async section => {
  const raw = await readFile(new URL(`../dist/data/${section}.json`, import.meta.url), 'utf8');
  return [section, JSON.parse(raw)];
})));

test('all shipped datasets obey the schema and test IDs are globally unique', () => {
  const ids = new Set();
  for (const section of sections) {
    const entries = validateDataset(datasets[section], section);
    for (const entry of entries) {
      if (section !== 'vocabulary') {
        assert.ok(!ids.has(entry.id), `Duplicate test id across sections: ${entry.id}`);
        ids.add(entry.id);
      }
    }
  }
});

test('every objective test gives full points for its declared answer key', () => {
  for (const section of ['reading', 'listening']) {
    for (const item of datasets[section].tests) {
      const answers = Object.fromEntries(item.questions.map(question => [question.id, question.answers[0]]));
      assert.equal(gradeTest(item, answers).percent, 100, item.id);
      assert.equal(gradeTest(item, {}).percent, 0, item.id);
    }
  }
});

test('glossary references exist and sample Writing fits the stated word range', () => {
  const words = new Set(datasets.vocabulary.words.map(word => word.id));
  for (const item of datasets.reading.tests) {
    for (const id of item.glossary ?? []) assert.ok(words.has(id), `Missing glossary word ${id}`);
  }
  for (const item of datasets.writing.tests) {
    const count = countWords(item.sampleAnswer);
    assert.ok(count >= item.minimumWords && count <= item.maximumWords, `${item.id}: ${count} words`);
  }
});
