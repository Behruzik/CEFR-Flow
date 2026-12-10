/**
 * CEFR Flow — приложение без фреймворка.
 * Данные тестов приходят только из data/*.json через fetch (engine.js).
 * Пользовательский текст всегда экранируется перед вставкой в HTML.
 * Навигация по hash работает на любом простом статическом сервере.
 */
import { loadSection, gradeTest, assessWriting, estimateLevel, countWords, normalizeAnswer, CEFR_LEVELS, rebuildAttemptDetails } from './engine.js';
import { FlowStore, STORAGE_KEY, localDateKey } from './store.js';
import { FlowSpeech } from './speech.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const e = escapeHTML;
const uid = () => globalThis.crypto?.randomUUID?.() ?? `flow-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  book: '<path d="M12 5.5C9 3.5 6 3.5 3 4.5v15c3-1 6-1 9 1 3-2 6-2 9-1v-15c-3-1-6-1-9 1Z"/><path d="M12 5.5v15M6 8h3m-3 4h3m6-4h3m-3 4h3"/>',
  headphones: '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',
  pen: '<path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15l-1 5Z"/><path d="M13 20h7"/>',
  cards: '<rect x="6" y="5" width="14" height="16" rx="2"/><path d="M15 2H5a2 2 0 0 0-2 2v12M10 10h6m-6 4h4"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
  chart: '<path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/>',
  calculator: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8m-8 5h1m6 0h1m-8 4h1m6 0h1m-8 4h1m6 0h1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  fire: '<path d="M12 3c0 5 6 5 6 11a6 6 0 1 1-12 0c0-3 2-4 3-7 0 3 1 4 2 5 2-2 2-6 1-9Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18m-13 4h2m4 0h2"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  moon: '<path d="M20 14a8.5 8.5 0 0 1-10-10 9 9 0 1 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  sparkle: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  play: '<path d="m9 5 11 7-11 7V5Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  replay: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
  volume: '<path d="m11 4-6 5H2v6h3l6 5V4Zm5 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v5h16v-5"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  flag: '<path d="M5 21V3c5-3 9 3 14 0v10c-5 3-9-3-14 0"/>',
  leaf: '<path d="M20 3C7 2 2 8 5 15c4 9 16 3 15-12ZM4 21 16 8"/>',
  bulb: '<path d="M9 19h6m-5 3h4M8 15a7 7 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2Z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 7h14M5 17h14"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? icons.book}</svg>`;
const META = {
  reading: { name: 'Reading', icon: 'book', color: 'mint', description: 'Читай между строк. Находи главное.', detail: 'Тексты, точные ответы и внимание к деталям.' },
  listening: { name: 'Listening', icon: 'headphones', color: 'violet', description: 'Слушай внимательно. Понимай больше.', detail: 'Английская речь, заметки и ориентирование по карте.' },
  writing: { name: 'Writing', icon: 'pen', color: 'peach', description: 'Превращай мысли в уверенные тексты.', detail: 'Письма и эссе с понятной структурой и обратной связью.' },
  vocabulary: { name: 'Vocabulary', icon: 'cards', color: 'blue', description: 'Новые слова. Новые возможности.', detail: 'Карточки с переводом на русский и узбекский.' },
};
const TYPE_LABELS = { mcq: 'Multiple Choice', tfng: 'True / False / Not Given', gap: 'Gap Fill', matching: 'Matching', letter: 'Letters', essay: 'Essays', description: 'Descriptions' };
const TFNG = [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }, { id: 'not-given', label: 'Not Given' }];
const SECTION_KEYS = ['reading', 'listening', 'writing'];
const data = { reading: [], listening: [], writing: [], vocabulary: [] };
const errors = {};
const store = new FlowStore();
let activeOwnerId = store.profile?.id ?? null;
const view = $('#view');
const dialog = $('#app-dialog');
let currentRoute = 'dashboard';
let session = null;
let lastResult = null;
let toastTimeout;
let draftTimeout;
let catalog = { query: '', category: 'all', type: 'all', status: 'all' };
let pendingStart = null;
let selectedWord = '';
let profileAvatar = 'mint';
let pendingImport = null;
let deck = { source: 'all', category: 'all', queue: [], removed: 0, total: 0, flipped: false, ready: false };
let lastInteraction = Date.now();
let lastTick = performance.now();
let activityPending = 0;
let activityDate = localDateKey();
let speechPurpose = '';
let audioRate = 1;
let selectedVoice = '';
const speech = new FlowSpeech(state => updateAudioUI(state));

const minutes = seconds => Math.floor(seconds / 60);
function duration(seconds) {
  const total = Number.isFinite(Number(seconds)) ? Math.max(0, Math.floor(Number(seconds))) : 0;
  if (total < 60) return `${total} сек`;
  return total >= 3600 ? `${Math.floor(total / 3600)} ч ${Math.floor(total % 3600 / 60)} мин` : `${Math.floor(total / 60)} мин`;
}
function clock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function dateLabel(value, time = false) {
  return new Date(value).toLocaleString('ru-RU', time ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' });
}
function avatarMarkup(profile, large = false) {
  return `<span class="avatar ${e(profile?.avatar ?? 'mint')} ${large ? 'large' : ''}">${e(profile?.name?.[0]?.toUpperCase() ?? 'F')}</span>`;
}
function sectionSymbol(section) { const meta = META[section]; return `<span class="skill-symbol ${meta.color}">${icon(meta.icon)}</span>`; }
function toast(message) {
  clearTimeout(toastTimeout);
  $('#toast-region').innerHTML = `<div class="toast">${e(message)}</div>`;
  toastTimeout = setTimeout(() => { $('#toast-region').innerHTML = ''; }, 4500);
}
function storageNotice() {
  const notice = $('#storage-notice');
  notice.hidden = !store.error;
  notice.textContent = store.error;
}
function themeUI() {
  const theme = store.state.theme;
  document.documentElement.dataset.theme = theme;
  $('#theme-toggle').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
  $('#theme-toggle').setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#192522' : '#173f3a';
}
function profileUI() {
  const profile = store.profile;
  $('#sidebar-profile').innerHTML = `${avatarMarkup(profile)}<span class="profile-label"><strong>${e(profile?.name ?? 'Твоё пространство')}</strong><small>${profile ? `Цель · ${e(profile.target)}` : 'Создать профиль'}</small></span>${icon('chevron')}`;
  $('#top-profile').className = `top-avatar avatar ${profile?.avatar ?? 'mint'}`;
  $('#top-profile').textContent = profile?.name?.[0]?.toUpperCase() ?? 'F';
  $('#top-profile').setAttribute('aria-label', profile ? `Профиль ${profile.name}` : 'Создать локальный профиль');
  storageNotice();
}
function navUI() {
  const items = [['dashboard', 'Обзор', 'grid'], ['reading', 'Reading', 'book'], ['listening', 'Listening', 'headphones'], ['writing', 'Writing', 'pen'], ['vocabulary', 'Vocabulary', 'cards'], ['speaking', 'Speaking', 'mic']];
  const active = currentRoute === 'test' ? session?.section : currentRoute === 'result' ? lastResult?.section : currentRoute;
  $('#main-nav').innerHTML = items.map(([route, label, symbol]) => `<a href="#${route}" class="nav-link ${active === route ? 'active' : ''}" ${active === route ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span>${route === 'speaking' ? '<span class="soon-pill">СКОРО</span>' : ''}</a>`).join('') + `<div class="nav-separator"></div><a href="#progress" class="nav-link ${active === 'progress' ? 'active' : ''}" ${active === 'progress' ? 'aria-current="page"' : ''}>${icon('chart')}Мой прогресс</a><a href="#calculator" class="nav-link ${active === 'calculator' ? 'active' : ''}" ${active === 'calculator' ? 'aria-current="page"' : ''}>${icon('calculator')}Калькулятор балла</a>`;
  const titles = { all: 'Все задания', dashboard: 'Обзор', progress: 'Мой прогресс', calculator: 'Калькулятор', profile: 'Профиль', speaking: 'Speaking', test: META[session?.section]?.name ?? 'Практика', result: 'Результат', ...Object.fromEntries(Object.entries(META).map(([key, value]) => [key, value.name])) };
  $('#breadcrumb-current').textContent = titles[currentRoute] ?? 'Обзор';
  document.title = `${titles[currentRoute] ?? 'Обзор'} · CEFR Flow`;
}
function showDialog(title, body, footer = '') {
  if (dialog.open) dialog.close();
  $('#dialog-content').innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close-dialog" aria-label="Закрыть">${icon('close')}</button></div>${body}${footer ? `<div class="dialog-actions">${footer}</div>` : ''}`;
  dialog.showModal();
}
function closeDialog() { if (dialog.open) dialog.close(); }
function emptyState(title, text, action = '') {
  return `<div class="empty-state"><div class="empty-symbol">${icon('book')}</div><h2>${e(title)}</h2><p>${e(text)}</p>${action}</div>`;
}
function errorState(section) {
  return `<div class="error-panel"><h2>Не удалось загрузить ${e(META[section]?.name ?? section)}</h2><p>${e(errors[section])}</p><p class="small muted">Проверьте файл data/${e(section)}.json и запустите сайт через локальный сервер. В README есть точная структура данных.</p><button class="button button-secondary" data-action="retry-data" data-section="${section}">${icon('replay')}Повторить загрузку</button></div>`;
}

// ——— Главная: только реальные показатели, без демонстрационных результатов. ———
function statsCards() {
  const stats = store.stats;
  return `<div class="stats-grid">${[
    ['clock', 'Сегодня в потоке', `${minutes(stats.todaySeconds)} <small>мин</small>`, `Цель: ${store.profile?.dailyGoal ?? 20} минут в день`, ''],
    ['checkCircle', 'Пройдено тестов', `${stats.totalTests}`, stats.totalTests ? `${stats.uniqueTests} уникальных заданий` : 'Первый шаг ещё впереди', ''],
    ['chart', 'Средний результат', stats.averagePercent === null ? '—' : `${Math.round(stats.averagePercent)}<small> %</small>`, stats.totalTests ? 'По завершённым попыткам' : 'Появится после первого теста', ''],
    ['fire', 'Дней подряд', `${stats.streak} <small>${stats.streak === 1 ? 'день' : stats.streak > 1 && stats.streak < 5 ? 'дня' : 'дней'}</small>`, stats.streak ? 'Продолжай в своём ритме' : 'Начни свою первую серию', 'positive'],
  ].map(([symbol, title, value, note, extra]) => `<div class="stat-card"><div class="stat-top"><span>${title}</span>${icon(symbol)}</div><div class="stat-value">${value}</div><div class="stat-note ${extra}">${note}</div></div>`).join('')}</div>`;
}
function weeklyPanel() {
  const stats = store.stats;
  const goal = store.profile?.dailyGoal ?? 20;
  const max = Math.max(goal * 60, ...stats.week.map(item => item.seconds));
  return `<section class="panel"><div class="panel-title"><h2>Твой ритм недели</h2><span>Последние 7 дней</span></div><div class="week-summary"><strong>${duration(stats.weekSeconds)}</strong><span>с заботой о своём будущем</span></div><div class="week-chart" role="img" aria-label="Активность за 7 дней: ${e(stats.week.map(item => `${dateLabel(item.date + 'T12:00:00')}: ${duration(item.seconds)}`).join(', '))}">${stats.week.map((item, index) => `<div class="chart-col ${index === 6 ? 'today' : ''}" title="${dateLabel(item.date + 'T12:00:00')} · ${duration(item.seconds)}"><div class="bar-track"><div class="bar" style="height:${Math.max(3, item.seconds / max * 100)}%"></div>${item.seconds >= 60 ? `<span class="bar-label">${minutes(item.seconds)}</span>` : ''}</div><span>${new Date(item.date + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'short' })}</span></div>`).join('')}</div></section>`;
}
function goalPanel() {
  const goal = store.profile?.dailyGoal ?? 20;
  const completed = Math.min(100, Math.floor(store.stats.todaySeconds / (goal * 60) * 100));
  return `<section class="panel"><div class="panel-title"><h2>Маленькая цель на сегодня</h2>${icon('target')}</div><div class="daily-goal"><div class="progress-ring" style="--progress:${completed * 3.6}deg"><span>${completed}%</span></div><div class="goal-copy"><strong>${minutes(store.stats.todaySeconds)} из ${goal} минут</strong><p>${completed === 100 ? 'Отлично. Сегодня ты сделал шаг вперёд.' : 'Выдели немного времени для себя.'}</p><button class="text-button" data-action="profile">Изменить цель</button></div></div><div class="mini-quote">${icon('sparkle')}Постоянство важнее идеального результата.</div></section>`;
}
function renderDashboard() {
  const name = store.profile?.name;
  const first = data.reading[0];
  const drafts = Object.values(store.data.drafts);
  const lastDraft = drafts.find(item => SECTION_KEYS.includes(item.section) && data[item.section].some(test => test.id === item.testId));
  view.innerHTML = `<div class="page-heading"><div><h1>${name ? `С возвращением, ${e(name)}!` : 'Здесь начинается твой прогресс.'}</h1><p>Английский в твоём ритме. Шаг за шагом к уверенности.</p></div><div class="date-chip">${icon('calendar')}${new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })}</div></div>
  <section class="hero"><div class="hero-copy"><div class="eyebrow">${icon('sparkle')}ТВОЙ ПУТЬ К УВЕРЕННОМУ АНГЛИЙСКОМУ</div><h2>Маленькие шаги.<br><em>Большой прогресс.</em></h2><p>Практикуйся, открывай новые слова<br>и становись ближе к своей цели каждый день.</p><div class="hero-actions"><button class="button" data-action="${lastDraft ? 'resume-test' : first ? 'start-test' : 'navigate'}" ${lastDraft ? `data-section="${e(lastDraft.section)}" data-id="${e(lastDraft.testId)}"` : first ? `data-section="reading" data-id="${e(first.id)}"` : 'data-route="reading"'}>${icon(lastDraft ? 'play' : 'book')}${lastDraft ? 'Продолжить занятие' : 'Начать подготовку'}</button><span class="hero-note">${icon('clock')}15 минут для себя</span></div></div><div class="hero-visual" aria-hidden="true"><img src="assets/flow-art.svg" alt=""><div class="level-float one"><strong>B1</strong>Твоя опора</div><div class="level-float two"><strong>B2</strong>Всё увереннее</div><div class="level-float three"><span class="check">✓</span><strong>C1</strong></div></div></section>
  ${statsCards()}<div class="dashboard-middle">${weeklyPanel()}${goalPanel()}</div>
  <div class="section-heading"><div><h2>Что практикуем сегодня?</h2><p>Выбери навык и поймай свой поток.</p></div><span class="badge green">Стартовый набор</span></div>
  <div class="skills-grid">${Object.entries(META).map(([key, meta]) => `<a class="skill-card" href="#${key}"><div class="skill-card-header">${sectionSymbol(key)}<span class="level-pill">${key === 'vocabulary' ? 'EN · RU · UZ' : 'B1–B2'}</span></div><h3>${meta.name}</h3><p>${meta.description}</p><footer><span>${errors[key] ? 'Нужна загрузка' : key === 'vocabulary' ? `${data[key].length} слова в наборе` : `${data[key].length} задания`}</span><span>${icon(key === 'vocabulary' ? 'replay' : 'clock')} ${key === 'writing' ? '20–30 мин' : key === 'vocabulary' ? 'В своём темпе' : '10–15 мин'}</span></footer></a>`).join('')}</div>
  <div class="quick-start"><div class="quick-start-info"><span class="skill-symbol violet">${icon('bulb')}</span><div><h3>${store.profile ? 'Прогресс становится заметнее со временем' : 'Пусть каждый шаг сохранится'}</h3><p>${store.profile ? 'Загляни в историю и узнай, что уже получается.' : 'Создай локальный профиль, выбери цель и отслеживай занятия.'}</p></div></div><button class="button button-secondary button-small" data-action="${store.profile ? 'navigate' : 'register'}" data-route="progress">${store.profile ? 'Мой прогресс' : 'Создать профиль'}</button></div>`;
}

