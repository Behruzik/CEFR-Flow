import test from 'node:test';
import assert from 'node:assert/strict';
import { FlowStore, STORAGE_KEY, localDateKey, getStreak } from '../dist/js/store.js';

class MemoryStorage {
  constructor() { this.items = new Map(); this.fail = false; }
  getItem(key) { return this.items.get(key) ?? null; }
  setItem(key, value) {
    if (this.fail) throw new Error('QuotaExceededError');
    this.items.set(key, String(value));
  }
}

const profile = (store, name = 'Learner') => store.createProfile({ name, target: 'B2', avatar: 'mint', dailyGoal: 20 });
const attempt = (id, percent = 80, extra = {}) => ({
  id, testId: 'reading-demo', section: 'reading', percent,
  completedAt: new Date(2026, 11, 10, 12).toISOString(), ...extra,
});
const word = (id = 'word-one', value = 'resilient') => ({ id, word: value, ru: 'стойкий', uz: 'bardoshli' });

test('profiles persist independently and a local login restores the right history', () => {
  const storage = new MemoryStorage();
  const store = new FlowStore(storage);
  const first = profile(store, 'First');
  store.addAttempt(attempt('one'));
  store.addSeconds(90, new Date(2026, 11, 10, 12));
  const second = profile(store, 'Second');
  assert.equal(store.stats.totalTests, 0);
  store.addAttempt(attempt('two', 50, { section: 'listening' }));
  const reopened = new FlowStore(storage);
  assert.equal(reopened.profile.id, second.id);
  reopened.login(first.id);
  assert.deepEqual(reopened.data.attempts.map(item => item.id), ['one']);
  assert.equal(reopened.data.activity['2026-12-10'], 90);
  reopened.logout();
  assert.equal(reopened.profile, null);
  assert.equal(reopened.data.attempts.length, 0);
});

test('guest work survives profile creation and is only migrated once', () => {
  const store = new FlowStore(new MemoryStorage());
  store.addAttempt(attempt('guest-attempt'));
  store.saveWord(word());
  store.saveDraft('writing-one', { text: 'A draft', mode: 'practice' });
  store.addSeconds(45, new Date(2026, 11, 10, 12));
  profile(store);
  assert.equal(store.data.attempts.length, 1);
  assert.equal(store.data.savedWords.length, 1);
  assert.equal(store.data.drafts['writing-one'].text, 'A draft');
  assert.equal(store.data.activity['2026-12-10'], 45);
  profile(store, 'Another learner');
  assert.equal(store.data.attempts.length, 0);
  assert.equal(store.data.savedWords.length, 0);
});

test('idempotent submissions and normalized dictionary words avoid duplicates', () => {
  const store = new FlowStore(new MemoryStorage());
  profile(store);
  assert.equal(store.addAttempt(attempt('a')), true);
  assert.equal(store.addAttempt(attempt('a', 20)), false);
  assert.equal(store.data.attempts.length, 1);
  assert.equal(store.data.attempts[0].percent, 80);
  assert.equal(store.saveWord(word()), true);
  assert.equal(store.saveWord(word('another-id', '  RESILIENT  ')), false);
  assert.equal(store.saveWord(word('word-one', 'innovative')), true);
  assert.equal(new Set(store.data.savedWords.map(item => item.id)).size, 2);
  assert.equal(store.removeWord('word-one'), true);
  assert.equal(store.data.savedWords[0].word, 'innovative');
});

test('sequential writes from two tabs retain each other’s progress', () => {
  const storage = new MemoryStorage();
  const first = new FlowStore(storage);
  profile(first);
  const second = new FlowStore(storage);
  first.addSeconds(10, new Date(2026, 11, 10));
  second.addAttempt(attempt('second-tab'));
  first.saveWord(word());
  second.addSeconds(15, new Date(2026, 11, 10));
  first.refresh();
  assert.equal(first.data.activity['2026-12-10'], 25);
  assert.equal(first.data.attempts.length, 1);
  assert.equal(first.data.savedWords.length, 1);
});

