import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnswer, countWords, gradeTest, estimateLevel, assessWriting, validateDataset, rebuildAttemptDetails, loadSection } from '../dist/js/engine.js';

const fixture = () => ({
  schemaVersion: 1,
  section: 'reading',
  tests: [{
    id: 'test-1', title: 'A city garden', description: 'An original practice text.',
    level: 'B1', category: 'Environment', tags: ['garden'], durationMinutes: 10,
    questionTypes: ['mcq', 'gap', 'tfng'], instructions: 'Read and answer.',
    passage: ['The garden has solar lights. The centre opens at nine.'], glossary: [],
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'What lights are used?', options: [{ id: 'a', label: 'Solar' }, { id: 'b', label: 'Gas' }], answers: ['a'], explanation: 'The passage says solar.', points: 2 },
      { id: 'q2', type: 'gap', prompt: 'The centre opens at ___.', answers: ['nine', '9'], explanation: 'It opens at nine.', points: 1 },
      { id: 'q3', type: 'tfng', prompt: 'The building is red.', answers: ['not-given'], explanation: 'No colour is mentioned.', points: 1 },
    ],
  }],
});

test('normalization handles whitespace, Unicode and quoted answers without fuzzy matches', () => {
  assert.equal(normalizeAnswer('  “Solar   ENERGY”  '), 'solar energy');
  assert.equal(normalizeAnswer('learner’s'), "learner's");
  assert.equal(normalizeAnswer('ＮＩＮＥ'), 'nine');
  assert.equal(normalizeAnswer({ answer: 'nine' }), '');
  assert.notEqual(normalizeAnswer('nine o’clock'), normalizeAnswer('nine'));
});

test('word counter treats contractions and hyphenated words consistently', () => {
  assert.equal(countWords("We don't need a well-known name: 24 people came."), 9);
  assert.equal(countWords('   \n\n'), 0);
  assert.equal(countWords('English, русский, o‘qish'), 3);
});

test('grading never awards unanswered items, supports explicit aliases and weighted points', () => {
  const current = fixture().tests[0];
  const result = gradeTest(current, { q1: 'A', q2: ' 9 ' });
  assert.equal(result.correct, 2);
  assert.equal(result.total, 3);
  assert.equal(result.earned, 3);
  assert.equal(result.maxPoints, 4);
  assert.equal(result.percent, 75);
  assert.equal(result.items[2].correct, false);
  assert.equal(gradeTest(current, {}).percent, 0);
  assert.equal(gradeTest(current, { q2: 'nine people' }).percent, 0);
  assert.equal(gradeTest({ questions: [{ id: 'x', answers: [''] }] }, { x: '' }).percent, 0);
});

test('answer objects cannot accidentally inherit a correct response', () => {
  const answers = Object.create({ q1: 'a', q2: '9', q3: 'not-given' });
  assert.equal(gradeTest(fixture().tests[0], answers).correct, 0);
});

test('internal level bands are explicit and never exceed the task ceiling', () => {
  assert.equal(estimateLevel(19).level, null);
  assert.equal(estimateLevel(NaN).level, null);
  for (const [score, level] of [[20, 'A1'], [40, 'A2'], [55, 'B1'], [70, 'B2'], [85, 'C1'], [95, 'C2']]) {
    assert.equal(estimateLevel(score).level, level);
  }
  assert.equal(estimateLevel(100, 'B1').level, 'B1');
  assert.equal(estimateLevel(100, 'B1').approximate, true);
});

test('empty, repeated and non-English Writing cannot receive a high score', () => {
  const task = { minimumWords: 150, maximumWords: 220, level: 'B2', keywords: ['education'] };
  const empty = assessWriting('', task);
  assert.equal(empty.percent, 0);
  assert.equal(empty.level.level, null);
  const repeated = assessWriting('Innovation '.repeat(200), task);
  assert.ok(repeated.percent <= 20);
  const foreign = assessWriting('Это связный русский текст о школе. '.repeat(40), task);
  assert.ok(foreign.percent <= 25);
  const numbers = assessWriting('1 2 3 4 5 6 7 8 9 10 '.repeat(20), task);
  assert.ok(numbers.percent <= 25);
  const repeatedPhrases = assessWriting('However, I believe that education can provide useful opportunities for young people in our local community.\n\n'.repeat(15), task);
  assert.ok(repeatedPhrases.percent <= 35);
  for (const result of [empty, repeated, foreign, numbers, repeatedPhrases]) {
    assert.equal(result.criteria.reduce((sum, criterion) => sum + criterion.score, 0), result.percent);
    assert.ok(result.criteria.every(criterion => criterion.score >= 0 && criterion.score <= 25));
    assert.ok(result.limitations.includes('не понимает смысл'));
  }
});