// ——— Каталог: фильтры работают поверх загруженных JSON, без фиксированных ID. ———
function catalogTests(section) {
  return section === 'all' ? SECTION_KEYS.flatMap(key => data[key].map(test => ({ ...test, section: key }))) : data[section].map(test => ({ ...test, section }));
}
function testStatus(test) {
  if (store.data.drafts[test.id]) return 'progress';
  return store.data.attempts.some(attempt => attempt.testId === test.id) ? 'completed' : 'new';
}
function renderCatalog(section) {
  const all = catalogTests(section);
  const categories = [...new Set(all.map(test => test.category))].sort();
  const types = [...new Set(all.flatMap(test => test.questionTypes))];
  if (!categories.includes(catalog.category)) catalog.category = 'all';
  if (!types.includes(catalog.type)) catalog.type = 'all';
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">ПРАКТИКА В ТВОЁМ РИТМЕ</div><h1>${section === 'all' ? 'Найди свою практику' : META[section].name}</h1><p>${section === 'all' ? 'Все задания в одном месте.' : META[section].detail}</p></div><span class="badge ${section === 'listening' ? 'purple' : 'green'}">${all.length} задания</span></div>
  <div class="catalog-toolbar"><div class="search-field">${icon('search')}<input id="catalog-search" type="search" value="${e(catalog.query)}" placeholder="Тема, название или ключевое слово" aria-label="Поиск по тестам" maxlength="100"></div><select id="category-filter" aria-label="Категория"><option value="all">Все категории</option>${categories.map(category => `<option ${catalog.category === category ? 'selected' : ''} value="${e(category)}">${e(category)}</option>`).join('')}</select><select id="type-filter" aria-label="Тип задания"><option value="all">Все типы заданий</option>${types.map(type => `<option value="${e(type)}" ${catalog.type === type ? 'selected' : ''}>${e(TYPE_LABELS[type] ?? type)}</option>`).join('')}</select></div>
  <div class="filter-tabs" role="group" aria-label="Статус прохождения">${[['all', 'Все задания'], ['new', 'Не начаты'], ['progress', 'В процессе'], ['completed', 'Пройдены']].map(([value, label]) => `<button class="filter-tab ${catalog.status === value ? 'active' : ''}" data-action="filter-status" data-value="${value}" aria-pressed="${catalog.status === value}">${label}</button>`).join('')}</div><div id="catalog-results"></div><div class="info-box neutral">${icon('bulb')} Выбирай «Тренировку» для подсказок и разбора или «Экзамен» для работы с таймером. В стартовом наборе по два задания на навык; коллекцию можно расширить.</div>`;
  renderCatalogResults(section);
}
function renderCatalogResults(section) {
  const results = $('#catalog-results');
  if (!results) return;
  if (section !== 'all' && errors[section]) { results.innerHTML = errorState(section); return; }
  const query = catalog.query.toLocaleLowerCase().trim();
  const filtered = catalogTests(section).filter(test => (!query || [test.title, test.description, test.category, ...test.tags, test.section].join(' ').toLocaleLowerCase().includes(query)) && (catalog.category === 'all' || test.category === catalog.category) && (catalog.type === 'all' || test.questionTypes.includes(catalog.type)) && (catalog.status === 'all' || testStatus(test) === catalog.status));
  const sourceErrors = section === 'all' ? SECTION_KEYS.filter(key => errors[key]).map(key => errorState(key)).join('') : '';
  if (!filtered.length) {
    results.innerHTML = sourceErrors + emptyState(catalogTests(section).length ? 'По этим фильтрам пока пусто' : 'Новые задания уже на подходе', catalogTests(section).length ? 'Попробуй другую тему или сбрось фильтры.' : 'Добавьте задания в массив tests соответствующего JSON-файла, затем обновите страницу.', `<button class="button button-secondary" data-action="reset-filters">Сбросить фильтры</button>`);
    return;
  }
  results.innerHTML = sourceErrors + `<div class="catalog-grid">${filtered.map(test => {
    const meta = META[test.section];
    const status = testStatus(test);
    const attempts = store.data.attempts.filter(item => item.testId === test.id);
    const best = attempts.length ? Math.max(...attempts.map(item => item.percent)) : null;
    return `<article class="test-card"><div class="test-cover ${meta.color}"><span class="badge">${e(test.category)}</span><span class="test-level">${e(test.level)}</span>${icon(test.category === 'Environment' ? 'leaf' : test.section === 'reading' ? 'globe' : meta.icon)}</div><div class="test-card-body"><h3>${e(test.title)}</h3><p>${e(test.description)}</p><div class="test-meta"><span>${icon('clock')}${test.durationMinutes} мин</span><span>${icon(meta.icon)}${test.section === 'writing' ? `${test.minimumWords}–${test.maximumWords} слов` : `${test.questions.length} вопросов`}</span></div><div class="tag-list">${test.questionTypes.map(type => `<span class="badge">${e(TYPE_LABELS[type] ?? type)}</span>`).join('')}</div><div class="test-card-footer"><span class="test-status">${status === 'progress' ? '◷ Есть черновик' : status === 'completed' ? `Лучший результат: ${best}%` : 'Можно начать сейчас'}</span><button class="button button-small" data-action="${status === 'progress' ? 'resume-test' : 'start-test'}" data-section="${test.section}" data-id="${e(test.id)}">${status === 'progress' ? 'Продолжить' : 'Начать практику'}</button></div></div></article>`;
  }).join('')}</div>`;
}

// ——— Сеанс теста: таймер экзамена основан на абсолютном deadline. ———
function findTest(section, id) { return data[section]?.find(test => test.id === id); }
function beginDialog(section, id) {
  const test = findTest(section, id);
  if (!test) { toast('Задание не найдено. Обновите набор данных.'); return; }
  pendingStart = { section, id };
  showDialog(e(test.title), `<p class="dialog-intro">${e(test.description)}</p><form id="start-form"><div class="mode-options"><label class="mode-option"><input type="radio" name="mode" value="practice" checked><strong>${icon('bulb')} Тренировка</strong><p>Без ограничения времени. Подсказки, проверка каждого вопроса и разбор в конце.</p></label><label class="mode-option"><input type="radio" name="mode" value="exam"><strong>${icon('clock')} Экзамен</strong><p>${test.durationMinutes} минут. Проверка после завершения. Таймер идёт и в фоновой вкладке.</p></label></div><div class="info-box neutral">${test.section === 'writing' || section === 'writing' ? 'Автоматическая оценка Writing — объяснимая учебная эвристика.' : `${test.questions.length} вопросов · уровень материала ${e(test.level)}.`}${store.profile ? '' : ' Гостевой прогресс хранится до перезагрузки. Создай профиль для сохранения.'}</div><div class="dialog-actions"><button type="button" class="button button-secondary" data-action="close-dialog">Отмена</button><button class="button" type="submit">Начать занятие</button></div></form>`);
}
function startSession(section, testId, mode) {
  if (!reconcileProfile()) return;
  saveDraft();
  flushActivity();
  speech.stop();
  const test = findTest(section, testId);
  const now = Date.now();
  session = { id: uid(), testId, section, mode, answers: {}, writingText: '', startedAt: now, deadline: mode === 'exam' ? now + test.durationMinutes * 60000 : null, elapsedSeconds: 0, checked: {}, hints: {}, profileId: store.profile?.id ?? null };
  saveDraft();
  closeDialog();
  navigate(`test/${section}/${encodeURIComponent(testId)}`);
}
function validDraft(draft, section, testId) {
  const plain = value => value && typeof value === 'object' && !Array.isArray(value);
  const test = findTest(section, testId);
  return !!(draft && test && typeof draft.id === 'string' && draft.id.length > 0 && draft.id.length <= 100 && draft.testId === testId && draft.section === section && ['practice', 'exam'].includes(draft.mode) && Number.isFinite(draft.startedAt) && draft.startedAt > 0 && (draft.mode !== 'exam' || Number.isFinite(draft.deadline) && draft.deadline > draft.startedAt) && Number.isFinite(draft.elapsedSeconds) && draft.elapsedSeconds >= 0 && plain(draft.answers) && Object.entries(draft.answers).every(([id, value]) => test.questions.some(question => question.id === id) && typeof value === 'string') && typeof draft.writingText === 'string' && draft.writingText.length <= 30000 && (draft.hints === undefined || plain(draft.hints)) && (draft.checked === undefined || plain(draft.checked)) && !store.data.attempts.some(attempt => attempt.id === draft.id));
}
function resumeSession(section, testId) {
  if (!reconcileProfile()) return;
  const draft = store.data.drafts[testId];
  if (!validDraft(draft, section, testId)) { if (draft) { store.clearDraft(testId); toast('Старый черновик несовместим. Можно начать заново.'); } beginDialog(section, testId); return; }
  saveDraft();
  session = { ...draft, answers: { ...draft.answers }, hints: draft.hints ?? {}, checked: draft.checked ?? {}, profileId: store.profile?.id ?? null };
  closeDialog();
  navigate(`test/${section}/${encodeURIComponent(testId)}`);
}
function saveDraft() {
  clearTimeout(draftTimeout);
  if (!session || !reconcileProfile() || session.profileId !== (store.profile?.id ?? null)) return;
  store.saveDraft(session.testId, { ...session }, session.profileId);
  storageNotice();
}
function scheduleDraft() {
  clearTimeout(draftTimeout);
  draftTimeout = setTimeout(saveDraft, 350);
}
function answerField(question) {
  const value = session.answers[question.id] ?? '';
  if (question.type === 'gap') return `<input type="text" name="${e(question.id)}" data-question="${e(question.id)}" value="${e(value)}" placeholder="Напиши ответ на английском" aria-label="Ответ: ${e(question.prompt)}" autocomplete="off" maxlength="150">`;
  if (question.type === 'matching') return `<select name="${e(question.id)}" data-question="${e(question.id)}" aria-label="Ответ: ${e(question.prompt)}"><option value="">Выбери соответствие</option>${question.options.map(option => `<option value="${e(option.id)}" ${value === option.id ? 'selected' : ''}>${e(option.label)}</option>`).join('')}</select>`;
  return (question.type === 'tfng' ? TFNG : question.options).map(option => `<label class="answer-option"><input type="radio" name="${e(question.id)}" data-question="${e(question.id)}" value="${e(option.id)}" ${value === option.id ? 'checked' : ''}><span>${e(option.label)}</span></label>`).join('');
}
function questionMarkup(question, index) {
  return `<section class="question-card" id="question-${e(question.id)}"><div class="question-head"><span class="question-number">${index + 1}</span><span class="question-type">${e(TYPE_LABELS[question.type])}</span></div><fieldset><legend>${e(question.prompt)}</legend>${answerField(question)}</fieldset>${session.mode === 'practice' ? `<div class="question-actions"><button class="text-button" data-action="check-question" data-id="${e(question.id)}">Проверить ответ</button><button class="text-button" data-action="question-hint" data-id="${e(question.id)}">Подсказка</button></div><div class="feedback-slot" data-feedback="${e(question.id)}"></div>` : ''}</section>`;
}
function renderMap(map) {
  if (!map) return '';
  return `<div class="map-panel"><h3>${e(map.title)}</h3><p class="map-description">${e(map.description)}</p><div class="map-grid" style="grid-template-columns:repeat(${map.columns},minmax(0,1fr))" role="img" aria-label="${e(map.description)}">${map.locations.map(location => `<div class="map-location" style="grid-column:${Number(location.x) + 1};grid-row:${Number(location.y) + 1}" aria-label="${e(location.name)}">${e(location.label)}</div>`).join('')}<div class="map-entrance" style="grid-column:${Math.ceil(map.columns / 2)};grid-row:${Math.max(...map.locations.map(location => location.y)) + 2}">Вход · Entrance</div></div></div>`;
}
function listeningPanel(test) {
  const wave = Array.from({ length: 34 }, (_, i) => `<span style="height:${10 + (i * 17 + i * i * 3) % 34}px;animation-delay:${(i % 7) * -.12}s"></span>`).join('');
  return `<div class="audio-player"><div class="audio-top"><button class="audio-play" data-action="audio-toggle" aria-label="Воспроизвести аудио" id="audio-toggle">${icon('play')}</button><div class="audio-wave" id="audio-wave" aria-hidden="true">${wave}</div></div><div class="audio-controls"><button class="text-button" data-action="audio-restart" style="font-size:.75rem">${icon('replay')} Сначала</button><label>Скорость <select id="audio-rate" aria-label="Скорость озвучки">${[.75, 1, 1.25, 1.5].map(rate => `<option value="${rate}" ${audioRate === rate ? 'selected' : ''}>${rate}×</option>`).join('')}</select></label></div><label for="voice-select" class="small muted" style="margin-top:15px">Английский голос</label><select id="voice-select" class="voice-select" aria-label="Английский голос"></select><p class="audio-status" id="audio-status" aria-live="polite">Нажми Play, когда будешь готов.</p></div>${renderMap(test.map)}<div class="transcript-lock">${icon('lock')}Транскрипт откроется после завершения задания.</div><p class="small muted" style="margin-top:17px">Озвучка использует английские голоса устройства. Если голос недоступен, добавь его в настройках браузера или системы.</p>`;
}
function renderSession() {
  if (!session) return;
  const test = findTest(session.section, session.testId);
  const practice = session.mode === 'practice';
  const isWriting = session.section === 'writing';
  const answered = Object.values(session.answers).filter(value => String(value).trim()).length;
  view.innerHTML = `<div class="session-header"><div><button class="text-button small" data-action="leave-test">Сохранить и выйти</button><h1>${e(test.title)}</h1><div class="session-subtitle">${META[session.section].name} · ${e(test.category)} · ${e(test.level)}</div></div><div class="session-tools"><span class="badge ${practice ? 'green' : 'purple'}">${practice ? 'Тренировка' : 'Экзамен'}</span><div class="timer" id="session-timer">${icon('clock')}<strong id="timer-value">${practice ? clock(session.elapsedSeconds) : clock((session.deadline - Date.now()) / 1000)}</strong></div></div></div>
  <div class="workspace-grid"><section class="panel passage-panel"><div class="panel-title"><h2>${isWriting ? 'Твоя задача' : session.section === 'listening' ? 'Слушай и замечай детали' : 'Прочитай текст'}</h2><span>${e(test.level)}</span></div><p class="small muted">${e(test.instructions)}</p>
  ${session.section === 'reading' ? `<div class="reading-passage" id="reading-passage">${test.passage.map((paragraph, index) => `<p><span>${String.fromCharCode(65 + index)}</span>${e(paragraph)}</p>`).join('')}</div><div class="passage-hint">${icon('cards')}Выдели незнакомое слово или короткую фразу, чтобы сохранить в свой словарь.</div>` : session.section === 'listening' ? listeningPanel(test) : `<div class="writing-prompt">${e(test.prompt)}</div><ul class="task-points">${test.taskPoints.map(point => `<li>${e(point)}</li>`).join('')}</ul><span class="badge orange">${test.minimumWords}–${test.maximumWords} слов</span>${practice ? `<details class="detail-box"><summary>Подсказка: структура текста</summary><ol>${test.structure.map(item => `<li>${e(item)}</li>`).join('')}</ol></details>` : ''}<div class="info-box neutral">После завершения получишь разбор по четырём критериям и пример ответа. Автоматический балл — учебный ориентир.</div>`}</section>
  <section class="questions-panel">${isWriting ? `<div class="editor-toolbar"><span>Твой ответ · English</span><span class="word-count" id="word-count">${countWords(session.writingText)} / ${test.minimumWords} слов</span></div><label class="sr-only" for="writing-answer">Напишите ответ на английском</label><textarea id="writing-answer" class="writing-editor" placeholder="Start with your first thought…" lang="en" spellcheck="true" maxlength="30000">${e(session.writingText)}</textarea><div class="editor-toolbar" style="margin-top:10px"><span id="draft-status">${store.profile ? 'Черновик сохраняется автоматически' : 'Гостевой черновик: до перезагрузки'}</span><span>До 30 000 символов</span></div>` : `<div class="section-heading"><h2>Вопросы</h2><span class="small muted">${test.questions.length} заданий</span></div>${test.questions.map(questionMarkup).join('')}`}</section></div>
  <div class="session-bottom"><div><p id="answered-count">${isWriting ? `${countWords(session.writingText)} слов в ответе` : `Ответов: ${answered} из ${test.questions.length}`}</p><small>${practice ? 'Твой темп. Можно вернуться к любому ответу.' : 'По окончании времени ответы отправятся автоматически.'}</small></div><button class="button" data-action="finish-test">${icon('check')}Завершить</button></div>`;
  if (session.section === 'listening') updateVoiceOptions();
  if (practice && !isWriting) for (const question of test.questions) renderQuestionFeedback(question.id);
  if (isWriting) updateWritingCount();
  updateTimer();
}
function renderQuestionFeedback(id) {
  const slot = $$('[data-feedback]').find(element => element.dataset.feedback === id);
  if (!slot || !session || session.mode !== 'practice') return;
  const question = findTest(session.section, session.testId).questions.find(item => item.id === id);
  let html = '';
  if (session.hints[id]) html += `<div class="question-feedback hint">${e(question.hint)}</div>`;
  if (session.checked[id]) {
    const result = gradeTest({ questions: [question] }, session.answers).items[0];
    html += `<div class="question-feedback ${result.correct ? '' : 'wrong'}"><strong>${result.correct ? 'Верно' : 'Пока не совпало'}</strong><br>${e(result.explanation)}<br>Ответ: ${e(answerLabel(question, result.acceptedAnswers[0]))}</div>`;
  }
  slot.innerHTML = html;
}
function updateWritingCount() {
  if (!session || session.section !== 'writing') return;
  const test = findTest('writing', session.testId);
  const count = countWords(session.writingText);
  const label = $('#word-count');
  if (label) { label.textContent = `${count} / ${test.minimumWords}–${test.maximumWords} слов`; label.classList.toggle('enough', count >= test.minimumWords && count <= test.maximumWords); }
  if ($('#answered-count')) $('#answered-count').textContent = `${count} слов в ответе`;
}
function confirmFinish() {
  const test = findTest(session.section, session.testId);
  const missing = test.questions.filter(question => !String(session.answers[question.id] ?? '').trim()).length;
  const writing = session.section === 'writing';
  showDialog('Завершить занятие?', `<p class="dialog-intro">${writing ? `В ответе ${countWords(session.writingText)} слов. После завершения откроются критерии оценки и образец.` : missing ? `Осталось без ответа: ${missing}. Эти вопросы получат 0 баллов. Можно вернуться к ним или завершить сейчас.` : 'Все ответы заполнены. Посмотрим, что получилось, и разберём детали.'}</p>`, '<button class="button button-secondary" data-action="close-dialog">Продолжить занятие</button><button class="button" data-action="submit-test">Завершить и проверить</button>');
}
function finishSession(timedOut = false) {
  if (!session || !reconcileProfile() || session.profileId !== (store.profile?.id ?? null)) return;
  const finished = session;
  const test = findTest(finished.section, finished.testId);
  if (!test) return;
  clearTimeout(draftTimeout);
  flushActivity();
  if (finished.profileId !== (store.profile?.id ?? null)) return;
  speech.stop();
  const result = finished.section === 'writing' ? assessWriting(finished.writingText, test) : gradeTest(test, finished.answers);
  const attempt = { id: finished.id, testId: test.id, title: test.title, section: finished.section, mode: finished.mode, level: test.level, percent: result.percent, completedAt: new Date().toISOString(), durationSeconds: finished.mode === 'exam' ? Math.max(0, Math.min(test.durationMinutes * 60, Math.floor((Date.now() - finished.startedAt) / 1000))) : Math.floor(finished.elapsedSeconds), timedOut, answers: { ...finished.answers }, writingText: finished.writingText, result, testSnapshot: test };
  const inserted = store.addAttempt(attempt, finished.profileId);
  const savedAttempt = inserted ? attempt : store.data.attempts.find(item => item.id === attempt.id) ?? attempt;
  store.clearDraft(test.id, finished.profileId);
  session = null;
  lastResult = savedAttempt;
  closeDialog();
  storageNotice();
  navigate(`result/${encodeURIComponent(attempt.id)}`);
  if (timedOut) toast('Время экзамена закончилось. Текущие ответы сохранены и проверены.');
}
function answerLabel(question, answer) {
  if (!answer) return 'Без ответа';
  return (question?.type === 'tfng' ? TFNG : question?.options)?.find(option => option.id === answer)?.label ?? answer;
}
function renderResult(attempt) {
  // Резервная копия — недоверенные данные. Проверяем снимок и пересчитываем
  // детали, не вставляя импортированные result/числовые поля в разметку.
  let test, result, percent;
  try { ({ test, result, percent } = rebuildAttemptDetails(attempt, findTest(attempt.section, attempt.testId))); }
  catch (error) { view.innerHTML = emptyState('Подробный разбор недоступен', error.message, '<a class="button" href="#progress">Вернуться к истории</a>'); return; }
  const isWriting = attempt.section === 'writing';
  const level = estimateLevel(percent, test.level);
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">ЕЩЁ ОДИН ШАГ ВПЕРЁД</div><h1>Разберём твой результат</h1><p>${e(test.title)}</p></div><button class="button button-secondary button-small" data-action="print-result">Сохранить в PDF</button></div><div class="result-hero"><div class="result-score" style="--progress:${clamp(percent, 0, 100) * 3.6}deg"><div><strong>${percent}%</strong><small>${isWriting ? 'учебный балл' : 'верных баллов'}</small></div></div><div><span class="badge ${attempt.mode === 'exam' ? 'purple' : 'green'}">${attempt.mode === 'exam' ? 'Экзамен' : 'Тренировка'}${attempt.timedOut ? ' · время истекло' : ''}</span><h1>${percent >= 80 ? 'Хорошая работа. Продолжай расти.' : percent >= 50 ? 'Хорошая основа для следующего шага.' : 'Теперь понятно, что практиковать.'}</h1><p>${isWriting ? `${result.wordCount} слов · четыре критерия` : `${result.correct} из ${result.total} вопросов · ${result.earned} из ${result.maxPoints} баллов`} · ${duration(attempt.durationSeconds)}</p><span class="badge green">${e(level.label)}</span> <span class="small muted">уровень материала ${e(test.level)}</span></div></div>
  <div class="info-box neutral">Учебный ориентир по внутренней шкале Flow. Короткие задания не подтверждают уровень CEFR. ${isWriting ? e(result.limitations) : 'Точные баллы рассчитаны по ключам этого задания; оценка уровня не является официальной.'} <button class="text-button small" data-action="show-method">Как считается балл</button></div>
  ${isWriting ? `<h2>Что уже получается и что улучшить</h2><div class="criterion-grid">${result.criteria.map(criterion => `<div class="criterion"><h3><span>${e(criterion.label)}</span><span>${criterion.score}<span class="muted"> / ${criterion.maxScore}</span></span></h3><div class="progress-track"><span style="width:${criterion.score / criterion.maxScore * 100}%"></span></div><p>${e(criterion.feedback)}</p></div>`).join('')}</div><div class="workspace-grid"><section class="panel"><h2>На следующую попытку</h2><ul class="checklist">${result.suggestions.map(item => `<li>${e(item)}</li>`).join('')}</ul>${result.strengths.length ? `<h3>Сильные стороны</h3><ul class="checklist">${result.strengths.map(item => `<li>${e(item)}</li>`).join('')}</ul>` : ''}</section><section class="panel"><h2>Пример ответа</h2><p class="prose" style="white-space:pre-line;color:var(--ink)">${e(test.sampleAnswer)}</p><details class="detail-box"><summary>Твой сохранённый ответ</summary><p>${e(attempt.writingText) || 'Ответ не был написан.'}</p></details></section></div>` : `<div class="section-heading"><h2>Каждый ответ — новая подсказка</h2><span class="small muted">${result.total - result.correct} ошибок</span></div>${result.items.map((item, index) => { const question = test.questions.find(question => question.id === item.id); return `<article class="review-item ${item.correct ? '' : 'incorrect'}"><span class="badge ${item.correct ? 'green' : 'red'}">${item.correct ? 'Верно' : 'Ошибка'} · ${item.earned}/${item.points}</span><h3>${index + 1}. ${e(item.prompt)}</h3><div class="review-answer"><span>Твой ответ: <b>${e(answerLabel(question, item.userAnswer))}</b></span>${!item.correct ? `<span>Правильный: <b>${e(item.acceptedAnswers.map(answer => answerLabel(question, answer)).join(' / '))}</b></span>` : ''}</div><p>${e(item.explanation)}</p></article>`; }).join('')}${attempt.section === 'listening' ? `<section class="panel" style="margin-top:24px"><h2>Транскрипт аудио</h2><p class="prose" lang="en" style="white-space:pre-line;color:var(--ink)">${e(test.transcript)}</p></section>` : `<details class="detail-box"><summary>Текст задания</summary>${test.passage.map(paragraph => `<p>${e(paragraph)}</p>`).join('')}</details>`}`}
  <div class="button-group" style="margin-top:26px"><button class="button" data-action="start-test" data-section="${attempt.section}" data-id="${e(test.id)}">Попробовать ещё раз</button><a class="button button-secondary" href="#${attempt.section}">Другие задания</a><a class="text-button" href="#progress">Вся история</a></div>${store.profile ? '' : '<div class="info-box warning">Это гостевая попытка. Создай профиль сейчас, чтобы сохранить результат после перезагрузки. <button class="text-button" data-action="register">Создать профиль</button></div>'}`;
}