test('a profile switch in another tab cannot misattribute the previous tab’s work', () => {
  const storage = new MemoryStorage();
  const first = new FlowStore(storage);
  const one = profile(first, 'One');
  const two = profile(first, 'Two');
  first.login(one.id);
  const second = new FlowStore(storage);
  second.login(two.id);
  first.addAttempt(attempt('for-one'));
  assert.equal(first.state.users[one.id].attempts.length, 1);
  assert.equal(first.state.users[two.id].attempts.length, 0);
});

test('an explicit owner binds flush, submission and draft cleanup across another tab’s login', () => {
  const storage = new MemoryStorage();
  const first = new FlowStore(storage);
  const one = profile(first, 'One');
  const two = profile(first, 'Two');
  first.login(one.id);
  first.saveDraft('reading-demo', { id: 'owner-bound', answers: { q1: 'a' } }, one.id);
  const otherTab = new FlowStore(storage);
  otherTab.login(two.id);
  first.addSeconds(12, new Date(2026, 11, 10, 12), one.id);
  assert.equal(first.profile.id, two.id, 'Refresh can observe the new active profile');
  first.addAttempt(attempt('owner-bound'), one.id);
  first.clearDraft('reading-demo', one.id);
  assert.equal(first.state.users[one.id].activity['2026-12-10'], 12);
  assert.equal(first.state.users[one.id].attempts.length, 1);
  assert.equal(first.state.users[one.id].drafts['reading-demo'], undefined);
  assert.equal(first.state.users[two.id].attempts.length, 0);
  assert.deepEqual(first.state.users[two.id].activity, {});
  first.addAttempt(attempt('guest-only'), null);
  assert.equal(first.state.users[two.id].attempts.length, 0, 'Explicit null never writes to the active profile');
  assert.throws(() => first.addAttempt(attempt('missing'), 'missing-profile'), /не найден/);
});

test('a delayed autosave from another tab cannot resurrect a completed session', () => {
  const storage = new MemoryStorage();
  const first = new FlowStore(storage);
  profile(first);
  const draft = { id: 'shared-session', testId: 'reading-demo', answers: { q1: 'a' } };
  first.saveDraft('reading-demo', draft);
  const second = new FlowStore(storage);
  first.addAttempt(attempt('shared-session'));
  first.clearDraft('reading-demo');
  assert.equal(second.saveDraft('reading-demo', draft), false);
  assert.equal(second.data.drafts['reading-demo'], undefined);
  assert.equal(new FlowStore(storage).data.attempts.length, 1);
});

test('backups restore only the selected profile’s progress', () => {
  const store = new FlowStore(new MemoryStorage());
  const first = profile(store, 'One');
  store.addAttempt(attempt('restored-attempt'));
  store.saveWord(word());
  const backup = store.exportData();
  const second = profile(store, 'Two');
  store.addAttempt(attempt('will-be-replaced'));
  const result = store.importData(backup);
  assert.equal(store.profile.id, second.id);
  assert.equal(store.profile.name, 'Two');
  assert.deepEqual(store.data.attempts.map(item => item.id), ['restored-attempt']);
  assert.equal(store.state.users[first.id].attempts.length, 1);
  assert.equal(result.attempts, 1);
  assert.equal(result.savedWords, 1);
});

test('a malformed or hostile backup never partially replaces existing data', () => {
  const store = new FlowStore(new MemoryStorage());
  profile(store);
  store.addAttempt(attempt('keep-me'));
  const original = JSON.stringify(store.data);
  const invalid = JSON.parse(store.exportData());
  invalid.data.activity['2026-02-30'] = 100;
  assert.throws(() => store.importData(JSON.stringify(invalid)), /Некорректная дата/);
  assert.equal(JSON.stringify(store.data), original);
  const hostile = store.exportData().replace('"drafts": {}', '"drafts": {"__proto__":{"polluted":true}}');
  assert.throws(() => store.importData(hostile), /черновик/);
  assert.equal({}.polluted, undefined);
  assert.equal(JSON.stringify(store.data), original);
  assert.throws(() => store.importData('{broken'), /JSON/);
  assert.throws(() => store.importData('{"format":"other","version":1}'), /поддерживаемая/);
});

