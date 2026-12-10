/**
 * CEFR Flow — данные и оценивание, без DOM и сторонних библиотек.
 *
 * Важно: CEFR описывает умения, а не универсальную таблицу процентов.
 * Приведённые ниже границы — исключительно внутренний ориентир приложения.
 * Короткие задания не валидированы как экзамен; автоматический Writing
 * проверяет поверхностные признаки, а не понимание смысла или всю грамматику.
 * Обоснование ограничения: https://relang.ecml.at/en/FAQ
 */

export const CEFR_LEVELS = Object.freeze(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const SECTIONS = new Set(['reading', 'listening', 'writing', 'vocabulary']);
const QUESTION_TYPES = new Set(['mcq', 'tfng', 'gap', 'matching']);
const WRITING_TYPES = new Set(['letter', 'essay', 'description']);
const TFNG_VALUES = new Set(['true', 'false', 'not-given']);
const RESERVED_IDS = new Set(['__proto__', 'prototype', 'constructor']);

/** Регистр, пробелы и типографские кавычки не меняют правильность ответа. */
export function normalizeAnswer(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  let normalized = String(value)
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201B\u02BB\u02BC\u0060]/g, "'")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase('en-US');
  // Только внешняя пара кавычек; содержимое и знаки внутри сохраняются.
  if (normalized.length > 1 && (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  )) normalized = normalized.slice(1, -1).trim();
  return normalized;
}