// ——— Словарь: пропустить = удалить из круга, повторить = конец очереди. ———
function deckWords() {
  const base = deck.source === 'saved' ? store.data.savedWords : data.vocabulary;
  return base.filter(word => deck.category === 'all' || word.category === deck.category);
}
function resetDeck() {
  const words = deckWords();
  deck.queue = [...words];
  deck.removed = 0;
  deck.total = words.length;
  deck.flipped = false;
  deck.ready = true;
}
function renderVocabulary() {
  if (!deck.ready) resetDeck();
  const categories = [...new Set((deck.source === 'saved' ? store.data.savedWords : data.vocabulary).map(word => word.category).filter(Boolean))];
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">СЛОВА, КОТОРЫЕ ОСТАНУТСЯ С ТОБОЙ</div><h1>Твой словарный запас растёт.</h1><p>Поверни карточку. Вспомни перевод. Сделай слово своим.</p></div><button class="button button-secondary button-small" data-action="add-word">${icon('plus')}Добавить слово</button></div><div class="filter-tabs" role="group" aria-label="Источник карточек"><button class="filter-tab ${deck.source === 'all' ? 'active' : ''}" data-action="deck-source" data-value="all" aria-pressed="${deck.source === 'all'}">Все слова · ${data.vocabulary.length}</button><button class="filter-tab ${deck.source === 'saved' ? 'active' : ''}" data-action="deck-source" data-value="saved" aria-pressed="${deck.source === 'saved'}">Мой словарь · ${store.data.savedWords.length}</button></div>
  <div class="vocab-layout"><section class="panel deck-panel"><div class="deck-toolbar"><span>Карточки · EN / RU / UZ</span><select id="deck-category" aria-label="Категория слов"><option value="all">Все темы</option>${categories.map(category => `<option value="${e(category)}" ${deck.category === category ? 'selected' : ''}>${e(category)}</option>`).join('')}</select></div><div id="flashcard-area"></div></section><aside class="vocab-aside"><section class="panel"><div class="panel-title"><h2>У каждого слова свой момент</h2></div><div class="word-mini"><div><strong>Пропустить</strong><small>Убрать из текущего круга.</small></div>${icon('check')}</div><div class="word-mini"><div><strong>Повторить позже</strong><small>Вернуть в конец очереди.</small></div>${icon('replay')}</div><p class="small muted" style="margin:18px 0 0">В круге можно повторять слова сколько угодно. Если осталось одно, оно появится снова.</p></section><section class="panel" style="margin-top:18px"><div class="panel-title"><h2>Твои находки</h2><span>${store.data.savedWords.length}</span></div><div class="word-mini-list">${store.data.savedWords.length ? store.data.savedWords.slice(-4).reverse().map(word => `<div class="word-mini"><div><strong>${e(word.word)}</strong><small>${e(word.ru || 'Добавь перевод')}</small></div><span class="badge">${e(word.level ?? 'EN')}</span></div>`).join('') : '<p class="small muted">Выделяй слова в Reading или добавляй их вручную. Они появятся здесь.</p>'}</div></section></aside></div>
  ${deck.source === 'saved' && store.data.savedWords.length ? `<section class="panel" style="margin-top:25px"><div class="panel-title"><h2>Мой словарь</h2><span>${store.data.savedWords.length} записей</span></div><div class="table-scroll"><table class="word-table"><thead><tr><th>English</th><th>Русский</th><th>O‘zbekcha</th><th>Действия</th></tr></thead><tbody>${store.data.savedWords.map(word => `<tr><td><strong>${e(word.word)}</strong></td><td>${e(word.ru || '—')}</td><td>${e(word.uz || '—')}</td><td><button class="icon-button" data-action="edit-word" data-id="${e(word.id)}" aria-label="Изменить ${e(word.word)}">${icon('pen')}</button><button class="icon-button" data-action="remove-word" data-id="${e(word.id)}" aria-label="Удалить ${e(word.word)}">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
  renderFlashcard();
}
function renderFlashcard() {
  const area = $('#flashcard-area');
  if (!area) return;
  if (deck.source === 'all' && errors.vocabulary) { area.innerHTML = errorState('vocabulary'); return; }
  const word = deck.queue[0];
  if (!word) { area.innerHTML = emptyState(deck.total ? 'Круг завершён. Отличная работа!' : deck.source === 'saved' ? 'Здесь будут твои слова' : 'В этой теме пока нет слов', deck.total ? 'Можно пройти ещё один круг или вернуться к другим навыкам.' : 'Выбери другую тему или добавь свои слова.', `<button class="button" data-action="${deck.total ? 'reset-deck' : 'add-word'}">${deck.total ? 'Новый круг' : 'Добавить слово'}</button>`); return; }
  area.innerHTML = `<button class="flashcard ${deck.flipped ? 'flipped' : ''}" data-action="flip-card" aria-label="${deck.flipped ? `Переводы: ${e(word.ru || 'не указан')}; ${e(word.uz || 'не указан')}. Показать английское слово.` : `${e(word.word)}. Нажми, чтобы открыть перевод.`}" aria-pressed="${deck.flipped}"><span class="flashcard-inner"><span class="flashcard-face flashcard-front" aria-hidden="${deck.flipped}"><span class="badge green">${e(word.level ?? 'Твоё слово')} · ${e(word.category ?? 'Personal')}</span><span class="flashcard-word" lang="en">${e(word.word)}</span><span class="flashcard-phonetic">${e(word.phonetic ?? '')}</span><span class="flashcard-instruction">${icon('replay')} Нажми, чтобы увидеть перевод</span></span><span class="flashcard-face flashcard-back" aria-hidden="${!deck.flipped}"><span class="flashcard-translations"><span class="translation"><span class="language-badge">RU</span><span>${e(word.ru || 'Перевод пока не добавлен')}</span></span><span class="translation"><span class="language-badge">UZ</span><span lang="uz">${e(word.uz || 'Tarjima hali qo‘shilmagan')}</span></span></span>${word.example ? `<span class="flashcard-example" lang="en">${e(word.example)}</span>` : ''}</span></span></button><div class="deck-actions"><button class="button button-secondary" data-action="skip-word">${icon('check')}Пропустить</button><button class="button" data-action="repeat-word">${icon('replay')}Повторить позже</button></div><div class="deck-speak"><button class="text-button" data-action="speak-word">${icon('volume')}Послушать</button><button class="text-button" data-action="save-deck-word">${icon('plus')}В мой словарь</button></div><div class="vocab-progress"><span style="width:${deck.total ? deck.removed / deck.total * 100 : 0}%"></span></div><p class="vocab-caption">Осталось в круге: ${deck.queue.length} · Убрано: ${deck.removed} из ${deck.total}</p>`;
}
function wordDialog(word = {}, editId = '') {
  showDialog(editId ? 'Твоё слово' : 'Сохраним новое слово', `<p class="dialog-intro">Для слов из набора перевод подставится автоматически. Для остальных можно добавить свой перевод сейчас или позже.</p><form id="word-form" data-edit-id="${e(editId)}" class="profile-form"><label>English<input name="word" value="${e(word.word ?? '')}" lang="en" required maxlength="100" placeholder="Например, resilient" autocomplete="off"></label><div class="form-two"><label>Русский<input name="ru" value="${e(word.ru ?? '')}" maxlength="200" placeholder="Перевод"></label><label>O‘zbekcha<input name="uz" value="${e(word.uz ?? '')}" maxlength="200" placeholder="Tarjima"></label></div><label>Пример на английском<textarea name="example" rows="2" maxlength="500">${e(word.example ?? '')}</textarea></label><p class="form-error" id="word-error"></p><div class="dialog-actions" style="margin:0"><button class="button button-secondary" type="button" data-action="close-dialog">Отмена</button><button class="button" type="submit">Сохранить слово</button></div></form>`);
}
function saveSelectedWord() {
  const text = selectedWord.trim();
  $('#selection-tool').hidden = true;
  if (!text) return;
  const known = data.vocabulary.find(word => normalizeAnswer(word.word) === normalizeAnswer(text));
  if (known) { const added = store.saveWord({ ...known, source: session?.testId ?? 'reading' }); toast(added ? `«${known.word}» добавлено с двумя переводами` : 'Это слово уже есть в твоём словаре'); }
  else wordDialog({ word: text });
  window.getSelection()?.removeAllRanges();
}

// ——— История и расчёт. Среднее трёх разделов не заменяет полный экзамен. ———
function renderProgress() {
  const stats = store.stats;
  const attempts = [...store.data.attempts].sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">КАЖДЫЙ ШАГ ИМЕЕТ ЗНАЧЕНИЕ</div><h1>Твой прогресс, в деталях.</h1><p>Замечай регулярность и возвращайся к тому, что стоит повторить.</p></div><button class="button button-secondary button-small" data-action="export-progress">${icon('download')}Экспорт</button></div>${statsCards()}<div class="dashboard-middle">${weeklyPanel()}${goalPanel()}</div><div class="section-progress">${SECTION_KEYS.map(section => { const item = stats.sections[section]; return `<section class="panel"><h3>${icon(META[section].icon)}${META[section].name}</h3><p>${item.count} попыток · ${item.averagePercent === null ? 'Пока нет результатов' : `в среднем ${Math.round(item.averagePercent)}%`}</p><div class="progress-track"><span style="width:${item.averagePercent ?? 0}%"></span></div></section>`; }).join('')}</div><section class="panel"><div class="panel-title"><h2>История попыток</h2><span>${attempts.length} записей</span></div>${attempts.length ? `<div class="table-scroll"><table class="history-table"><thead><tr><th>Задание</th><th>Когда</th><th>Режим</th><th>Баллы</th><th>Время</th><th>Разбор</th></tr></thead><tbody>${attempts.map(attempt => `<tr><td><strong>${e(attempt.title ?? attempt.testId)}</strong><small>${META[attempt.section]?.name ?? e(attempt.section)}</small></td><td>${dateLabel(attempt.completedAt, true)}</td><td><span class="badge ${attempt.mode === 'exam' ? 'purple' : 'green'}">${attempt.mode === 'exam' ? 'Экзамен' : 'Тренировка'}</span></td><td><strong>${attempt.percent}%</strong></td><td>${duration(attempt.durationSeconds)}</td><td><a class="text-button" href="#result/${encodeURIComponent(attempt.id)}">Открыть</a></td></tr>`).join('')}</tbody></table></div>` : emptyState('Первый результат ещё впереди', 'Заверши любое задание — здесь появятся дата, время, балл и подробный разбор.', '<a class="button" href="#reading">Выбрать Reading</a>')}</section><p class="small muted" style="margin-top:18px">Учитывается активное время в заданиях и карточках: вкладка видна и находится в фокусе. После 2 минут без действий счётчик активности приостанавливается; для продолжающейся озвучки действует исключение.</p>${!store.profile ? '<div class="info-box warning">Сейчас ты в гостевом режиме. <button class="text-button" data-action="register">Создай профиль</button>, чтобы сохранить историю.</div>' : ''}`;
}
function renderCalculator() {
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">ПОНИМАЙ, ГДЕ ТЫ СЕЙЧАС</div><h1>Ориентир для следующего шага.</h1><p>Сравни результаты навыков по внутренней учебной шкале Flow.</p></div></div><div class="calculator-layout"><section class="panel"><div class="panel-title"><h2>Результаты по навыкам</h2><button class="text-button" data-action="fill-calculator">Из моей истории</button></div><p class="small muted">Введи проценты и уровень материала. Пропущенный раздел оставь пустым.</p><div class="calc-head"><span>Навык</span><span>Баллы, %</span><span>Материал</span></div><form id="calculator-form">${SECTION_KEYS.map(section => `<div class="calc-row"><label for="calc-${section}">${icon(META[section].icon)}${META[section].name}</label><input type="number" min="0" max="100" step="1" id="calc-${section}" name="${section}" placeholder="—" inputmode="decimal" aria-label="${META[section].name}: процент"><select id="calc-level-${section}" aria-label="Уровень материала ${META[section].name}">${CEFR_LEVELS.map(level => `<option value="${level}" ${level === 'B2' ? 'selected' : ''}>${level}</option>`).join('')}</select></div>`).join('')}<div class="calc-row"><span class="small muted">${icon('mic')} Speaking</span><span class="badge">Скоро</span><span class="small muted">—</span></div><div class="button-group" style="margin-top:23px"><button class="button button-wide" type="submit">Рассчитать ориентир</button></div><p class="form-error" id="calc-error" hidden></p></form></section><section class="panel" id="calculator-result"><div class="calc-result"><span class="badge green">Учебный прогноз</span><div class="calc-result-level">—</div><h2>У каждого навыка свой темп</h2><p>Заполни результаты слева, чтобы увидеть средний балл и профиль навыков.</p><div class="scale-list">${CEFR_LEVELS.map(level => `<span>${level}</span>`).join('')}</div></div></section></div><div class="info-box neutral">Калькулятор показывает среднее процентов с одинаковым весом, а условный общий ориентир ограничивает самым слабым из введённых навыков. Speaking пока отсутствует — это неполный профиль, а не официальный общий уровень CEFR или балл IELTS. <button class="text-button small" data-action="show-method">Правила оценивания</button></div>`;
}
function calculate() {
  const values = SECTION_KEYS.map(section => ({ section, text: $(`#calc-${section}`).value, ceiling: $(`#calc-level-${section}`).value })).filter(item => item.text !== '');
  const error = $('#calc-error');
  if (!values.length || values.some(item => !Number.isFinite(Number(item.text)) || Number(item.text) < 0 || Number(item.text) > 100)) { error.textContent = 'Введите хотя бы один результат от 0 до 100.'; error.hidden = false; return; }
  error.hidden = true;
  const sections = values.map(item => ({ ...item, value: Number(item.text), estimate: estimateLevel(Number(item.text), item.ceiling) }));
  const average = Math.round(sections.reduce((sum, item) => sum + item.value, 0) / sections.length);
  const weakest = Math.min(...sections.map(item => CEFR_LEVELS.indexOf(item.estimate.level)));
  const level = weakest >= 0 ? CEFR_LEVELS[weakest] : null;
  $('#calculator-result').innerHTML = `<div class="calc-result"><span class="badge green">Неполный профиль · ${sections.length} из 4 навыков</span><div class="calc-result-level">${level ?? '—'}</div><div class="calc-result-score">${average}% · средний учебный балл</div><p>${level ? 'Условный общий ориентир по введённым навыкам.' : 'Недостаточно данных для общего ориентира.'}</p><div class="scale-list">${CEFR_LEVELS.map(item => `<span class="${level === item ? 'current' : ''}">${item}</span>`).join('')}</div>${sections.map(item => `<div class="word-mini"><strong>${META[item.section].name}</strong><span class="badge">${e(item.estimate.label)} · ${item.value}%</span></div>`).join('')}</div>`;
}

// ——— Локальная регистрация и резервные копии. Пароли не имитируются. ———
function profileForm(profile = null, creating = false) {
  profileAvatar = profile?.avatar ?? 'mint';
  return `<form id="${creating ? 'register-form' : 'profile-form'}" class="profile-form"><label>Как тебя зовут?<input name="name" value="${e(profile?.name ?? '')}" required maxlength="40" placeholder="Твоё имя" autocomplete="given-name"></label><div class="form-two"><label>Уровень, к которому идёшь<select name="target">${CEFR_LEVELS.map(level => `<option value="${level}" ${(profile?.target ?? 'B2') === level ? 'selected' : ''}>${level}</option>`).join('')}</select></label><label>Цель на день, минут<input name="dailyGoal" type="number" required min="5" max="180" step="1" value="${profile?.dailyGoal ?? 20}"></label></div><fieldset><legend class="small">Выбери настроение профиля</legend><div class="avatar-options">${[['mint', 'Мята'], ['violet', 'Лаванда'], ['peach', 'Персик'], ['blue', 'Небо']].map(([color, label]) => `<button class="avatar-choice ${profileAvatar === color ? 'selected' : ''}" type="button" data-action="choose-avatar" data-value="${color}" aria-label="${label}" aria-pressed="${profileAvatar === color}"><span class="avatar ${color}">${icon(color === 'mint' ? 'leaf' : color === 'violet' ? 'sparkle' : color === 'peach' ? 'sun' : 'globe')}</span></button>`).join('')}</div></fieldset><p class="form-error" id="profile-error"></p><button class="button" type="submit">${creating ? 'Создать мой профиль' : 'Сохранить изменения'}</button></form>`;
}
function registerDialog() {
  showDialog('Твой английский. Твой Flow.', '<p class="dialog-intro">Профиль сохраняет цель, время и результаты на этом устройстве. Вход в локальный профиль — без пароля.</p>' + profileForm(null, true));
}
function renderProfile() {
  const profile = store.profile;
  const profiles = store.state.profiles;
  view.innerHTML = `<div class="page-heading"><div><h1>Твоё пространство.</h1><p>Настрой цель и сделай обучение своим.</p></div></div><div class="profile-grid"><section class="panel">${profile ? `<div class="profile-info">${avatarMarkup(profile, true)}<div><h2>${e(profile.name)}</h2><p>В потоке с ${dateLabel(profile.createdAt)} · цель ${e(profile.target)}</p></div></div>${profileForm(profile)}` : `<div class="profile-info">${avatarMarkup(null, true)}<div><h2>Привет, будущий ты.</h2><p>Создай профиль для своего прогресса.</p></div></div>${profileForm(null, true)}`}<div class="info-box neutral">Это локальный профиль браузера, без серверной регистрации. Он доступен любому, кто пользуется этим браузером. Для переноса на другое устройство экспортируй резервную копию.</div>${profile ? '<button class="text-button" data-action="logout">Выйти из профиля</button>' : ''}</section><aside><section class="panel"><div class="panel-title"><h2>Профили на устройстве</h2><button class="icon-button" data-action="register" aria-label="Добавить профиль">${icon('plus')}</button></div><div class="local-profile-list">${profiles.length ? profiles.map(item => `<button class="local-profile-button" data-action="login" data-id="${e(item.id)}">${avatarMarkup(item)}<span class="profile-desc"><strong>${e(item.name)}</strong><small>Цель ${e(item.target)}</small></span>${profile?.id === item.id ? '<span class="badge green">Активен</span>' : '<span class="small muted">Войти</span>'}</button>`).join('') : '<p class="small muted">Твой первый профиль появится здесь.</p>'}</div></section><section class="panel" style="margin-top:22px"><h2>Копия твоего прогресса</h2><p class="small muted">История, слова и черновики в одном JSON-файле.</p><div class="backup-actions"><button class="button button-secondary" data-action="export-progress">${icon('download')}Скачать резервную копию</button><button class="button button-secondary" data-action="import-progress">${icon('upload')}Загрузить копию</button><input type="file" id="backup-file" accept="application/json,.json" hidden></div></section></aside></div>`;
}
function switchProfile(id) {
  saveDraft(); flushActivity(); speech.stop(); session = null;
  id ? store.login(id) : store.logout();
  activeOwnerId = store.profile?.id ?? null;
  deck.ready = false; lastResult = null; closeDialog(); profileUI();
  navigate('dashboard');
  toast(id ? `С возвращением, ${store.profile.name}` : 'Ты вышел из профиля. Результаты сохранены.');
}
function exportProgress() {
  saveDraft(); flushActivity();
  const blob = new Blob([store.exportData()], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = `cefr-flow-progress-${localDateKey()}.json`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Резервная копия подготовлена');
}
function renderSpeaking() {
  view.innerHTML = `<div class="page-heading"><div><div class="eyebrow">СЛЕДУЮЩАЯ ГЛАВА FLOW</div><h1>Speaking</h1><p>Место для твоего уверенного голоса.</p></div></div><section class="speaking-coming"><div class="speaking-orbit"><span class="skill-symbol violet">${icon('mic')}</span></div><span class="badge purple">В разработке · Скоро появится</span><h1>Твоим мыслям нужен голос.</h1><p>Мы готовим пространство для разговорной практики. Пока можно развивать словарный запас и тренировать понимание речи.</p><div class="button-group"><a class="button" href="#listening">Практиковать Listening</a><a class="button button-secondary" href="#vocabulary">Открыть Vocabulary</a></div></section>`;
}
function methodDialog() {
  showDialog('Как устроен CEFR Flow', `<div class="prose"><h3>Учиться в своём ритме</h3><p>В «Тренировке» нет ограничения времени, доступны подсказки и проверка вопросов. В «Экзамене» отсчитывается время по часам устройства, ответы проверяются в конце. После перезагрузки экзамен продолжится с тем же сроком, когда ты откроешь черновик.</p><h3>Точный балл, ориентировочный уровень</h3><p>Reading и Listening: сумма баллов за верные ответы делится на все возможные баллы. Регистр и лишние пробелы не влияют на проверку. Writing: четыре объяснимых критерия по 25 баллов; это поверхностный анализ, который не умеет достоверно проверять грамматику, смысл и качество аргументов.</p><table class="method-table"><thead><tr><th>Учебный балл</th><th>Условный ориентир</th></tr></thead><tbody><tr><td>Менее 20%</td><td>Недостаточно данных</td></tr>${[['20–39%', 'A1'], ['40–54%', 'A2'], ['55–69%', 'B1'], ['70–84%', 'B2'], ['85–94%', 'C1'], ['95–100%', 'C2']].map(([range, level]) => `<tr><td>${range}</td><td>${level}</td></tr>`).join('')}</tbody></table><p>Это внутренние пороги приложения, а не официальное соответствие CEFR. Ориентир ограничен уровнем материала: успешное задание B1 не подтверждает C1. Низкий балл на B2 тоже не доказывает уровень A1. Для объективного определения уровня нужны валидированный экзамен и оценка продуктивных навыков специалистом.</p><p><a href="https://relang.ecml.at/en/FAQ" target="_blank" rel="noopener noreferrer">Почему проценты нельзя просто перевести в CEFR</a> · <a href="https://www.coe.int/en/web/common-european-framework-reference-languages/assessment" target="_blank" rel="noopener noreferrer">Council of Europe: оценивание</a></p><h3>Время и серия дней</h3><p>Считается активное время в тестах и карточках, когда вкладка открыта, видна и в фокусе. После 2 минут без действий отсчёт останавливается, кроме продолжающегося прослушивания. Серия — последовательные локальные даты с активностью или завершённым тестом. Время экзамена идёт независимо от счётчика активности.</p><h3>Профиль остаётся у тебя</h3><p>Имя, аватар, цель, черновики, слова и результаты сохраняются в localStorage этого браузера. Локальный вход не является защищённой авторизацией. Очистка данных браузера удалит прогресс — резервную копию можно скачать в профиле. Гостевой прогресс временный; создание профиля переносит его.</p><h3>Если нет голоса или данных</h3><p>В Listening выбери английский голос устройства. Если он отсутствует, добавь английский голос в систему и обнови страницу. Для загрузки JSON нужен HTTP-сервер: открытие HTML двойным щелчком не подходит.</p></div>`, '<button class="button" data-action="close-dialog">Всё понятно</button>');
}

// ——— Audio controller only touches its own DOM, never re-renders answers. ———
function updateVoiceOptions() {
  const select = $('#voice-select');
  if (!select) return;
  const voices = speech.voices;
  select.innerHTML = voices.length ? voices.map(voice => `<option value="${e(voice.voiceURI)}" ${selectedVoice === voice.voiceURI ? 'selected' : ''}>${e(voice.name)} · ${e(voice.lang)}</option>`).join('') : '<option value="">Английский голос пока не загружен</option>';
  if (!selectedVoice && voices.length) { const preferred = voices.find(voice => /^en-GB/i.test(voice.lang)) ?? voices[0]; selectedVoice = preferred.voiceURI; select.value = selectedVoice; }
  select.disabled = !voices.length;
}
function updateAudioUI(state) {
  const button = $('#audio-toggle');
  if (button) {
    button.innerHTML = icon(state.status === 'playing' ? 'pause' : 'play');
    button.setAttribute('aria-label', state.status === 'playing' ? 'Пауза' : state.status === 'paused' ? 'Продолжить аудио' : 'Воспроизвести аудио');
    $('#audio-wave')?.classList.toggle('playing', state.status === 'playing');
    const status = $('#audio-status');
    if (status) status.textContent = state.message || (state.status === 'playing' ? `Озвучка · ${Math.round(state.progress * 100)}% текста` : state.status === 'ended' ? 'Прослушивание завершено. Можно повторить.' : state.status === 'paused' ? 'Пауза. Продолжи, когда будешь готов.' : 'Нажми Play, когда будешь готов.');
    updateVoiceOptions();
  } else if (state.status === 'error') toast(state.message || 'Не удалось запустить английскую озвучку.');
}
function playListening(restart = false) {
  if (!session || session.section !== 'listening') return;
  speechPurpose = 'listening';
  if (!restart && speech.status === 'playing') { speech.pause(); return; }
  if (!restart && speech.status === 'paused') { speech.resume(); return; }
  const test = findTest('listening', session.testId);
  speech.play(test.transcript, { rate: audioRate, lang: test.audioLang, voiceURI: selectedVoice || null });
}

// ——— Маршруты и делегированные события: не требуется повторная привязка. ———
function navigate(route) {
  if (location.hash === `#${route}`) routeChanged();
  else location.hash = route;
}
function closeMenu() {
  $('#sidebar').inert = window.innerWidth <= 760;
  $('#sidebar').classList.remove('open'); $('#menu-scrim').hidden = true; $('#open-menu').setAttribute('aria-expanded', 'false');
}
function routeChanged() {
  const parts = location.hash.replace(/^#/, '').split('/');
  const next = parts[0] || 'dashboard';
  if (currentRoute === 'test') saveDraft();
  if (next !== currentRoute || next === 'test') speech.stop();
  flushActivity();
  $('#selection-tool').hidden = true;
  closeMenu();
  currentRoute = next;
  if (next === 'test') {
    const section = parts[1]; let id;
    try { id = decodeURIComponent(parts[2] ?? ''); } catch { id = ''; }
    if (!SECTION_KEYS.includes(section) || !findTest(section, id)) { currentRoute = 'dashboard'; renderDashboard(); }
    else {
      if (!session || session.testId !== id || session.section !== section || session.profileId !== (store.profile?.id ?? null)) {
        const draft = store.data.drafts[id];
        if (validDraft(draft, section, id)) session = { ...draft, answers: { ...draft.answers }, hints: draft.hints ?? {}, checked: draft.checked ?? {}, profileId: store.profile?.id ?? null };
        else { currentRoute = section; renderCatalog(section); beginDialog(section, id); navUI(); return; }
      }
      renderSession();
      if (session?.mode === 'exam' && Date.now() >= session.deadline) { finishSession(true); return; }
    }
  } else if (next === 'result') {
    let id; try { id = decodeURIComponent(parts[1] ?? ''); } catch { id = ''; }
    lastResult = store.data.attempts.find(attempt => attempt.id === id) ?? (lastResult?.id === id ? lastResult : null);
    if (lastResult) renderResult(lastResult); else view.innerHTML = emptyState('Эта попытка не найдена', 'Проверь, что открыт нужный профиль. Гостевые попытки исчезают после перезагрузки.', '<a class="button" href="#progress">Мой прогресс</a>');
  } else if (SECTION_KEYS.includes(next) || next === 'all') renderCatalog(next);
  else if (next === 'vocabulary') renderVocabulary();
  else if (next === 'speaking') renderSpeaking();
  else if (next === 'progress') renderProgress();
  else if (next === 'calculator') renderCalculator();
  else if (next === 'profile') renderProfile();
  else { currentRoute = 'dashboard'; renderDashboard(); }
  navUI(); profileUI(); view.classList.remove('fade-in'); void view.offsetWidth; view.classList.add('fade-in');
  window.scrollTo({ top: 0, behavior: 'instant' });
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id, section, value, route } = button.dataset;
  try {
    if (!reconcileProfile()) return;
    if (action === 'close-dialog') closeDialog();
    else if (action === 'navigate') navigate(route);
    else if (action === 'profile') navigate('profile');
    else if (action === 'register') registerDialog();
    else if (action === 'show-method') methodDialog();
    else if (action === 'start-test') beginDialog(section, id);
    else if (action === 'resume-test') resumeSession(section, id);
    else if (action === 'leave-test') { saveDraft(); navigate(session.section); toast(store.profile ? 'Черновик сохранён. Продолжить можно из каталога.' : 'Гостевой черновик доступен до перезагрузки страницы.'); }
    else if (action === 'finish-test') confirmFinish();
    else if (action === 'submit-test') finishSession();
    else if (action === 'check-question') { if (!String(session.answers[id] ?? '').trim()) { toast('Сначала выбери или напиши ответ'); return; } session.checked[id] = true; renderQuestionFeedback(id); scheduleDraft(); }
    else if (action === 'question-hint') { session.hints[id] = !session.hints[id]; renderQuestionFeedback(id); scheduleDraft(); }
    else if (action === 'filter-status') { catalog.status = value; $$('.filter-tab').forEach(tab => { tab.classList.toggle('active', tab.dataset.value === value); tab.setAttribute('aria-pressed', String(tab.dataset.value === value)); }); renderCatalogResults(currentRoute); }
    else if (action === 'reset-filters') { catalog = { query: '', category: 'all', type: 'all', status: 'all' }; renderCatalog(currentRoute); }
    else if (action === 'retry-data') retryData(section);
    else if (action === 'audio-toggle') playListening();
    else if (action === 'audio-restart') playListening(true);
    else if (action === 'flip-card') { deck.flipped = !deck.flipped; const card = $('.flashcard'); card.classList.toggle('flipped', deck.flipped); card.setAttribute('aria-pressed', String(deck.flipped)); card.setAttribute('aria-label', deck.flipped ? `Переводы: ${deck.queue[0].ru || 'не указан'}; ${deck.queue[0].uz || 'не указан'}. Показать слово.` : `${deck.queue[0].word}. Показать перевод.`); $('.flashcard-front').setAttribute('aria-hidden', String(deck.flipped)); $('.flashcard-back').setAttribute('aria-hidden', String(!deck.flipped)); }
    else if (action === 'skip-word' || action === 'repeat-word') { speech.stop(); const word = deck.queue.shift(); if (!word) return; if (action === 'repeat-word') { deck.queue.push(word); if (deck.queue.length === 1) toast('В круге осталось одно слово — повторим его ещё раз.'); } else deck.removed += 1; deck.flipped = false; renderFlashcard(); }
    else if (action === 'reset-deck') { resetDeck(); renderFlashcard(); }
    else if (action === 'deck-source') { deck.source = value; deck.category = 'all'; resetDeck(); renderVocabulary(); }
    else if (action === 'speak-word') { speechPurpose = 'word'; speech.play(deck.queue[0]?.word ?? '', { rate: .85, lang: 'en-GB' }); }
    else if (action === 'save-deck-word') { const word = deck.queue[0]; if (word) { const added = store.saveWord(word); toast(added ? `«${word.word}» добавлено в твой словарь` : 'Это слово уже сохранено'); renderVocabulary(); } }
    else if (action === 'add-word') wordDialog();
    else if (action === 'edit-word') wordDialog(store.data.savedWords.find(word => word.id === id), id);
    else if (action === 'remove-word') { const word = store.data.savedWords.find(word => word.id === id); showDialog('Удалить слово?', `<p class="dialog-intro">«${e(word?.word)}» исчезнет из твоего словаря. Его можно будет добавить снова.</p>`, `<button class="button button-secondary" data-action="close-dialog">Оставить</button><button class="button button-danger" data-action="confirm-remove-word" data-id="${e(id)}">Удалить</button>`); }
    else if (action === 'confirm-remove-word') { store.removeWord(id); deck.queue = deck.queue.filter(word => word.id !== id); deck.total = Math.max(deck.removed, deck.total - 1); closeDialog(); renderVocabulary(); toast('Слово удалено из личного словаря'); }
    else if (action === 'choose-avatar') { profileAvatar = value; $$('.avatar-choice').forEach(choice => { choice.classList.toggle('selected', choice.dataset.value === value); choice.setAttribute('aria-pressed', String(choice.dataset.value === value)); }); }
    else if (action === 'login') switchProfile(id);
    else if (action === 'logout') switchProfile(null);
    else if (action === 'export-progress') exportProgress();
    else if (action === 'import-progress') { if (!store.profile) { toast('Сначала создай или открой локальный профиль'); return; } $('#backup-file')?.click(); }
    else if (action === 'confirm-import') { flushActivity(); clearTimeout(draftTimeout); session = null; store.importData(pendingImport); pendingImport = null; deck.ready = false; closeDialog(); routeChanged(); toast('Прогресс восстановлен из копии'); }
    else if (action === 'fill-calculator') { SECTION_KEYS.forEach(key => { const latest = store.stats.sections[key].latest; $(`#calc-${key}`).value = latest?.percent ?? ''; $(`#calc-level-${key}`).value = latest?.level ?? 'B2'; }); if (store.data.attempts.length) calculate(); else toast('Сначала заверши хотя бы одно задание'); }
    else if (action === 'print-result') window.print();
  } catch (error) { toast(error.message || 'Не удалось выполнить действие'); storageNotice(); }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'catalog-search') { catalog.query = target.value; renderCatalogResults(currentRoute); }
  if (target.dataset.question && session) {
    session.answers[target.dataset.question] = target.value;
    delete session.checked[target.dataset.question];
    if (session.mode === 'practice') renderQuestionFeedback(target.dataset.question);
    const test = findTest(session.section, session.testId);
    $('#answered-count').textContent = `Ответов: ${test.questions.filter(question => String(session.answers[question.id] ?? '').trim()).length} из ${test.questions.length}`;
    scheduleDraft();
  }
  if (target.id === 'writing-answer' && session) { session.writingText = target.value; updateWritingCount(); scheduleDraft(); }
});

