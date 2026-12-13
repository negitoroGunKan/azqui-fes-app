/**
 * Ultra-low-latency Web Audio API Sound Engine for iPad Safari
 * Decodes all 7 MP3 files into in-memory AudioBuffers so:
 * - Zero autoplay blocking after the very first tap (even inside setTimeout / after 7s)
 * - <5ms instant SFX playback with zero network/seek lag
 * - Seamless looping BGM with clean switching
 */
class QuizSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.buffers = new Map();
    this.loadingPromises = new Map();
    this.currentBgmKey = null;
    this.currentBgmSource = null;
    this.currentBgmGain = null;
    this.desiredBgm = null;

    const enc = encodeURIComponent;
    this.urls = {
      // BGM
      title: `/sound/${enc('タイトル画面.mp3')}`,
      play: `/sound/${enc('プレイ中画面.mp3')}`,
      end: `/sound/${enc('ゲーム終了時.mp3')}`,
      // SFX
      questionStart: `/sound/${enc('効果音')}/${enc('出題時.mp3')}`,
      buzz: `/sound/${enc('効果音')}/${enc('押した時.mp3')}`,
      correct: `/sound/${enc('効果音')}/${enc('正解時.mp3')}`,
      wrong: `/sound/${enc('効果音')}/${enc('不正解時.mp3')}`
    };

    this.volumes = {
      title: 0.45,
      play: 0.35,
      end: 0.6,
      questionStart: 0.9,
      buzz: 0.95,
      correct: 0.95,
      wrong: 0.95
    };

    // Start fetching small SFX immediately so they are ready before Q1 even starts
    this.rawArrayBuffers = new Map();
    this._prefetchAll();
  }

  _prefetchAll() {
    // Prioritize tiny SFX first, then BGM
    const order = ['questionStart', 'buzz', 'correct', 'wrong', 'end', 'play', 'title'];
    for (const key of order) {
      this._fetchRaw(key);
    }
  }

  _fetchRaw(key) {
    if (this.loadingPromises.has(key)) return this.loadingPromises.get(key);
    const url = this.urls[key];
    if (!url) return Promise.resolve(null);

    const p = fetch(url)
      .then(res => (res.ok ? res.arrayBuffer() : null))
      .then(ab => {
        if (ab) this.rawArrayBuffers.set(key, ab);
        return ab;
      })
      .catch(() => null);

    this.loadingPromises.set(key, p);
    return p;
  }

  _ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  /**
   * Must be called inside a user gesture (pointerdown / touchstart / click) on iPad Safari.
   */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer to guarantee iOS/iPadOS audio unlock
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}

    // Begin decoding all prefetched tracks into AudioBuffers
    Object.keys(this.urls).forEach(k => this._getDecodedBuffer(k));

    // If a BGM was requested before unlock, start it now
    if (this.desiredBgm && !this.currentBgmSource && !this.muted) {
      this._startBgmNow(this.desiredBgm);
    }
  }

  async _getDecodedBuffer(key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    const ctx = this._ensureContext();
    if (!ctx) return null;

    let raw = this.rawArrayBuffers.get(key);
    if (!raw) {
      raw = await this._fetchRaw(key);
    }
    if (!raw) return null;

    // Clone ArrayBuffer because decodeAudioData detaches it
    try {
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.buffers.set(key, decoded);
      return decoded;
    } catch (_) {
      return null;
    }
  }

  _stopCurrentBgm() {
    if (this.currentBgmSource) {
      try {
        this.currentBgmSource.onended = null;
        this.currentBgmSource.stop(0);
      } catch (_) {}
      this.currentBgmSource = null;
    }
    if (this.currentBgmGain) {
      try {
        this.currentBgmGain.disconnect();
      } catch (_) {}
      this.currentBgmGain = null;
    }
    this.currentBgmKey = null;
  }

  async _startBgmNow(key) {
    if (this.muted) return;
    if (this.currentBgmKey === key && this.currentBgmSource) return;

    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const buffer = await this._getDecodedBuffer(key);
    // Verify desiredBgm hasn't changed while decoding
    if (!buffer || this.desiredBgm !== key || this.muted) return;

    this._stopCurrentBgm();

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = key !== 'end';
    gain.gain.setValueAtTime(this.volumes[key] ?? 0.45, ctx.currentTime);

    source.connect(gain);
    gain.connect(ctx.destination);

    source.onended = () => {
      if (this.currentBgmSource === source) {
        this.currentBgmSource = null;
        this.currentBgmKey = null;
      }
    };

    try {
      source.start(0);
      this.currentBgmSource = source;
      this.currentBgmGain = gain;
      this.currentBgmKey = key;
    } catch (_) {}
  }

  playBgm(key) {
    this.desiredBgm = key;
    if (this.muted) return;
    if (this.currentBgmKey === key && this.currentBgmSource) return;
    this._stopCurrentBgm();
    this._startBgmNow(key);
  }

  stopBgm() {
    this.desiredBgm = null;
    this._stopCurrentBgm();
  }

  async _playSfx(key) {
    if (this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const buffer = await this._getDecodedBuffer(key);
    if (!buffer || this.muted) return;

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(this.volumes[key] ?? 0.9, ctx.currentTime);

    source.connect(gain);
    gain.connect(ctx.destination);
    try {
      source.start(0);
    } catch (_) {}
  }

  _tone(freq, startOffset, duration, type = 'sine', peakGain = 0.12, endFreq = null) {
    if (this.muted || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime + startOffset;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** BGM helpers */
  playTitleBgm() {
    this.playBgm('title');
  }

  playGameBgm() {
    this.playBgm('play');
  }

  playEndBgm() {
    this.playBgm('end');
  }

  /** Main MP3 SFX */
  playQuestionStart() {
    this._playSfx('questionStart');
  }

  playBuzz() {
    this._playSfx('buzz');
  }

  playCorrect() {
    this._playSfx('correct');
  }

  playWrong() {
    this._playSfx('wrong');
  }

  /** Lightweight UI feedback ticks */
  playCharTap() {
    this._tone(660, 0.0, 0.06, 'sine', 0.12, 880);
  }

  playThrough() {
    this._tone(440, 0.0, 0.2, 'sine', 0.12, 330);
    this._tone(330, 0.18, 0.35, 'sine', 0.11, 247);
  }

  playCountdownTick(urgent = false) {
    this._tone(urgent ? 980 : 620, 0.0, 0.055, 'sine', urgent ? 0.12 : 0.07);
  }

  playChartReveal() {
    this._tone(523.25, 0.0, 0.2, 'sine', 0.07);
    this._tone(659.25, 0.08, 0.22, 'sine', 0.07);
    this._tone(783.99, 0.16, 0.28, 'sine', 0.08);
  }
}

window.quizSound = new QuizSound();