test('Writing reports specific feedback and a capped approximate level', () => {
  const essay = `In my opinion, education should help people understand their local community. A school garden offers students a chance to work together and observe natural changes. It also gives them a reason to spend time outside after a busy morning in the classroom.\n\nHowever, a garden needs careful planning. Teachers should decide who will look after it during the holidays, because plants need regular attention. For example, families could take turns watering the vegetables. This would make the project more sustainable without creating too much work for one person.\n\nIn addition, students could keep a simple diary and compare their observations every week. They would practise writing while learning about science. In conclusion, I believe that a small garden is a useful addition to a school. It is not a replacement for lessons, but it can connect those lessons to everyday experience and help children become more responsible.`;
  const result = assessWriting(essay, { minimumWords: 140, maximumWords: 190, level: 'B1', keywords: ['education', 'school', 'garden'] });
  assert.ok(result.percent > 60);
  assert.ok(result.strengths.length >= 2);
  assert.equal(result.level.level, 'B1');
  assert.equal(result.criteria.length, 4);
  assert.equal(result.criteria.reduce((sum, criterion) => sum + criterion.score, 0), result.percent);
});

test('dataset validation accepts a deliberately empty collection', () => {
  assert.deepEqual(validateDataset({ schemaVersion: 1, section: 'reading', tests: [] }, 'reading'), []);
  assert.equal(validateDataset(fixture(), 'reading').length, 1);
});

test('dataset validation rejects duplicated IDs and dangling option answers', () => {
  const duplicate = fixture();
  duplicate.tests.push(structuredClone(duplicate.tests[0]));
  assert.throws(() => validateDataset(duplicate, 'reading'), /повторяется/);
  const dangling = fixture();
  dangling.tests[0].questions[0].answers = ['missing'];
  assert.throws(() => validateDataset(dangling, 'reading'), /options/);
  const invalidType = fixture();
  invalidType.tests[0].questions[0].type = 'raw-html';
  assert.throws(() => validateDataset(invalidType, 'reading'), /допустимы/);
  const invalidDuration = fixture();
  invalidDuration.tests[0].durationMinutes = -5;
  assert.throws(() => validateDataset(invalidDuration, 'reading'), /durationMinutes/);
  const reservedId = fixture();
  reservedId.tests[0].questions[0].id = '__proto__';
  assert.throws(() => validateDataset(reservedId, 'reading'), /идентификатор до 100/);
  const overlongId = fixture();
  overlongId.tests[0].id = 'x'.repeat(101);
  assert.throws(() => validateDataset(overlongId, 'reading'), /идентификатор до 100/);
});

test('archived detail rebuilding ignores forged HTML and recomputes stored scores', () => {
  const sample = fixture().tests[0];
  const attempt = {
    section: 'reading', testId: sample.id, testSnapshot: sample,
    answers: { q1: 'a', q2: '9' }, percent: 100,
    result: { correct: '<img src=x onerror=alert(1)>', total: 'fake', percent: 100, items: null },
  };
  const rebuilt = rebuildAttemptDetails(attempt);
  assert.equal(rebuilt.percent, 75);
  assert.equal(rebuilt.result.correct, 2);
  assert.equal(rebuilt.result.total, 3);
  assert.equal(rebuilt.result.items.length, 3);
  assert.ok(!JSON.stringify(rebuilt.result).includes('<img'));
  const withoutSnapshot = { ...attempt };
  delete withoutSnapshot.testSnapshot;
  assert.equal(rebuildAttemptDetails(withoutSnapshot, sample).percent, 75);
});

test('archived detail rebuilding rejects malformed snapshots and missing or unsafe answers', () => {
  const sample = fixture().tests[0];
  const base = { section: 'reading', testId: sample.id, testSnapshot: sample, answers: {} };
  assert.throws(() => rebuildAttemptDetails({ ...base, testSnapshot: { ...sample, questions: null } }), /Разбор недоступен.*неверную структуру/);
  assert.throws(() => rebuildAttemptDetails({ ...base, testSnapshot: undefined, answers: undefined }, sample), /нет исходных ответов/);
  assert.throws(() => rebuildAttemptDetails({ ...base, answers: { q1: { html: 'bad' } } }), /короткими строками/);
  assert.throws(() => rebuildAttemptDetails({ ...base, answers: JSON.parse('{"__proto__":"a"}') }), /неизвестным вопросом/);
  assert.throws(() => rebuildAttemptDetails({ ...base, testId: 'different' }), /идентификатор/);
});

test('loader reports HTTP, blank and malformed JSON instead of silently fabricating data', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('', { status: 404 });
    await assert.rejects(loadSection('reading'), /HTTP 404/);
    globalThis.fetch = async () => new Response('   ');
    await assert.rejects(loadSection('reading'), /пуст/);
    globalThis.fetch = async () => new Response('<html>not JSON</html>');
    await assert.rejects(loadSection('reading'), /некорректный JSON/);
    globalThis.fetch = async () => new Response(JSON.stringify(fixture()));
    assert.equal((await loadSection('reading')).length, 1);
    await assert.rejects(loadSection('../private'), /Неизвестный/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('file protocol receives an actionable local server instruction', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { protocol: 'file:' } });
  try {
    await assert.rejects(loadSection('vocabulary'), /python -m http.server 8000/);
  } finally {
    if (original) Object.defineProperty(globalThis, 'location', original);
    else delete globalThis.location;
  }
});