document.addEventListener('change', async event => {
  const target = event.target;
  if (target.id === 'category-filter') { catalog.category = target.value; renderCatalogResults(currentRoute); }
  else if (target.id === 'type-filter') { catalog.type = target.value; renderCatalogResults(currentRoute); }
  else if (target.id === 'deck-category') { deck.category = target.value; resetDeck(); renderFlashcard(); }
  else if (target.id === 'audio-rate') { audioRate = Number(target.value); speech.setRate(audioRate); }
  else if (target.id === 'voice-select') { selectedVoice = target.value; if (speech.status === 'playing' || speech.status === 'paused') { speech.stop(); toast('Голос изменён. Нажми Play, чтобы начать с новым голосом.'); } }
  else if (target.id === 'backup-file') {
    const file = target.files[0]; target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('Резервная копия должна быть меньше 8 МБ'); return; }
    try { pendingImport = await file.text(); JSON.parse(pendingImport); showDialog('Восстановить резервную копию?', `<p class="dialog-intro">История, словарь, активность и черновики текущего профиля будут заменены данными из «${e(file.name)}». Имя, аватар и цель останутся прежними.</p>`, '<button class="button button-secondary" data-action="close-dialog">Отмена</button><button class="button" data-action="confirm-import">Заменить мой прогресс</button>'); }
    catch { toast('Не удалось прочитать JSON-файл. Текущие данные не изменены.'); }
  }
});