/** Апострофы и дефисы внутри слова не разделяют его; числа тоже считаются. */
function wordTokens(text) {
  return String(text ?? '').normalize('NFKC')
    .match(/\p{L}+(?:['‘’ʻʼ`-]\p{L}+)*|\p{N}+(?:[.,]\p{N}+)*/gu) ?? [];
}

export function countWords(text) {
  return wordTokens(text).length;
}

/**
 * Точное оценивание по явно заданным answers. Частичных и нечётких совпадений
 * нет: альтернативные допустимые ответы добавляются автором в JSON.
 * Пропуски остаются ошибками, в том числе при некорректном пустом ключе.
 */
export function gradeTest(test, answers = {}) {
  const questions = Array.isArray(test?.questions) ? test.questions : [];
  const safeAnswers = answers && typeof answers === 'object' ? answers : {};
  const items = questions.map(question => {
    const raw = Object.hasOwn(safeAnswers, question.id) ? safeAnswers[question.id] : '';
    const userAnswer = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
    const normalized = normalizeAnswer(userAnswer);
    const acceptedAnswers = Array.isArray(question.answers) ? question.answers.map(String) : [];
    const correct = normalized !== '' && acceptedAnswers.some(answer => normalizeAnswer(answer) === normalized);
    const points = Number.isFinite(question.points) && question.points > 0 ? question.points : 1;
    return {
      id: question.id,
      prompt: question.prompt ?? '',
      type: question.type,
      userAnswer,
      acceptedAnswers,
      correct,
      explanation: question.explanation ?? '',
      hint: question.hint ?? '',
      earned: correct ? points : 0,
      points,
    };
  });
  const maxPoints = items.reduce((sum, item) => sum + item.points, 0);
  const earned = items.reduce((sum, item) => sum + item.earned, 0);
  return {
    correct: items.filter(item => item.correct).length,
    total: items.length,
    earned,
    maxPoints,
    percent: maxPoints ? Math.round(earned / maxPoints * 100) : 0,
    items,
  };
}

/**
 * Демонстрационная шкала: <20 — данных для ориентира недостаточно;
 * 20–39 A1, 40–54 A2, 55–69 B1, 70–84 B2, 85–94 C1, 95–100 C2.
 * Результат не может быть выше уровня конкретного задания (maxLevel).
 * Ни один из этих порогов не является официальной границей CEFR.
 */
export function estimateLevel(percent, maxLevel = 'C2') {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 20) {
    return {
      level: null,
      label: 'Недостаточно данных',
      approximate: true,
      reason: 'Результат не позволяет надёжно предложить даже учебный ориентир уровня.',
    };
  }
  const score = Math.min(100, Math.max(0, percent));
  let index = score >= 95 ? 5 : score >= 85 ? 4 : score >= 70 ? 3 : score >= 55 ? 2 : score >= 40 ? 1 : 0;
  const ceiling = CEFR_LEVELS.indexOf(maxLevel);
  if (ceiling >= 0) index = Math.min(index, ceiling);
  const level = CEFR_LEVELS[index];
  return {
    level,
    label: `Ориентир ${level}`,
    approximate: true,
    reason: `Внутренняя учебная шкала${ceiling >= 0 ? ` с ограничением уровнем задания ${maxLevel}` : ''}. Это не подтверждение уровня CEFR.`,
  };
}

const CONNECTORS = [
  'firstly', 'secondly', 'finally', 'however', 'therefore', 'moreover',
  'furthermore', 'nevertheless', 'although', 'because', 'for example',
  'for instance', 'in addition', 'in contrast', 'as a result',
  'on the other hand', 'in conclusion', 'to sum up', 'consequently',
  'in my opinion', 'despite', 'whereas', 'while', 'also', 'instead',
];
const FUNCTION_WORDS = new Set(('the a an of to in on at with for from and or but so if as by is are was were be been being ' +
  'am has have had do does did can could would should will may might must it its this that these those ' +
  'i you he she we they me him her us them my your our their not no who which what when where why how ' +
  'there here some any many much more most less all both each every than then into about').split(' '));

function bounded(value, maximum = 25) {
  return Math.round(Math.max(0, Math.min(maximum, value)));
}

function containsPhrase(normalizedText, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${escaped}($|[^a-z])`, 'i').test(normalizedText);
}

/** Средняя доля уникальных слов в окнах по 50 слов уменьшает штраф за длину. */
function lexicalDiversity(tokens) {
  if (!tokens.length) return 0;
  const windows = [];
  for (let offset = 0; offset < tokens.length; offset += 50) {
    const window = tokens.slice(offset, offset + 50);
    // Очень короткий хвост не должен искусственно повышать среднюю оценку.
    if (window.length < 15 && windows.length) continue;
    windows.push(new Set(window).size / window.length);
  }
  return windows.reduce((sum, value) => sum + value, 0) / windows.length;
}

/** После ограничения суммы критерии также масштабируются: итог всегда сходится. */
function applyScoreCap(criteria, cap) {
  const total = criteria.reduce((sum, criterion) => sum + criterion.score, 0);
  if (total <= cap || total === 0) return;
  const portions = criteria.map(criterion => criterion.score * cap / total);
  criteria.forEach((criterion, index) => { criterion.score = Math.floor(portions[index]); });
  let remaining = cap - criteria.reduce((sum, criterion) => sum + criterion.score, 0);
  const order = portions.map((portion, index) => ({ index, fraction: portion % 1 }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order) {
    if (remaining <= 0) break;
    criteria[index].score += 1;
    remaining -= 1;
  }
}

/**
 * Объяснимая локальная эвристика Writing. Не использует ИИ или сетевые API.
 * Маркеры темы не доказывают выполнение задачи; длина слов не доказывает
 * богатство словаря; пунктуация не доказывает грамматическую правильность.
 */
export function assessWriting(text, test = {}) {
  const source = String(text ?? '').trim();
  const tokens = wordTokens(source).map(token => normalizeAnswer(token));
  const wordCount = tokens.length;
  const minimum = Number.isFinite(test.minimumWords) && test.minimumWords > 0 ? test.minimumWords : 150;
  const maximum = Number.isFinite(test.maximumWords) && test.maximumWords >= minimum ? test.maximumWords : Math.round(minimum * 1.5);
  const normalized = source.toLowerCase();
  const alphabetic = tokens.filter(token => /[a-z]/i.test(token));
  const english = alphabetic.filter(token => /^[a-z]+(?:['-][a-z]+)*$/i.test(token));
  const unique = new Set(english);
  const sentences = source.split(/[.!?]+(?:["”']|\s|$)/u).map(sentence => sentence.trim()).filter(Boolean);
  const paragraphs = source.split(/\n\s*\n/).map(paragraph => paragraph.trim()).filter(Boolean);
  const connectors = CONNECTORS.filter(connector => containsPhrase(normalized, connector));
  const keywords = (Array.isArray(test.keywords) ? test.keywords : []).filter(keyword => typeof keyword === 'string');
  const matchedKeywords = keywords.filter(keyword => containsPhrase(normalized, keyword.toLowerCase()));
  const ratio = wordCount / minimum;
  const lengthPoints = Math.min(1, ratio) * 22;
  const topicPoints = keywords.length ? Math.min(1, matchedKeywords.length / Math.min(3, keywords.length)) * 3 : (wordCount ? 3 : 0);
  const excessivePenalty = wordCount > maximum ? Math.min(5, (wordCount - maximum) / maximum * 10) : 0;
  const lengthScore = bounded(lengthPoints + topicPoints - excessivePenalty);

  const diversity = lexicalDiversity(english);
  const longWords = english.filter(word => word.replace(/['-]/g, '').length >= 7).length;
  const contentWords = english.filter(word => !FUNCTION_WORDS.has(word)).length;
  const vocabularyScore = bounded(diversity * 16 + Math.min(1, longWords / Math.max(1, english.length) / 0.2) * 5 +
    Math.min(1, contentWords / Math.max(1, english.length) / 0.6) * 4);
  const cohesionScore = bounded(Math.min(12, paragraphs.length * 4) + Math.min(9, connectors.length * 3) + Math.min(4, sentences.length));

  const sentenceLengths = sentences.map(sentence => countWords(sentence));
  const manageableSentences = sentenceLengths.filter(length => length >= 4 && length <= 40).length;
  const sentenceLengthSignal = sentences.length ? manageableSentences / sentences.length : 0;
  const capitalized = sentences.filter(sentence => /^[\s"“'([{]*[A-Z]/u.test(sentence)).length;
  const capitalizationSignal = sentences.length ? capitalized / sentences.length : 0;
  const endings = /[.!?]["”')\]]?$/u.test(source) ? 1 : 0;
  // Только несколько очевидных поверхностных сочетаний, не грамматический разбор.
  const surfaceFlags = [
    /\bi (?:is|are|has)\b/gi,
    /\b(?:he|she|it) (?:are|have)\b/gi,
    /\b(?:we|they|you) (?:is|has)\b/gi,
    /\b(?:can|could|should|must|will|would) to\b/gi,
    /\b(?:a|an) (?:a|an|the)\b/gi,
  ].reduce((sum, pattern) => sum + (source.match(pattern)?.length ?? 0), 0);
  const grammarScore = bounded(wordCount ? endings * 6 + sentenceLengthSignal * 7 + capitalizationSignal * 5 + Math.max(0, 7 - surfaceFlags * 3) : 0);

  const criteria = [
    {
      id: 'task', label: 'Объём и тема', score: lengthScore, maxScore: 25,
      feedback: `${wordCount} слов; ориентир задания — ${minimum}–${maximum}. ${keywords.length ? `Найдено маркеров темы: ${matchedKeywords.length} из ${keywords.length}.` : 'Маркеры темы не заданы.'} Соответствие смыслу задания требует проверки человеком.`,
    },
    {
      id: 'cohesion', label: 'Связность', score: cohesionScore, maxScore: 25,
      feedback: `Абзацев: ${paragraphs.length}; различных связующих выражений: ${connectors.length}. Алгоритм замечает структуру, но не оценивает логику аргументов.`,
    },
    {
      id: 'vocabulary', label: 'Словарный запас', score: vocabularyScore, maxScore: 25,
      feedback: `Уникальных английских слов: ${unique.size}; разнообразие в коротких окнах: ${Math.round(diversity * 100)}%. Уместность слов и коллокации автоматически не подтверждаются.`,
    },
    {
      id: 'grammar', label: 'Грамматика: признаки', score: grammarScore, maxScore: 25,
      feedback: `Проверены окончания предложений, заглавные буквы, длина фраз и несколько частых сочетаний. Сигналов для ручной проверки: ${surfaceFlags}. Это не полноценная проверка грамматики.`,
    },
  ];

  const strengths = [];
  const suggestions = [];
  if (wordCount >= minimum && wordCount <= maximum) strengths.push('Объём находится в рекомендуемом диапазоне.');
  if (paragraphs.length >= 3) strengths.push('Текст разделён на абзацы: его удобно читать.');
  if (connectors.length >= 3) strengths.push('Использовано несколько разных связующих выражений.');
  if (diversity >= 0.65 && english.length >= 50) strengths.push('В тексте встречаются разные английские слова.');
  if (wordCount < minimum) suggestions.push(`Добавьте примерно ${minimum - wordCount} слов: развейте аргумент и приведите конкретный пример.`);
  if (wordCount > maximum) suggestions.push('Сократите повторы и проверьте, что каждое предложение помогает выполнить задание.');
  if (paragraphs.length < 3) suggestions.push('Выделите вступление, основную часть и завершение отдельными абзацами.');
  if (connectors.length < 3) suggestions.push('Покажите отношения между идеями: причина, пример, противопоставление и вывод.');
  if (diversity < 0.6 && wordCount) suggestions.push('Пересмотрите повторяющиеся слова и используйте уместные синонимы.');
  if (surfaceFlags) suggestions.push('Проверьте согласование подлежащего со сказуемым и форму глагола после модальных глаголов.');
  if (!endings && wordCount) suggestions.push('Проверьте знаки препинания в конце предложений.');
  if (keywords.length && matchedKeywords.length === 0) suggestions.push('Сверьтесь с формулировкой задания: явные маркеры темы не найдены. Это не доказывает, что ответ не по теме.');

  let cap = 100;
  const capReasons = [];
  if (wordCount === 0) {
    cap = 0;
    capReasons.push('текст отсутствует');
  } else if (ratio < 0.25) {
    cap = 25;
    capReasons.push('слишком короткий ответ');
  } else if (ratio < 0.5) {
    cap = 45;
    capReasons.push('объём меньше половины рекомендации');
  }
  const frequencies = new Map();
  for (const token of english) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  let maximumFrequency = 0;
  for (const frequency of frequencies.values()) maximumFrequency = Math.max(maximumFrequency, frequency);
  if (wordCount > 15 && (unique.size < Math.min(10, wordCount * 0.25) || maximumFrequency / Math.max(1, english.length) > 0.25)) {
    cap = Math.min(cap, 20);
    capReasons.push('слишком много повторов');
  }
  if (english.length > 80) {
    // Повтор целого абзаца не должен проходить фильтр одиночных слов.
    const phrases = new Set();
    for (let index = 0; index <= english.length - 5; index += 1) phrases.add(english.slice(index, index + 5).join(' '));
    if (phrases.size / (english.length - 4) < 0.4) {
      cap = Math.min(cap, 35);
      capReasons.push('повторяются целые фразы');
    }
  }
  const englishRatio = english.length / Math.max(1, wordCount);
  const functionRatio = english.filter(token => FUNCTION_WORDS.has(token)).length / Math.max(1, english.length);
  const strangeWords = english.filter(token => !/[aeiouy]/.test(token) && token.length > 3 || token.length > 22).length;
  if (wordCount > 10 && englishRatio < 0.7) {
    cap = Math.min(cap, 25);
    capReasons.push('недостаточно английского связного текста');
  }
  if (wordCount > 20 && functionRatio < 0.06) {
    cap = Math.min(cap, 35);
    capReasons.push('текст может быть списком слов');
  }
  if (english.length > 10 && strangeWords / english.length > 0.2) {
    cap = Math.min(cap, 25);
    capReasons.push('много необычных словоформ');
  }
  if (capReasons.length) suggestions.unshift(`Учебная оценка ограничена: ${capReasons.join('; ')}. Проверьте текст вручную.`);
  applyScoreCap(criteria, cap);
  const percent = criteria.reduce((sum, criterion) => sum + criterion.score, 0);
  suggestions.push('Проверьте все пункты задания, точность слов и грамматику с преподавателем; автоматическая оценка этого не заменяет.');
  return {
    percent,
    wordCount,
    criteria,
    strengths,
    suggestions,
    limitations: 'Локальная эвристика анализирует объём, маркеры темы, абзацы, связки, повторы и поверхностные признаки предложений. Она не понимает смысл, не выявляет все грамматические ошибки и не подтверждает официальный уровень CEFR.',
    level: estimateLevel(percent, test.level ?? 'B2'),
  };
}

function schemaError(path, message) {
  throw new Error(`Ошибка структуры JSON (${path}): ${message}`);
}

function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) schemaError(path, 'ожидается объект.');
}

function nonemptyString(value, path) {
  if (typeof value !== 'string' || !value.trim()) schemaError(path, 'ожидается непустая строка.');
}

function strings(value, path, allowEmpty = false) {
  if (!Array.isArray(value) || (!allowEmpty && !value.length)) schemaError(path, 'ожидается массив строк.');
  value.forEach((entry, index) => nonemptyString(entry, `${path}[${index}]`));
}

function uniqueId(id, used, path) {
  nonemptyString(id, path);
  // Test/question identifiers become keys in saved answers and drafts.
  // Keep the same limits as FlowStore rather than failing after a learner starts.
  if (id.length > 100 || RESERVED_IDS.has(id)) schemaError(path, 'используйте идентификатор до 100 символов, кроме __proto__, prototype и constructor.');
  if (used.has(id)) schemaError(path, `идентификатор «${id}» повторяется.`);
  used.add(id);
}

function validateQuestion(question, path, questionIds, declaredTypes) {
  object(question, path);
  uniqueId(question.id, questionIds, `${path}.id`);
  if (!QUESTION_TYPES.has(question.type)) schemaError(`${path}.type`, 'допустимы mcq, tfng, gap, matching.');
  if (!declaredTypes.includes(question.type)) schemaError(path, 'тип вопроса отсутствует в questionTypes задания.');
  nonemptyString(question.prompt, `${path}.prompt`);
  nonemptyString(question.explanation, `${path}.explanation`);
  if (question.hint !== undefined) nonemptyString(question.hint, `${path}.hint`);
  strings(question.answers, `${path}.answers`);
  if (question.answers.some(answer => !normalizeAnswer(answer))) schemaError(`${path}.answers`, 'пустые ответы недопустимы.');
  if (question.points !== undefined && (!Number.isFinite(question.points) || question.points <= 0)) schemaError(`${path}.points`, 'вес должен быть положительным числом.');
  if (question.type === 'tfng' && question.answers.some(answer => !TFNG_VALUES.has(answer))) {
    schemaError(`${path}.answers`, 'для tfng используются true, false или not-given.');
  }
  if (question.type === 'mcq' || question.type === 'matching') {
    if (!Array.isArray(question.options) || question.options.length < 2) schemaError(`${path}.options`, 'нужно не меньше двух вариантов.');
    const optionIds = new Set();
    question.options.forEach((option, index) => {
      const optionPath = `${path}.options[${index}]`;
      object(option, optionPath);
      uniqueId(option.id, optionIds, `${optionPath}.id`);
      nonemptyString(option.label, `${optionPath}.label`);
    });
    if (question.answers.some(answer => !optionIds.has(answer))) schemaError(`${path}.answers`, 'ответ должен совпадать с id одного из options.');
  }
}

/** Проверяет данные до использования интерфейсом; возвращает исходный массив. */
export function validateDataset(dataset, section) {
  if (!SECTIONS.has(section)) throw new Error('Неизвестный раздел данных.');
  object(dataset, 'root');
  if (dataset.schemaVersion !== 1) schemaError('schemaVersion', 'поддерживается версия 1.');
  if (dataset.section !== section) schemaError('section', `ожидается «${section}».`);
  const key = section === 'vocabulary' ? 'words' : 'tests';
  const entries = dataset[key];
  if (!Array.isArray(entries)) schemaError(key, 'ожидается массив. Для пустого раздела используйте [].');
  const ids = new Set();
  entries.forEach((entry, index) => {
    const path = `${key}[${index}]`;
    object(entry, path);
    uniqueId(entry.id, ids, `${path}.id`);
    if (section === 'vocabulary') {
      ['word', 'ru', 'uz'].forEach(field => nonemptyString(entry[field], `${path}.${field}`));
      ['phonetic', 'example', 'category'].forEach(field => {
        if (entry[field] !== undefined) nonemptyString(entry[field], `${path}.${field}`);
      });
      if (entry.level !== undefined && !CEFR_LEVELS.includes(entry.level)) schemaError(`${path}.level`, 'ожидается уровень A1–C2.');
      return;
    }
    ['title', 'description', 'category', 'instructions'].forEach(field => nonemptyString(entry[field], `${path}.${field}`));
    if (!CEFR_LEVELS.includes(entry.level)) schemaError(`${path}.level`, 'ожидается уровень A1–C2.');
    if (!Number.isFinite(entry.durationMinutes) || entry.durationMinutes <= 0 || entry.durationMinutes > 240) {
      schemaError(`${path}.durationMinutes`, 'длительность должна быть числом больше 0 и не больше 240 минут.');
    }
    strings(entry.tags, `${path}.tags`, true);
    strings(entry.questionTypes, `${path}.questionTypes`);
    if (section === 'writing') {
      if (entry.questionTypes.some(type => !WRITING_TYPES.has(type))) schemaError(`${path}.questionTypes`, 'для Writing допустимы letter, essay, description.');
      ['prompt', 'sampleAnswer'].forEach(field => nonemptyString(entry[field], `${path}.${field}`));
      ['taskPoints', 'structure'].forEach(field => strings(entry[field], `${path}.${field}`));
      strings(entry.keywords, `${path}.keywords`, true);
      if (!Number.isInteger(entry.minimumWords) || entry.minimumWords <= 0 || !Number.isInteger(entry.maximumWords) || entry.maximumWords < entry.minimumWords) {
        schemaError(path, 'minimumWords и maximumWords должны быть положительными целыми числами; maximumWords не меньше minimumWords.');
      }
      if (!Array.isArray(entry.questions) || entry.questions.length !== 0) schemaError(`${path}.questions`, 'для Writing используется пустой массив [].');
      return;
    }
    if (entry.questionTypes.some(type => !QUESTION_TYPES.has(type))) schemaError(`${path}.questionTypes`, 'неизвестный тип вопроса.');
    if (!Array.isArray(entry.questions) || !entry.questions.length) schemaError(`${path}.questions`, 'нужен хотя бы один вопрос.');
    const questionIds = new Set();
    entry.questions.forEach((question, questionIndex) => validateQuestion(question, `${path}.questions[${questionIndex}]`, questionIds, entry.questionTypes));
    if (section === 'reading') {
      strings(entry.passage, `${path}.passage`);
      if (entry.glossary !== undefined) strings(entry.glossary, `${path}.glossary`, true);
    }
    if (section === 'listening') {
      nonemptyString(entry.transcript, `${path}.transcript`);
      if (typeof entry.audioLang !== 'string' || !/^en(?:-[a-z0-9]{2,8})*$/i.test(entry.audioLang)) schemaError(`${path}.audioLang`, 'укажите английский BCP 47 код, например en-GB.');
      if (entry.map !== undefined) {
        object(entry.map, `${path}.map`);
        nonemptyString(entry.map.title, `${path}.map.title`);
        nonemptyString(entry.map.description, `${path}.map.description`);
        if (!Number.isInteger(entry.map.columns) || entry.map.columns < 1 || entry.map.columns > 8) schemaError(`${path}.map.columns`, 'число столбцов должно быть целым от 1 до 8.');
        if (!Array.isArray(entry.map.locations) || !entry.map.locations.length) schemaError(`${path}.map.locations`, 'нужен массив точек карты.');
        const labels = new Set();
        const coordinates = new Set();
        entry.map.locations.forEach((location, locationIndex) => {
          const locationPath = `${path}.map.locations[${locationIndex}]`;
          object(location, locationPath);
          uniqueId(location.label, labels, `${locationPath}.label`);
          nonemptyString(location.name, `${locationPath}.name`);
          if (!Number.isInteger(location.x) || location.x < 0 || location.x >= entry.map.columns || !Number.isInteger(location.y) || location.y < 0 || location.y > 50) schemaError(locationPath, 'координаты карты должны быть неотрицательными целыми числами в пределах сетки.');
          const coordinate = `${location.x},${location.y}`;
          if (coordinates.has(coordinate)) schemaError(locationPath, 'точки карты не должны занимать одну ячейку.');
          coordinates.add(coordinate);
        });
      }
    }
  });
  return entries;
}

/**
 * Пересоздаёт подробный разбор из сохранённого задания и исходного ответа.
 * result/percent из резервной копии не являются доверенными данными: в них
 * могут быть старые поля, случайные строки или HTML. Они здесь не читаются.
 * Старые записи без исходных ответов сохраняют историю, но не получают
 * выдуманный подробный разбор. Вызывающий код показывает понятное сообщение.
 */
export function rebuildAttemptDetails(attempt, fallbackTest = null) {
  const unavailable = message => { throw new Error(`Разбор недоступен: ${message}`); };
  if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt)) unavailable('повреждена запись попытки.');
  const section = attempt.section;
  if (!['reading', 'listening', 'writing'].includes(section)) unavailable('неизвестный раздел попытки.');
  const test = attempt.testSnapshot ?? fallbackTest;
  if (!test) unavailable('не сохранилось задание, и его нет в текущем наборе.');
  try {
    validateDataset({ schemaVersion: 1, section, tests: [test] }, section);
  } catch (error) {
    unavailable(`сохранённое задание имеет неверную структуру. ${error.message}`);
  }
  if (test.section !== undefined && test.section !== section) unavailable('раздел сохранённого задания не совпадает с попыткой.');
  if (attempt.testId !== undefined && attempt.testId !== test.id) unavailable('идентификатор задания не совпадает с попыткой.');
  let result;
  if (section === 'writing') {
    if (typeof attempt.writingText !== 'string') unavailable('в этой записи нет исходного текста Writing.');
    if (attempt.writingText.length > 30000) unavailable('сохранённый текст превышает предел в 30 000 символов.');
    result = assessWriting(attempt.writingText, test);
  } else {
    const answers = attempt.answers;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) unavailable('в этой записи нет исходных ответов.');
    const knownIds = new Set(test.questions.map(question => question.id));
    for (const [id, value] of Object.entries(answers)) {
      if (RESERVED_IDS.has(id) || !knownIds.has(id)) unavailable('ответ связан с неизвестным вопросом.');
      if (typeof value !== 'string' || value.length > 1000) unavailable('ответы должны быть короткими строками.');
    }
    result = gradeTest(test, answers);
  }
  return { test, result, percent: result.percent };
}

/**
 * Все учебные задания и слова загружаются только из внешних JSON.
 * Пустой массив — допустимый пустой раздел. Пустой файл — ошибка автора.
 */
export async function loadSection(section) {
  if (!SECTIONS.has(section)) throw new Error('Неизвестный раздел данных.');
  if (globalThis.location?.protocol === 'file:') {
    throw new Error('Откройте сайт через локальный сервер: в папке проекта выполните python -m http.server 8000 --directory dist и перейдите на http://localhost:8000. Через file:// браузер блокирует загрузку JSON.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const filename = `data/${section}.json`;
  try {
    const response = await fetch(new URL(`../${filename}`, import.meta.url), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
    });
    if (!response.ok) throw new Error(`Не удалось загрузить ${filename}: HTTP ${response.status}. Проверьте имя файла и настройку сервера.`);
    const source = await response.text();
    if (!source.trim()) throw new Error(`Файл ${filename} пуст. Добавьте объект со schemaVersion: 1 и массивом ${section === 'vocabulary' ? 'words' : 'tests'}.`);
    let dataset;
    try {
      dataset = JSON.parse(source.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(`В ${filename} некорректный JSON. Проверьте кавычки, запятые и отсутствие комментариев; сервер должен отдавать JSON, а не HTML.`);
    }
    return validateDataset(dataset, section);
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`Загрузка ${filename} заняла больше 15 секунд. Проверьте соединение и повторите попытку.`);
    if (error instanceof TypeError) throw new Error(`Не удалось получить ${filename}. Проверьте соединение и откройте сайт через http://localhost, а не двойным щелчком по HTML.`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