test('quota failures keep new work in memory and exportable without stale refresh', () => {
  const storage = new MemoryStorage();
  const store = new FlowStore(storage);
  profile(store);
  storage.fail = true;
  store.addAttempt(attempt('unsaved'));
  assert.match(store.error, /Экспортируйте/);
  store.refresh();
  store.saveWord(word());
  assert.equal(store.data.attempts.length, 1);
  assert.equal(JSON.parse(store.exportData()).data.savedWords.length, 1);
  storage.fail = false;
  assert.equal(store.save(), true);
  assert.equal(store.error, '');
  assert.equal(new FlowStore(storage).data.attempts[0].id, 'unsaved');
});

test('corrupt storage or blocked access does not break the current session', () => {
  const storage = new MemoryStorage();
  storage.setItem(STORAGE_KEY, '{corrupt');
  const corrupt = new FlowStore(storage);
  assert.equal(corrupt.profile, null);
  assert.match(corrupt.error, /прочитать/);
  const unavailable = new FlowStore({
    getItem() { throw new Error('Denied'); },
    setItem() { throw new Error('Denied'); },
  });
  profile(unavailable);
  unavailable.addAttempt(attempt('in-memory'));
  assert.equal(unavailable.data.attempts.length, 1);
  assert.match(unavailable.error, /Не удалось сохранить/);
});

test('statistics use attempts, latest dates and a seven-day window without fake study time', () => {
  const store = new FlowStore(new MemoryStorage());
  profile(store);
  store.addAttempt(attempt('new', 100, { completedAt: new Date(2026, 11, 10, 12).toISOString() }));
  store.addAttempt(attempt('old', 60, { completedAt: new Date(2026, 11, 8, 12).toISOString() }));
  store.addAttempt(attempt('listen', 50, { section: 'listening' }));
  store.addSeconds(60, new Date(2026, 11, 9, 12));
  store.addSeconds(120, new Date(2026, 11, 4, 12));
  store.addSeconds(600, new Date(2026, 11, 3, 12));
  const stats = store.getStats(new Date(2026, 11, 10, 15));
  assert.equal(stats.totalTests, 3);
  assert.equal(stats.uniqueTests, 1);
  assert.equal(stats.averagePercent, 70);
  assert.equal(stats.sections.reading.averagePercent, 80);
  assert.equal(stats.sections.reading.latest.id, 'new');
  assert.equal(stats.sections.writing.averagePercent, null);
  assert.equal(stats.week.length, 7);
  assert.equal(stats.weekSeconds, 180);
  assert.equal(stats.todaySeconds, 0);
  assert.equal(stats.streak, 3);
});

test('streak retains yesterday, crosses a year boundary and stops at a gap', () => {
  const days = { '2025-12-30': 10, '2025-12-31': 10, '2026-01-01': 5 };
  assert.equal(getStreak(days, new Date(2026, 0, 1, 12)), 3);
  assert.equal(getStreak(days, new Date(2026, 0, 2, 12)), 3);
  assert.equal(getStreak(days, new Date(2026, 0, 3, 12)), 0);
  assert.equal(getStreak({ '2026-01-01': 0 }, new Date(2026, 0, 1)), 0);
});

test('local calendar calculations are correct across daylight-saving changes', () => {
  const previousTZ = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assert.equal(localDateKey(new Date('2026-03-09T02:00:00Z')), '2026-03-08');
    assert.equal(getStreak({ '2026-03-07': 60, '2026-03-08': 60, '2026-03-09': 60 }, new Date(2026, 2, 9)), 3);
    assert.equal(getStreak({ '2026-10-31': 60, '2026-11-01': 60, '2026-11-02': 60 }, new Date(2026, 10, 2)), 3);
    const store = new FlowStore(new MemoryStorage());
    store.addSeconds(30, new Date(2026, 2, 8, 23));
    assert.equal(store.getStats(new Date(2026, 2, 10)).week.find(day => day.date === '2026-03-08').seconds, 30);
  } finally {
    if (previousTZ === undefined) delete process.env.TZ;
    else process.env.TZ = previousTZ;
  }
});