document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const values = new FormData(form);
  try {
    if (!reconcileProfile()) return;
    if (form.id === 'global-search') { catalog = { query: String(values.get('query') ?? $('#global-query').value), category: 'all', type: 'all', status: 'all' }; navigate('all'); $('#global-query').blur(); }
    else if (form.id === 'start-form') { if (pendingStart) startSession(pendingStart.section, pendingStart.id, values.get('mode')); }
    else if (form.id === 'register-form' || form.id === 'profile-form') {
      const patch = { name: String(values.get('name')).trim(), target: values.get('target'), avatar: profileAvatar, dailyGoal: Number(values.get('dailyGoal')) };
      if (form.id === 'register-form') {
        const wasGuest = !store.profile;
        saveDraft(); flushActivity(); speech.stop();
        store.createProfile(patch);
        activeOwnerId = store.profile.id;
        if (wasGuest && session) { session.profileId = store.profile.id; saveDraft(); }
        else { clearTimeout(draftTimeout); session = null; lastResult = null; }
        deck.ready = false;
      }
      else store.updateProfile(patch);
      closeDialog(); profileUI(); routeChanged(); toast('Профиль сохранён. Хорошей практики!');
    } else if (form.id === 'word-form') {
      const name = String(values.get('word')).trim();
      if (!name) throw new Error('Напиши английское слово или фразу.');
      const editId = form.dataset.editId;
      const existing = data.vocabulary.find(word => normalizeAnswer(word.word) === normalizeAnswer(name));
      const old = store.data.savedWords.find(word => word.id === editId);
      const duplicate = store.data.savedWords.find(word => normalizeAnswer(word.word) === normalizeAnswer(name) && word.id !== editId);
      if (duplicate) throw new Error('Это слово уже сохранено. Его можно изменить в разделе «Мой словарь».');
      const word = { ...existing, ...old, id: editId || existing?.id || `word-${uid()}`, word: name, ru: String(values.get('ru')).trim() || existing?.ru || '', uz: String(values.get('uz')).trim() || existing?.uz || '', example: String(values.get('example')).trim() || existing?.example || '', category: old?.category ?? existing?.category ?? 'Personal', source: old?.source ?? session?.testId ?? 'manual' };
      if (editId) store.removeWord(editId);
      store.saveWord(word); closeDialog();
      if (currentRoute === 'vocabulary') { if (deck.source === 'saved') resetDeck(); renderVocabulary(); }
      toast(`«${name}» сохранено`);
    } else if (form.id === 'calculator-form') calculate();
  } catch (error) {
    const output = form.querySelector('.form-error');
    if (output) { output.textContent = error.message; output.hidden = false; } else toast(error.message);
    storageNotice();
  }
});

