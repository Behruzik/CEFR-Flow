/**
 * CEFR Flow — small Web Speech API controller, without external audio services.
 * The selected browser/OS voice may itself require an internet connection.
 * Reference: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis
 *
 * Call play/resume from a user's click. The first speak() is synchronous so the
 * browser retains that user activation. Progress counts completed text, not an
 * invented audio duration. Keeping utterances short avoids submitting a whole
 * long transcript to a speech engine in a single request.
 */

const MAX_CHUNK_LENGTH = 210;
const isEnglish = voice => /^en(?:[-_]|$)/i.test(voice.lang || '');
const clampRate = value => Number.isFinite(Number(value)) ? Math.min(2, Math.max(0.5, Number(value))) : 1;

function splitText(text) {
  const chunks = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split(/\n+/)) {
    const cleaned = paragraph.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const sentences = cleaned.match(/[^.!?]+(?:[.!?]+["'”’)]*|$)/g) || [cleaned];
    let pending = '';
    for (const sentence of sentences) {
      let remaining = sentence.trim();
      if (!remaining) continue;
      if (pending && pending.length + remaining.length + 1 <= MAX_CHUNK_LENGTH) {
        pending += ` ${remaining}`;
        continue;
      }
      if (pending) {
        chunks.push(pending);
        pending = '';
      }
      while (remaining.length > MAX_CHUNK_LENGTH) {
        let boundary = remaining.lastIndexOf(' ', MAX_CHUNK_LENGTH);
        // Very long tokens are split too; no request exceeds the limit.
        if (boundary < MAX_CHUNK_LENGTH / 3) boundary = MAX_CHUNK_LENGTH;
        chunks.push(remaining.slice(0, boundary).trim());
        remaining = remaining.slice(boundary).trim();
      }
      pending = remaining;
    }
    if (pending) chunks.push(pending);
  }
  return chunks;
}

export class FlowSpeech {
  constructor(onState = () => {}) {
    this._onState = typeof onState === 'function' ? onState : () => {};
    this.status = 'idle';
    this.progress = 0;
    this.message = '';
    this._voices = [];
    this._chunks = [];
    this._index = 0;
    this._finishedCharacters = 0;
    this._totalCharacters = 0;
    this._utterance = null; // Strong reference retained until onend/onerror.
    this._voice = null;
    this._rate = 1;
    this._lang = 'en-GB';
    this._generation = 0;
    this._destroyed = false;
    try {
      this._synth = globalThis.speechSynthesis;
      this._Utterance = globalThis.SpeechSynthesisUtterance;
    } catch {
      this._synth = null;
      this._Utterance = null;
    }
    this._handleVoicesChanged = () => this.refreshVoices();
    if (this.supported) {
      this.refreshVoices(false);
      if (typeof this._synth.addEventListener === 'function') {
        this._synth.addEventListener('voiceschanged', this._handleVoicesChanged);
      } else {
        // Older engines expose only the event property; preserve its owner.
        this._previousVoicesHandler = this._synth.onvoiceschanged;
        this._legacyVoicesHandler = event => {
          this._previousVoicesHandler?.call(this._synth, event);
          this._handleVoicesChanged();
        };
        this._synth.onvoiceschanged = this._legacyVoicesHandler;
      }
    } else {
      this.message = 'В этом браузере озвучка недоступна. Попробуйте браузер с поддержкой Web Speech API.';
    }
    // No constructor callback: consumers can safely assign their controller
    // before a callback uses that variable. Read supported/status for initial UI.
  }

  get supported() {
    return !this._destroyed && Boolean(this._synth)
      && typeof this._synth.speak === 'function'
      && typeof this._synth.getVoices === 'function'
      && typeof this._Utterance === 'function';
  }

  get voices() {
    return [...this._voices];
  }

  refreshVoices(notify = true) {
    if (this._destroyed) return [];
    try {
      this._voices = this.supported ? this._synth.getVoices().filter(isEnglish) : [];
    } catch {
      this._voices = [];
    }
    // A late voiceschanged event must never clear a playback error or change
    // playing/paused state. The UI can refresh its voice selector on this event.
    if (notify) this._emit();
    return this.voices;
  }

  _emit() {
    if (this._destroyed) return;
    this._onState({
      status: this.status,
      message: this.message,
      progress: Math.min(1, Math.max(0, this.progress)),
      supported: this.supported,
    });
  }

  _invalidate() {
    // Increment BEFORE cancel(): some engines dispatch canceled synchronously.
    this._generation += 1;
    this._utterance = null;
    try { this._synth?.cancel(); } catch { /* Unsupported engine cleanup. */ }
  }

  _fail(message) {
    this._invalidate();
    this.status = 'error';
    this.message = message;
    this._emit();
    return false;
  }

  play(text, { rate = 1, lang = 'en-GB', voiceURI = null } = {}) {
    if (this._destroyed) return false;
    this._invalidate();
    this.progress = 0;
    this._index = 0;
    this._finishedCharacters = 0;
    this._chunks = [];
    if (!this.supported) {
      return this._fail('В этом браузере озвучка недоступна. Попробуйте браузер с поддержкой Web Speech API.');
    }
    if (typeof text !== 'string' || !text.trim()) {
      return this._fail('Нет текста для озвучивания.');
    }
    this.refreshVoices(false);
    if (!this._voices.length) {
      return this._fail('Английский голос недоступен. Дождитесь загрузки голосов и нажмите «Слушать» снова. При необходимости установите английский голос в системе или попробуйте другой браузер.');
    }
    this._lang = /^en(?:[-_]|$)/i.test(lang) ? lang : 'en-GB';
    this._voice = this._voices.find(voice => voice.voiceURI === voiceURI)
      || this._voices.find(voice => voice.lang.toLowerCase() === this._lang.toLowerCase())
      || this._voices.find(voice => /^en[-_]gb$/i.test(voice.lang))
      || this._voices.find(voice => /^en[-_]us$/i.test(voice.lang))
      || this._voices[0];
    this._rate = clampRate(rate);
    this._chunks = splitText(text);
    this._totalCharacters = this._chunks.reduce((total, chunk) => total + chunk.length, 0);
    if (!this._chunks.length) return this._fail('Нет текста для озвучивания.');
    this.status = 'playing';
    this.message = '';
    this._emit();
    // Do not put this first call behind a promise, timeout, or voiceschanged.
    return this._speakCurrent();
  }

  _speakCurrent() {
    if (this._destroyed || this.status !== 'playing' || this._index >= this._chunks.length) return false;
    const generation = this._generation;
    const chunkIndex = this._index;
    let utterance;
    try {
      utterance = new this._Utterance(this._chunks[chunkIndex]);
      utterance.lang = this._voice?.lang || this._lang;
      utterance.voice = this._voice;
      utterance.rate = this._rate;
      utterance.pitch = 1;
      utterance.volume = 1;
    } catch {
      return this._fail('Не удалось подготовить озвучку. Попробуйте другой английский голос.');
    }
    this._utterance = utterance;
    utterance.onend = () => {
      if (generation !== this._generation || this._destroyed || this._index !== chunkIndex) return;
      this._utterance = null;
      this._finishedCharacters += this._chunks[chunkIndex].length;
      this.progress = this._finishedCharacters / this._totalCharacters;
      this._index += 1;
      if (this._index >= this._chunks.length) {
        this.status = 'ended';
        this.progress = 1;
        this.message = 'Озвучка завершена.';
        this._emit();
        return;
      }
      this._emit();
      // If a pause happened at a chunk boundary, resume() starts the next one.
      if (this.status === 'playing') this._speakCurrent();
    };
    utterance.onerror = event => {
      if (generation !== this._generation || this._destroyed) return;
      const messages = {
        'not-allowed': 'Браузер заблокировал звук. Нажмите «Слушать» ещё раз.',
        'audio-busy': 'Аудиоустройство занято. Закройте другое воспроизведение и попробуйте снова.',
        'audio-hardware': 'Аудиоустройство недоступно. Проверьте настройки звука.',
        'network': 'Голос требует соединения с сетью. Проверьте подключение или выберите локальный английский голос.',
        'language-unavailable': 'Английский язык недоступен для выбранного голоса. Выберите другой голос.',
        'voice-unavailable': 'Выбранный голос недоступен. Выберите другой английский голос.',
        'synthesis-unavailable': 'Служба озвучки недоступна. Попробуйте другой браузер.',
        'interrupted': 'Воспроизведение прервано. Нажмите «Слушать», чтобы начать снова.',
        'canceled': 'Воспроизведение отменено. Нажмите «Слушать», чтобы начать снова.',
      };
      this._fail(messages[event?.error] || 'Не удалось воспроизвести текст. Попробуйте другой английский голос или браузер.');
    };
    try {
      // cancel() can leave a synthesis implementation paused.
      if (this._synth.paused) this._synth.resume();
      this._synth.speak(utterance);
      return true;
    } catch {
      return this._fail('Не удалось запустить озвучку. Нажмите «Слушать» ещё раз или выберите другой голос.');
    }
  }

  pause() {
    if (!this.supported || this.status !== 'playing') return false;
    try {
      this._synth.pause();
      this.status = 'paused';
      this.message = 'На паузе.';
      this._emit();
      return true;
    } catch {
      return this._fail('Не удалось поставить озвучку на паузу.');
    }
  }

  resume() {
    if (!this.supported || this.status !== 'paused') return false;
    this.status = 'playing';
    this.message = '';
    this._emit();
    try {
      if (this._utterance) {
        this._synth.resume();
        return true;
      }
      return this._speakCurrent();
    } catch {
      return this._fail('Не удалось продолжить озвучку. Нажмите «Слушать», чтобы начать снова.');
    }
  }

  stop() {
    if (this._destroyed) return;
    this._invalidate();
    this._chunks = [];
    this._index = 0;
    this._totalCharacters = 0;
    this._finishedCharacters = 0;
    this.status = 'idle';
    this.progress = 0;
    this.message = '';
    this._emit();
  }

  setRate(rate) {
    const nextRate = clampRate(rate);
    if (nextRate === this._rate || this._destroyed) return;
    this._rate = nextRate;
    if (this.status === 'playing' || this.status === 'paused') {
      const wasPlaying = this.status === 'playing';
      this._invalidate();
      this.message = wasPlaying
        ? 'Скорость изменена. Текущий фрагмент начат заново.'
        : 'Скорость изменена. Продолжение начнётся с начала текущего фрагмента.';
      this._emit();
      if (wasPlaying) this._speakCurrent();
    } else {
      this._emit();
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._invalidate();
    if (typeof this._synth?.removeEventListener === 'function') {
      this._synth.removeEventListener('voiceschanged', this._handleVoicesChanged);
    } else if (this._synth && this._synth.onvoiceschanged === this._legacyVoicesHandler) {
      this._synth.onvoiceschanged = this._previousVoicesHandler;
    }
    this._chunks = [];
    this._voices = [];
    this.status = 'idle';
    this.progress = 0;
    this._destroyed = true;
    this._onState = () => {};
  }
}
