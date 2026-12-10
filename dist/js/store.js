/**
 * CEFR Flow — local, device-only profiles and progress.
 *
 * This module does not implement authentication: every profile in this browser
 * can be opened without a password. For real accounts use a backend.
 * All calendar keys use the learner's local date, not UTC.
 */

export const STORAGE_KEY = 'cefr-flow:v1';
const VERSION = 1;
const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const AVATARS = new Set(['mint', 'violet', 'peach', 'blue']);
const SECTIONS = ['reading', 'listening', 'writing'];
const MAX_ATTEMPTS = 5000;
const MAX_WORDS = 10000;
const MAX_BACKUP_LENGTH = 8 * 1024 * 1024;
const MAX_DAY_SECONDS = 100000; // Includes a 25-hour daylight-saving day.
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const emptyData = () => ({ attempts: [], activity: {}, savedWords: [], drafts: {} });
const emptyState = () => ({
  version: VERSION,
  profiles: [],
  activeProfileId: null,
  theme: 'light',
  users: {},
});

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const makeId = prefix => `${prefix}_${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`}`;

function text(value, maximum, name, allowEmpty = false) {
  if (typeof value !== 'string') throw new Error(`Поле «${name}» должно быть строкой.`);
  const result = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if ((!result && !allowEmpty) || result.length > maximum) {
    throw new Error(`Проверьте длину поля «${name}» (до ${maximum} символов).`);
  }
  return result;
}

/** Clone JSON values while rejecting prototype keys and unbounded nested data. */
function safeClone(value, depth = 0) {
  if (depth > 12) throw new Error('Слишком глубокая структура данных.');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.length > 100000) throw new Error('Слишком длинное текстовое поле.');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Данные содержат некорректное число.');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_WORDS) throw new Error('Слишком много элементов в данных.');
    return value.map(item => safeClone(item, depth + 1));
  }
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (entries.length > MAX_WORDS) throw new Error('Слишком много полей в данных.');
    const result = {};
    for (const [key, item] of entries) {
      if (FORBIDDEN_KEYS.has(key)) throw new Error('Недопустимое имя поля в данных.');
      // Optional properties that are undefined are omitted, as in JSON.stringify.
      if (item !== undefined) result[key] = safeClone(item, depth + 1);
    }
    return result;
  }
  throw new Error('В данных допускаются только значения JSON.');
}

/** Date key is intentionally local: a late evening session stays on that day. */
export function localDateKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(value.getTime())) throw new Error('Некорректная дата.');
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function validDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  return year >= 1900 && date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** Calendar arithmetic (rather than 24h milliseconds) works across DST. */
function offsetDateKey(key, offset) {
  const [year, month, day] = key.split('-').map(Number);
  return localDateKey(new Date(year, month - 1, day + offset, 12));
}

/** A streak is preserved until the end of today when yesterday was active. */
export function getStreak(activity, now = new Date()) {
  if (!isObject(activity)) return 0;
  let day = localDateKey(now);
  const active = key => Number.isFinite(activity[key]) && activity[key] > 0;
  if (!active(day)) day = offsetDateKey(day, -1);
  let streak = 0;
  // A finite bound also makes imported data safe to traverse.
  const maximum = Object.keys(activity).length;
  while (active(day) && streak < maximum) {
    streak += 1;
    day = offsetDateKey(day, -1);
  }
  return streak;
}

function validateProfile(value) {
  if (!isObject(value)) throw new Error('Некорректный профиль.');
  const id = text(value.id, 100, 'ID профиля');
  if (FORBIDDEN_KEYS.has(id)) throw new Error('Недопустимый ID профиля.');
  if (!LEVELS.has(value.target)) throw new Error('Выберите уровень от A1 до C2.');
  if (!AVATARS.has(value.avatar)) throw new Error('Выберите один из доступных аватаров.');
  const dailyGoal = Number(value.dailyGoal);
  if (!Number.isFinite(dailyGoal) || dailyGoal < 5 || dailyGoal > 180) {
    throw new Error('Цель занятий должна быть от 5 до 180 минут в день.');
  }
  const createdAt = new Date(value.createdAt);
  if (!Number.isFinite(createdAt.getTime())) throw new Error('Некорректная дата профиля.');
  return {
    id,
    name: text(value.name, 40, 'Имя'),
    target: value.target,
    avatar: value.avatar,
    dailyGoal: Math.round(dailyGoal),
    createdAt: createdAt.toISOString(),
  };
}

function validateAttempt(value) {
  if (!isObject(value)) throw new Error('Некорректная попытка.');
  const result = safeClone(value);
  result.id = text(result.id, 100, 'ID попытки');
  if (!SECTIONS.includes(result.section)) throw new Error('Неизвестная секция попытки.');
  if (!Number.isFinite(result.percent) || result.percent < 0 || result.percent > 100) {
    throw new Error('Результат попытки должен быть числом от 0 до 100.');
  }
  const completedAt = new Date(result.completedAt);
  if (!Number.isFinite(completedAt.getTime())) throw new Error('Некорректная дата попытки.');
  result.completedAt = completedAt.toISOString();
  if (result.testId !== undefined) result.testId = text(result.testId, 100, 'ID теста');
  return result;
}

function normalizedWord(value) {
  return value.normalize('NFC').replace(/[‘’ʼ]/g, "'").trim().toLocaleLowerCase('en');
}

function validateWord(value) {
  if (!isObject(value)) throw new Error('Некорректная запись словаря.');
  const result = safeClone(value);
  result.id = text(result.id, 100, 'ID слова');
  result.word = text(result.word, 200, 'Слово');
  for (const field of ['ru', 'uz', 'phonetic', 'example', 'category', 'source']) {
    if (result[field] !== undefined) result[field] = text(result[field], 2000, field, true);
  }
  return result;
}

function validateData(value) {
  if (!isObject(value) || !Array.isArray(value.attempts) || !isObject(value.activity)
      || !Array.isArray(value.savedWords) || !isObject(value.drafts)) {
    throw new Error('Файл должен содержать историю, активность, словарь и черновики CEFR Flow.');
  }
  if (value.attempts.length > MAX_ATTEMPTS || value.savedWords.length > MAX_WORDS) {
    throw new Error(`Допускается до ${MAX_ATTEMPTS} попыток и ${MAX_WORDS} сохранённых слов.`);
  }
  const attempts = value.attempts.map(validateAttempt);
  if (new Set(attempts.map(item => item.id)).size !== attempts.length) {
    throw new Error('В истории повторяются ID попыток.');
  }
  const savedWords = value.savedWords.map(validateWord);
  if (new Set(savedWords.map(item => normalizedWord(item.word))).size !== savedWords.length
      || new Set(savedWords.map(item => item.id)).size !== savedWords.length) {
    throw new Error('В словаре есть повторяющиеся слова или ID.');
  }
  const activity = {};
  if (Object.keys(value.activity).length > 10000) throw new Error('Слишком длинная история активности.');
  for (const [date, seconds] of Object.entries(value.activity)) {
    if (!validDateKey(date) || !Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DAY_SECONDS) {
      throw new Error('Некорректная дата или время в истории активности.');
    }
    activity[date] = seconds;
  }
  const drafts = {};
  if (Object.keys(value.drafts).length > 1000) throw new Error('Слишком много черновиков.');
  for (const [id, draft] of Object.entries(value.drafts)) {
    if (!id || id.length > 100 || FORBIDDEN_KEYS.has(id) || !isObject(draft)) {
      throw new Error('Некорректный черновик.');
    }
    drafts[id] = safeClone(draft);
  }
  return { attempts, activity, savedWords, drafts };
}

function validateState(value) {
  if (!isObject(value) || value.version !== VERSION || !Array.isArray(value.profiles)
      || !isObject(value.users) || value.profiles.length > 100) {
    throw new Error('Неизвестная версия или повреждённый формат хранилища.');
  }
  const profiles = value.profiles.map(validateProfile);
  const ids = new Set(profiles.map(profile => profile.id));
  if (ids.size !== profiles.length) throw new Error('Повторяются ID профилей.');
  const users = {};
  for (const profile of profiles) {
    users[profile.id] = validateData(value.users[profile.id] ?? emptyData());
  }
  return {
    version: VERSION,
    profiles,
    activeProfileId: ids.has(value.activeProfileId) ? value.activeProfileId : null,
    theme: value.theme === 'dark' ? 'dark' : 'light',
    users,
  };
}

export class FlowStore {
  constructor(storage) {
    this.state = emptyState();
    this.error = '';
    this._guest = emptyData();
    this._dirty = false;
    // Accessing localStorage itself can throw in private/sandboxed contexts.
    try {
      this.storage = arguments.length ? storage : globalThis.localStorage;
    } catch {
      this.storage = null;
    }
    if (!this.storage) {
      this.error = 'Хранилище браузера недоступно. Прогресс сохранится только до закрытия страницы.';
    }
    this.refresh();
  }

  get profile() {
    return this.state.profiles.find(profile => profile.id === this.state.activeProfileId) ?? null;
  }

  get data() {
    return this.profile ? this.state.users[this.profile.id] : this._guest;
  }

  /** Call on the window's storage event to pick up changes from another tab. */
  refresh() {
    // Preserve unsaved in-memory progress after a quota/access failure.
    if (!this.storage || this._dirty) return this.state;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (raw === null) return this.state;
      if (raw.length > MAX_BACKUP_LENGTH * 4) throw new Error('Хранилище слишком велико.');
      this.state = validateState(JSON.parse(raw));
    } catch (error) {
      this.error = `Не удалось прочитать сохранённые данные. Текущий сеанс доступен; сохраните резервную копию. ${error.message}`;
    }
    return this.state;
  }

  save() {
    if (!this.storage) {
      this._dirty = true;
      return false;
    }
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.error = '';
      this._dirty = false;
      return true;
    } catch {
      this._dirty = true;
      this.error = 'Не удалось сохранить прогресс: хранилище заполнено или запрещено браузером. Экспортируйте резервную копию перед закрытием страницы.';
      return false;
    }
  }

  createProfile({ name, target = 'B2', avatar = 'mint', dailyGoal = 20 }) {
    this.refresh();
    if (this.state.profiles.length >= 100) throw new Error('Достигнут предел в 100 локальных профилей.');
    const profile = validateProfile({ id: makeId('profile'), name, target, avatar, dailyGoal, createdAt: new Date().toISOString() });
    this.state.profiles.push(profile);
    // Guest work is migrated once, so starting a profile never loses that session.
    this.state.users[profile.id] = validateData(this._guest);
    this._guest = emptyData();
    this.state.activeProfileId = profile.id;
    this.save();
    return profile;
  }

  updateProfile(patch) {
    const id = this.profile?.id;
    this.refresh();
    const index = this.state.profiles.findIndex(profile => profile.id === id);
    if (index < 0) throw new Error('Сначала создайте или откройте профиль.');
    const previous = this.state.profiles[index];
    const profile = validateProfile({ ...previous, ...patch, id: previous.id, createdAt: previous.createdAt });
    this.state.profiles[index] = profile;
    this.save();
    return profile;
  }

  login(id) {
    this.refresh();
    if (!this.state.profiles.some(profile => profile.id === id)) throw new Error('Этот локальный профиль не найден.');
    this.state.activeProfileId = id;
    this.save();
    return this.profile;
  }

  logout() {
    this.refresh();
    this.state.activeProfileId = null;
    this._guest = emptyData();
    this.save();
  }

  setTheme(theme) {
    if (!['light', 'dark'].includes(theme)) throw new Error('Неизвестная тема.');
    this.refresh();
    this.state.theme = theme;
    this.save();
  }

  /**
   * Refresh before a mutation to avoid overwriting preceding sequential writes.
   * localStorage has no transaction API: use Web Locks in the activity tracker
   * when multiple tabs are active. The ID is captured before refresh so work
   * performed for one profile is never attributed to another tab's profile.
   */
  _changeData(mutator, ownerId = undefined) {
    // An explicit owner keeps a multi-step UI operation bound to the profile
    // that started it, even if a refresh observes another tab's login midway.
    // undefined captures this instance's current profile; null means guest.
    const id = ownerId === undefined ? this.profile?.id ?? null : ownerId;
    if (id !== null && (typeof id !== 'string' || !id)) throw new Error('Некорректный владелец прогресса.');
    this.refresh();
    if (id !== null && !Object.hasOwn(this.state.users, id)) {
      throw new Error('Профиль для сохранения не найден. Откройте нужный профиль заново.');
    }
    const data = id === null ? this._guest : this.state.users[id];
    const result = mutator(data);
    if (id !== null) this.save();
    return result;
  }

  addAttempt(attempt, ownerId = undefined) {
    const valid = validateAttempt({ ...attempt, id: attempt.id || makeId('attempt'), completedAt: attempt.completedAt || new Date().toISOString() });
    return this._changeData(data => {
      if (data.attempts.some(item => item.id === valid.id)) return false;
      if (data.attempts.length >= MAX_ATTEMPTS) throw new Error('История заполнена. Экспортируйте резервную копию.');
      data.attempts.push(valid);
      return true;
    }, ownerId);
  }

  addSeconds(seconds, date = new Date(), ownerId = undefined) {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    const day = localDateKey(date);
    return this._changeData(data => {
      data.activity[day] = Math.min(MAX_DAY_SECONDS, (data.activity[day] || 0) + seconds);
      return true;
    }, ownerId);
  }

  saveWord(word) {
    const valid = validateWord({ ...word, id: word.id || makeId('word') });
    return this._changeData(data => {
      if (data.savedWords.some(item => normalizedWord(item.word) === normalizedWord(valid.word))) return false;
      if (data.savedWords.length >= MAX_WORDS) throw new Error('Словарь заполнен. Экспортируйте резервную копию.');
      // A custom word can reuse a dataset ID; keep dictionary IDs unique.
      if (data.savedWords.some(item => item.id === valid.id)) valid.id = makeId('word');
      data.savedWords.push(valid);
      return true;
    });
  }

  removeWord(id) {
    return this._changeData(data => {
      const index = data.savedWords.findIndex(word => word.id === id);
      if (index < 0) return false;
      data.savedWords.splice(index, 1);
      return true;
    });
  }

  saveDraft(testId, draft, ownerId = undefined) {
    const id = text(testId, 100, 'ID теста');
    if (FORBIDDEN_KEYS.has(id) || !isObject(draft)) throw new Error('Некорректный черновик.');
    const value = { ...safeClone(draft), updatedAt: new Date().toISOString() };
    return this._changeData(data => {
      // Another tab may have already submitted this exact session. Its delayed
      // autosave/pagehide must not turn a completed attempt into a draft again.
      if (typeof value.id === 'string' && data.attempts.some(attempt => attempt.id === value.id)) {
        return false;
      }
      if (!Object.hasOwn(data.drafts, id) && Object.keys(data.drafts).length >= 1000) {
        throw new Error('Достигнут предел числа черновиков.');
      }
      data.drafts[id] = value;
      return true;
    }, ownerId);
  }

  clearDraft(testId, ownerId = undefined) {
    return this._changeData(data => {
      if (!Object.hasOwn(data.drafts, testId)) return false;
      delete data.drafts[testId];
      return true;
    }, ownerId);
  }

  get stats() {
    return this.getStats();
  }

  /** Exposing now makes calendar calculations deterministic in tests. */
  getStats(now = new Date()) {
    const data = this.data;
    const today = localDateKey(now);
    const week = Array.from({ length: 7 }, (_, index) => {
      const date = offsetDateKey(today, index - 6);
      return { date, seconds: data.activity[date] || 0 };
    });
    const attempts = data.attempts.filter(item => Number.isFinite(item.percent));
    const average = items => items.length ? Math.round(items.reduce((sum, item) => sum + item.percent, 0) / items.length * 10) / 10 : null;
    const sections = {};
    for (const section of SECTIONS) {
      const items = attempts.filter(item => item.section === section);
      sections[section] = {
        count: items.length,
        averagePercent: average(items),
        latest: items.reduce((latest, item) => !latest || new Date(item.completedAt) > new Date(latest.completedAt) ? item : latest, null),
      };
    }
    // Finishing a test counts toward the streak without adding invented seconds.
    const activeDays = { ...data.activity };
    for (const attempt of attempts) {
      const day = localDateKey(new Date(attempt.completedAt));
      activeDays[day] = Math.max(1, activeDays[day] || 0);
    }
    return {
      todaySeconds: data.activity[today] || 0,
      weekSeconds: week.reduce((total, day) => total + day.seconds, 0),
      totalTests: attempts.length,
      uniqueTests: new Set(attempts.map(item => item.testId).filter(Boolean)).size,
      averagePercent: average(attempts),
      streak: getStreak(activeDays, now),
      week,
      sections,
    };
  }

  exportData() {
    return JSON.stringify({
      format: 'CEFR Flow backup',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      profile: this.profile,
      data: this.data,
    }, null, 2);
  }

  /** Caller must confirm replacing the current profile's data before calling. */
  importData(json) {
    if (!this.profile) throw new Error('Для импорта сначала создайте или откройте профиль.');
    if (typeof json !== 'string' || json.length > MAX_BACKUP_LENGTH) throw new Error('Резервная копия слишком велика (максимум 8 МБ).');
    let backup;
    try {
      backup = JSON.parse(json);
    } catch {
      throw new Error('Файл не является корректным JSON.');
    }
    if (!isObject(backup) || backup.format !== 'CEFR Flow backup' || backup.version !== VERSION) {
      throw new Error('Это не поддерживаемая резервная копия CEFR Flow.');
    }
    // Validate everything before touching any of the existing user's data.
    const incoming = validateData(backup.data);
    const id = this.profile.id;
    this.refresh();
    if (!this.state.users[id]) throw new Error('Профиль был удалён в другой вкладке.');
    this.state.users[id] = incoming;
    this.save();
    return { attempts: incoming.attempts.length, savedWords: incoming.savedWords.length, days: Object.keys(incoming.activity).length };
  }
}