$('#theme-toggle').addEventListener('click', () => { store.setTheme(store.state.theme === 'dark' ? 'light' : 'dark'); themeUI(); storageNotice(); });
$('#open-menu').innerHTML = icon('menu');
$('#search-icon').innerHTML = icon('search');
$('#open-menu').addEventListener('click', () => { $('#sidebar').inert = false; $('#sidebar').classList.add('open'); $('#menu-scrim').hidden = false; $('#open-menu').setAttribute('aria-expanded', 'true'); $('#close-menu').focus(); });
$('#close-menu').addEventListener('click', () => { closeMenu(); $('#open-menu').focus(); });
$('.skip-link').addEventListener('click', event => { event.preventDefault(); $('#main-content').focus(); $('#main-content').scrollIntoView(); });
window.matchMedia('(max-width:760px)').addEventListener('change', event => { $('#sidebar').inert = event.matches && !$('#sidebar').classList.contains('open'); });
$('#menu-scrim').addEventListener('click', closeMenu);
$('#save-selection').addEventListener('click', saveSelectedWord);
$('#save-selection').addEventListener('pointerdown', event => event.preventDefault());
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (window.innerWidth > 760) $('#global-query').focus(); else { catalog.query = ''; navigate('all'); setTimeout(() => $('#catalog-search')?.focus(), 0); } }
  if (event.key === 'Escape') { closeMenu(); $('#selection-tool').hidden = true; }
});
document.addEventListener('selectionchange', () => {
  const selection = window.getSelection();
  const passage = $('#reading-passage');
  const text = selection?.toString().trim() ?? '';
  if (!passage || !selection?.rangeCount || !passage.contains(selection.anchorNode) || !passage.contains(selection.focusNode) || !text || text.length > 70 || countWords(text) > 4 || !/[a-z]/i.test(text)) { $('#selection-tool').hidden = true; return; }
  selectedWord = text.replace(/^[\s.,;:!?"“”'()]+|[\s.,;:!?"“”'()]+$/g, '');
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const tool = $('#selection-tool');
  tool.hidden = false; tool.style.left = `${clamp(rect.left + rect.width / 2 - 70, 10, window.innerWidth - 160)}px`; tool.style.top = `${clamp(rect.top - 43, 10, window.innerHeight - 50)}px`;
});
window.addEventListener('scroll', () => { $('#selection-tool').hidden = true; }, { passive: true });
dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(); } });

// Активность не равна таймеру экзамена. Фоновое/спящее окно не даёт учебных минут.
function markInteraction() { lastInteraction = Date.now(); }
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(name => document.addEventListener(name, markInteraction, { passive: true }));
function reconcileProfile() {
  store.refresh();
  const actualOwner = store.profile?.id ?? null;
  if (actualOwner === activeOwnerId) return true;
  // Profile switches in another tab cannot move an old session to its new owner.
  clearTimeout(draftTimeout); session = null; activityPending = 0;
  activeOwnerId = actualOwner; deck.ready = false; lastResult = null; speech.stop();
  queueMicrotask(() => { profileUI(); navigate('dashboard'); toast('Активный профиль изменился в другой вкладке.'); });
  return false;
}
function flushActivity() {
  if (!reconcileProfile()) return;
  if (activityPending > 0) {
    const [year, month, day] = activityDate.split('-').map(Number);
    store.addSeconds(activityPending, new Date(year, month - 1, day, 12), activeOwnerId); activityPending = 0;
    storageNotice();
  }
}
function updateTimer() {
  if (!session || currentRoute !== 'test') return;
  const remaining = session.mode === 'exam' ? (session.deadline - Date.now()) / 1000 : session.elapsedSeconds;
  if ($('#timer-value')) $('#timer-value').textContent = clock(remaining);
  $('#session-timer')?.classList.toggle('urgent', session.mode === 'exam' && remaining <= 60);
  if (session.mode === 'exam' && remaining <= 0) finishSession(true);
}
setInterval(() => {
  const now = performance.now();
  const delta = (now - lastTick) / 1000; lastTick = now;
  if (!reconcileProfile()) return;
  const today = localDateKey();
  if (today !== activityDate) { flushActivity(); activityDate = today; }
  const studying = currentRoute === 'test' && session || currentRoute === 'vocabulary' && deck.queue.length > 0;
  const engaged = Date.now() - lastInteraction < 120000 || speechPurpose === 'listening' && speech.status === 'playing';
  if (studying && engaged && !document.hidden && document.hasFocus() && delta < 3) {
    activityPending += delta;
    if (session && currentRoute === 'test' && session.mode === 'practice') session.elapsedSeconds += delta;
  }
  if (activityPending >= 10) { flushActivity(); if (session && currentRoute === 'test') saveDraft(); }
  updateTimer();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { flushActivity(); saveDraft(); } else { lastTick = performance.now(); updateTimer(); } });
window.addEventListener('blur', flushActivity);
window.addEventListener('pagehide', () => { flushActivity(); saveDraft(); speech.stop(); });
window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY) return;
  if (!reconcileProfile()) return;
  if (session && store.data.attempts.some(attempt => attempt.id === session.id)) {
    clearTimeout(draftTimeout); const id = session.id; session = null; speech.stop();
    navigate(`result/${encodeURIComponent(id)}`); toast('Эта попытка уже завершена в другой вкладке.');
  }
  themeUI(); profileUI();
  if (currentRoute === 'dashboard' || currentRoute === 'progress') routeChanged();
});

function checkGlobalTestIds() {
  const owners = new Map();
  for (const section of SECTION_KEYS) {
    for (const test of data[section]) {
      if (owners.has(test.id)) {
        const other = owners.get(test.id);
        const message = `ID «${test.id}» повторяется в ${other}.json и ${section}.json. Для черновиков нужны уникальные ID между всеми секциями.`;
        errors[section] = message; errors[other] = message;
      } else owners.set(test.id, section);
    }
  }
  for (const section of SECTION_KEYS) if (errors[section]) data[section] = [];
}
async function retryData(section) {
  toast('Загружаю данные…');
  try { data[section] = await loadSection(section); delete errors[section]; if (section === 'vocabulary') deck.ready = false; }
  catch (error) { errors[section] = error.message; }
  checkGlobalTestIds();
  routeChanged();
}
async function boot() {
  themeUI(); profileUI(); navUI();
  $('#year').textContent = new Date().getFullYear();
  const keys = [...SECTION_KEYS, 'vocabulary'];
  const loaded = await Promise.allSettled(keys.map(loadSection));
  loaded.forEach((result, index) => { if (result.status === 'fulfilled') data[keys[index]] = result.value; else errors[keys[index]] = result.reason?.message ?? 'Не удалось прочитать файл данных.'; });
  checkGlobalTestIds();
  $('#boot-loading').hidden = true;
  if (location.protocol === 'file:') return;
  window.addEventListener('hashchange', routeChanged);
  routeChanged();
}
boot().catch(error => { $('#boot-loading').hidden = true; view.innerHTML = `<div class="error-panel"><h1>Не удалось запустить Flow</h1><p>${e(error.message)}</p><p>Обновите страницу или проверьте запуск через локальный сервер.</p></div>`; });
