/**
 * Solo Buzzer Quiz Exhibition App
 * Fixed 248.6 x 179.5 aspect ratio (1243 x 897.5 logical px = 2486 x 1795 @2x),
 * 4 modes (beginner, student, normal, hardcore), and custom MP3 BGM & SFX.
 */
(() => {
  const STAGE_W = 1243;
  const STAGE_H = 897.5;

  const CHAR_INTERVAL_MS = 100; // 0.1秒に1文字
  const THINKING_TIME_MS = 5000; // 文章終了後 5秒カウントダウン
  const EXPLANATION_WAIT_MS = 5000; // 解説表示終了後 5秒で結果画面へ
  const RESULT_WAIT_MS = 5000; // 結果グラフ表示終了後 5秒で次の問題へ
  const FINAL_WAIT_MS = 7000; // 最終結果表示終了後 7秒でThank youへ
  const THANKYOU_RAY_DELAY_MS = 1200; // 終了音楽開始から 1.2秒後に光線エフェクト
  const THANKYOU_WAIT_MS = 5600; // Thank you表示後 タイトルへ
  const SECRET_TIME_LIMIT_SEC = 65; // 隠し問題出現の制限時間（65秒未満）

  const HIRAGANA_POOL = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  const KATAKANA_POOL = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
  const ALPHA_POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const DIGIT_POOL = '0123456789';

  const els = {
    app: document.getElementById('app'),
    screens: {
      title: document.getElementById('screen-title'),
      question: document.getElementById('screen-question'),
      result: document.getElementById('screen-result'),
      final: document.getElementById('screen-final'),
      thankyou: document.getElementById('screen-thankyou')
    },
    titleMain: document.getElementById('title-main'),
    titleSub: document.getElementById('title-sub'),
    modeGrid: document.getElementById('mode-grid'),
    titlePlayers: document.getElementById('title-players'),

    qModeBadge: document.getElementById('q-mode-badge'),
    qNumberBadge: document.getElementById('q-number-badge'),
    qDots: document.getElementById('q-dots'),
    qCharCounter: document.getElementById('q-char-counter'),
    countdownArea: document.getElementById('countdown-area'),
    countdownSeconds: document.getElementById('countdown-seconds'),
    countdownBar: document.getElementById('countdown-bar'),
    qIntroFlash: document.getElementById('q-intro-flash'),
    qIntroText: document.getElementById('q-intro-text'),
    questionText: document.getElementById('question-text'),

    phaseBuzzer: document.getElementById('phase-buzzer'),
    buzzerBtn: document.getElementById('buzzer-btn'),
    phaseInput: document.getElementById('phase-input'),
    answerSlots: document.getElementById('answer-slots'),
    choicesGrid: document.getElementById('choices-grid'),
    phaseReveal: document.getElementById('phase-reveal'),
    answerDisplayText: document.getElementById('answer-display-text'),
    explanationCard: document.getElementById('explanation-card'),
    explanationText: document.getElementById('explanation-text'),
    qSkipBtn: document.getElementById('q-skip-btn'),
    qAutoBarWrap: document.getElementById('q-auto-bar-wrap'),
    qAutoBar: document.getElementById('q-auto-bar'),
    judgeOverlay: document.getElementById('judge-overlay'),
    judgeSymbol: document.getElementById('judge-symbol'),
    judgeLabel: document.getElementById('judge-label'),

    resModeBadge: document.getElementById('res-mode-badge'),
    resQBadge: document.getElementById('res-q-badge'),
    resStatusBadge: document.getElementById('res-status-badge'),
    resBuzzInfo: document.getElementById('res-buzz-info'),
    resAccuracy: document.getElementById('res-accuracy'),
    rateSegCorrect: document.getElementById('rate-seg-correct'),
    rateSegWrong: document.getElementById('rate-seg-wrong'),
    rateSegThrough: document.getElementById('rate-seg-through'),
    capCorrect: document.getElementById('cap-correct'),
    capWrong: document.getElementById('cap-wrong'),
    capThrough: document.getElementById('cap-through'),
    resCorrectMessage: document.getElementById('res-correct-message'),
    chartCard: document.querySelector('.chart-card'),
    chartContainer: document.getElementById('chart-container'),
    resSkipBtn: document.getElementById('res-skip-btn'),
    resAutoBarWrap: document.getElementById('res-auto-bar-wrap'),
    resAutoBar: document.getElementById('res-auto-bar'),

    finalModeBadge: document.getElementById('final-mode-badge'),
    finalScoreHeadline: document.getElementById('final-score-headline'),
    finalPills: document.getElementById('final-pills'),
    finalTableBody: document.getElementById('final-table-body'),
    finalRankCard: document.querySelector('.kpi-rank'),
    finalRankNum: document.getElementById('final-rank-num'),
    finalRankTotal: document.getElementById('final-rank-total'),
    finalScoreFormula: document.getElementById('final-score-formula'),
    finalAvgScore: document.getElementById('final-avg-score'),
    finalDeviation: document.getElementById('final-deviation'),
    finalAutoBarWrap: document.getElementById('final-auto-bar-wrap'),
    finalAutoBar: document.getElementById('final-auto-bar'),

    adminHotspot: document.getElementById('admin-hotspot'),
    adminModal: document.getElementById('admin-modal'),
    adminCloseBtn: document.getElementById('admin-close-btn'),
    adminUrls: document.getElementById('admin-urls'),
    adminStatsInfo: document.getElementById('admin-stats-info'),
    adminResetSeed: document.getElementById('admin-reset-seed'),
    adminResetEmpty: document.getElementById('admin-reset-empty')
  };

  const state = {
    config: null,
    modes: [],
    activeMode: null,
    questions: [],
    currentScreen: 'title',
    currentQuestionIdx: 0,
    phase: 'idle',
    revealedCount: 0,
    buzzCharIndex: 0,
    inputStep: 0,
    answerChars: [],
    sessionResults: [],
    gameStartTime: 0,
    isSecretActive: false,
    skipCallback: null,
    activeTimers: new Set(),
    activeRafs: new Set(),
    lastCountdownTickSec: 5,
    adminTapCount: 0,
    adminTapTimer: null
  };

  /* =========================================================
     FIXED 248.6 x 179.5 ASPECT RATIO SCALING
     ========================================================= */
  function updateStageScale() {
    const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
    els.app.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }

  window.addEventListener('resize', updateStageScale);
  window.addEventListener('orientationchange', () => setTimeout(updateStageScale, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateStageScale);
  }
  updateStageScale();

  function clearAllTimers() {
    for (const id of state.activeTimers) {
      clearTimeout(id);
      clearInterval(id);
    }
    state.activeTimers.clear();
    for (const raf of state.activeRafs) {
      cancelAnimationFrame(raf);
    }
    state.activeRafs.clear();
  }

  function scheduleTimeout(fn, ms) {
    const id = setTimeout(() => {
      state.activeTimers.delete(id);
      fn();
    }, ms);
    state.activeTimers.add(id);
    return id;
  }

  function setModeClass(modeId) {
    els.app.classList.remove('mode-beginner', 'mode-student', 'mode-normal', 'mode-hardcore');
    els.app.classList.add(`mode-${modeId || 'normal'}`);
  }

  function setSecretMode(active) {
    state.isSecretActive = Boolean(active);
    els.app.classList.toggle('secret-mode', state.isSecretActive);
  }

  function hideSkipButtons() {
    state.skipCallback = null;
    els.qSkipBtn.classList.add('hidden');
    els.resSkipBtn.classList.add('hidden');
  }

  function enableSkipButton(btnEl, onSkip) {
    state.skipCallback = onSkip;
    btnEl.classList.remove('hidden');
  }

  function triggerSkip() {
    if (!state.skipCallback) return;
    const cb = state.skipCallback;
    hideSkipButtons();
    clearAllTimers();
    els.qAutoBarWrap.classList.add('hidden');
    els.resAutoBarWrap.classList.add('hidden');
    cb();
  }

  function showScreen(name) {
    state.currentScreen = name;
    for (const [key, el] of Object.entries(els.screens)) {
      el.classList.toggle('active', key === name);
    }
  }

  function startAutoProgressBar(wrapEl, barEl, durationMs, onComplete) {
    wrapEl.classList.remove('hidden');
    barEl.style.transition = 'none';
    barEl.style.transform = 'scaleX(0)';
    void barEl.offsetWidth;
    barEl.style.transition = `transform ${durationMs}ms linear`;
    barEl.style.transform = 'scaleX(1)';

    scheduleTimeout(() => {
      wrapEl.classList.add('hidden');
      onComplete();
    }, durationMs);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderModeCards() {
    els.modeGrid.innerHTML = '';
    state.modes.forEach(mode => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-card card-${mode.id}`;
      btn.innerHTML = `
        <div>
          <div class="mode-card-en">${escapeHtml(mode.english || mode.id.toUpperCase())}</div>
          <div class="mode-card-name">${escapeHtml(mode.name)}</div>
          <p class="mode-card-desc">${escapeHtml(mode.description || '')}</p>
        </div>
        <div class="mode-card-count">挑戦者：${mode.totalPlayers} 人</div>
      `;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        startGameWithMode(mode.id);
      });
      els.modeGrid.appendChild(btn);
    });
  }

  async function fetchConfig() {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (!res.ok) throw new Error('設定の取得に失敗しました');
    const data = await res.json();
    state.config = data;
    state.modes = data.modes || [];
    els.titleMain.textContent = data.eventTitle;
    els.titleSub.textContent = data.eventSubtitle;
    els.titlePlayers.textContent = `全モード合計挑戦者：${data.totalPlayers} 人`;
    renderModeCards();
  }

  /* =========================================================
     GAME FLOW
     ========================================================= */
  function startGameWithMode(modeId) {
    if (state.currentScreen !== 'title') return;
    if (!els.adminModal.classList.contains('hidden')) return;

    // Unlock audio synchronously inside the tap gesture (critical for iPad Safari!)
    window.quizSound.unlock();
    clearAllTimers();

    const mode = state.modes.find(m => m.id === modeId) || state.modes[0];
    if (!mode) return;

    state.activeMode = mode;
    state.questions = (mode.questions || []).slice(0, 3);
    state.currentQuestionIdx = 0;
    state.sessionResults = [];
    state.gameStartTime = performance.now();

    setSecretMode(false);
    setModeClass(mode.id);
    els.qModeBadge.textContent = mode.name;
    els.resModeBadge.textContent = mode.name;
    els.finalModeBadge.textContent = mode.name;

    window.quizSound.playGameBgm();
    startQuestion(0);
  }

  function updateHeaderDots() {
    const total = state.questions.length;
    els.qDots.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('span');
      dot.className = 'q-dot';
      if (i < state.sessionResults.length) {
        dot.classList.add(`done-${state.sessionResults[i].status}`);
      } else if (i === state.currentQuestionIdx) {
        dot.classList.add('active');
      }
      els.qDots.appendChild(dot);
    }
  }

  function startQuestion(qIdx) {
    clearAllTimers();
    hideSkipButtons();
    state.currentQuestionIdx = qIdx;
    state.phase = 'intro';
    state.revealedCount = 0;
    state.buzzCharIndex = 0;
    state.inputStep = 0;

    const q = state.questions[qIdx];
    const total = state.questions.length;
    const isSecretQ = qIdx === 3;

    setSecretMode(isSecretQ);
    els.qNumberBadge.textContent = isSecretQ ? 'SECRET QUESTION 4 / 4' : `QUESTION ${qIdx + 1} / ${total}`;
    updateHeaderDots();
    els.qCharCounter.textContent = '0 文字目';
    els.questionText.innerHTML = '';

    els.countdownArea.classList.remove('active');
    els.countdownBar.style.transform = 'scaleX(1)';
    els.countdownSeconds.textContent = '5.0 秒';

    els.phaseBuzzer.classList.remove('hidden');
    els.buzzerBtn.disabled = true;
    els.buzzerBtn.classList.remove('pressed');
    els.phaseInput.classList.add('hidden');
    els.phaseReveal.classList.add('hidden');
    els.explanationCard.classList.remove('show');
    els.qAutoBarWrap.classList.add('hidden');
    els.judgeOverlay.classList.add('hidden');
    els.judgeOverlay.classList.remove('is-correct', 'is-wrong');

    els.qIntroText.textContent = `第${qIdx + 1}問`;
    els.qIntroFlash.classList.toggle('is-secret-flame', isSecretQ);
    els.qIntroFlash.classList.remove('hidden');

    showScreen('question');
    window.quizSound.playQuestionStart();

    scheduleTimeout(() => {
      els.qIntroFlash.classList.add('hidden');
      els.qIntroFlash.classList.remove('is-secret-flame');
      beginStreaming(q);
    }, isSecretQ ? 1450 : 900);
  }

  function beginStreaming(question) {
    state.phase = 'streaming';
    els.buzzerBtn.disabled = false;

    const chars = Array.from(question.text);
    const startTime = performance.now();
    state.revealedCount = 0;

    const tick = now => {
      if (state.phase !== 'streaming') return;
      const elapsed = now - startTime;
      const targetCount = Math.min(chars.length, Math.floor(elapsed / CHAR_INTERVAL_MS) + 1);

      if (targetCount !== state.revealedCount) {
        state.revealedCount = targetCount;
        const visibleStr = chars.slice(0, targetCount).join('');
        els.questionText.innerHTML = `${escapeHtml(visibleStr)}<span class="streaming-cursor"></span>`;
        els.qCharCounter.textContent = `${targetCount} 文字目`;
      }

      if (targetCount >= chars.length) {
        els.questionText.textContent = question.text;
        beginThinkingCountdown(question);
        return;
      }

      const raf = requestAnimationFrame(tick);
      state.activeRafs.add(raf);
    };

    const raf = requestAnimationFrame(tick);
    state.activeRafs.add(raf);
  }

  function beginThinkingCountdown(question) {
    state.phase = 'countdown';
    state.lastCountdownTickSec = 5;
    els.countdownArea.classList.add('active');
    const startTime = performance.now();

    const frame = now => {
      if (state.phase !== 'countdown') return;
      const elapsed = now - startTime;
      const remaining = Math.max(0, THINKING_TIME_MS - elapsed);
      const ratio = remaining / THINKING_TIME_MS;

      els.countdownBar.style.transform = `scaleX(${ratio})`;
      els.countdownSeconds.textContent = `${(remaining / 1000).toFixed(1)} 秒`;

      const secCeil = Math.ceil(remaining / 1000);
      if (secCeil < state.lastCountdownTickSec && secCeil > 0) {
        state.lastCountdownTickSec = secCeil;
        window.quizSound.playCountdownTick(secCeil <= 2);
      }

      if (remaining <= 0) {
        els.countdownArea.classList.remove('active');
        finishQuestion('through', Array.from(question.text).length);
        return;
      }

      const raf = requestAnimationFrame(frame);
      state.activeRafs.add(raf);
    };

    const raf = requestAnimationFrame(frame);
    state.activeRafs.add(raf);
  }

  function handleBuzz() {
    if (state.phase !== 'streaming' && state.phase !== 'countdown') return;

    const q = state.questions[state.currentQuestionIdx];
    const chars = Array.from(q.text);
    const buzzPos = Math.max(1, Math.min(chars.length, state.revealedCount || 1));

    state.phase = 'input';
    state.buzzCharIndex = buzzPos;
    state.inputStep = 0;
    state.answerChars = Array.from(q.answerInput);

    els.buzzerBtn.classList.add('pressed');
    els.buzzerBtn.disabled = true;
    els.countdownArea.classList.remove('active');
    window.quizSound.playBuzz();

    const seen = chars.slice(0, buzzPos).join('');
    els.questionText.innerHTML = `${escapeHtml(seen)}<span class="buzz-slash">/</span>`;
    els.qCharCounter.textContent = `${buzzPos} 文字目で早押し！`;

    els.phaseBuzzer.classList.add('hidden');
    els.phaseInput.classList.remove('hidden');

    renderAnswerInputStep(q);
  }

  function getDummyPoolForChar(targetChar, customPool) {
    const candidates = [];
    if (customPool) {
      for (const ch of Array.from(customPool)) {
        if (ch !== targetChar && !candidates.includes(ch)) candidates.push(ch);
      }
    }

    let fallback = HIRAGANA_POOL;
    if (/[ァ-ヶー]/.test(targetChar)) fallback = KATAKANA_POOL;
    else if (/[A-Za-z]/.test(targetChar)) fallback = ALPHA_POOL;
    else if (/[0-9]/.test(targetChar)) fallback = DIGIT_POOL;

    for (const ch of Array.from(fallback)) {
      if (ch !== targetChar && !candidates.includes(ch)) candidates.push(ch);
    }
    return candidates;
  }

  function buildFourChoices(targetChar, customPool) {
    const pool = getDummyPoolForChar(targetChar, customPool);
    const dummies = [];
    const copy = pool.slice();
    while (dummies.length < 3 && copy.length > 0) {
      const idx = Math.floor(Math.random() * copy.length);
      dummies.push(copy.splice(idx, 1)[0]);
    }
    const choices = [targetChar, ...dummies];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    return choices;
  }

  function renderAnswerInputStep(question) {
    els.answerSlots.innerHTML = '';
    state.answerChars.forEach((ch, idx) => {
      const slot = document.createElement('div');
      slot.className = 'answer-slot';
      if (idx < state.inputStep) {
        slot.classList.add('filled');
        slot.textContent = ch;
      } else if (idx === state.inputStep) {
        slot.classList.add('current');
        slot.textContent = '？';
      }
      els.answerSlots.appendChild(slot);
    });

    const targetChar = state.answerChars[state.inputStep];
    const choices = buildFourChoices(targetChar, question.choicesPool);

    els.choicesGrid.innerHTML = '';
    choices.forEach(ch => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      btn.textContent = ch;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        handleChoicePick(btn, ch, targetChar, question);
      });
      els.choicesGrid.appendChild(btn);
    });
  }

  function handleChoicePick(btn, pickedChar, targetChar, question) {
    if (state.phase !== 'input') return;

    if (pickedChar === targetChar) {
      window.quizSound.playCharTap();
      btn.classList.add('picked-correct');
      state.inputStep += 1;

      if (state.inputStep >= state.answerChars.length) {
        const slots = els.answerSlots.querySelectorAll('.answer-slot');
        if (slots[state.inputStep - 1]) {
          slots[state.inputStep - 1].classList.remove('current');
          slots[state.inputStep - 1].classList.add('filled');
          slots[state.inputStep - 1].textContent = pickedChar;
        }
        finishQuestion('correct', state.buzzCharIndex);
      } else {
        renderAnswerInputStep(question);
      }
    } else {
      btn.classList.add('picked-wrong');
      finishQuestion('wrong', state.buzzCharIndex);
    }
  }

  function finishQuestion(status, buzzCharIndex) {
    clearAllTimers();
    state.phase = 'reveal';

    const q = state.questions[state.currentQuestionIdx];
    const chars = Array.from(q.text);

    if (status === 'through') {
      els.questionText.textContent = q.text;
      els.qCharCounter.textContent = '時間切れ（未回答）';
    } else {
      const seen = chars.slice(0, buzzCharIndex).join('');
      const rest = chars.slice(buzzCharIndex).join('');
      els.questionText.innerHTML =
        `${escapeHtml(seen)}<span class="buzz-slash">/</span>` +
        `<span class="unseen-rest">${escapeHtml(rest)}</span>`;
    }

    els.phaseBuzzer.classList.add('hidden');
    els.phaseInput.classList.add('hidden');
    els.countdownArea.classList.remove('active');

    const answerPromise = fetch('/api/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modeId: state.activeMode.id,
        questionId: q.id,
        status,
        buzzCharIndex
      })
    })
      .then(r => r.json())
      .catch(err => {
        console.error('Answer submit failed:', err);
        return null;
      });

    state.sessionResults.push({
      questionId: q.id,
      text: q.text,
      status,
      buzzCharIndex
    });
    updateHeaderDots();

    if (status === 'correct') {
      window.quizSound.playCorrect();
      els.judgeOverlay.classList.remove('hidden', 'is-wrong');
      els.judgeOverlay.classList.add('is-correct');
      els.judgeSymbol.textContent = '○';
      els.judgeLabel.textContent = 'CORRECT!';
    } else if (status === 'wrong') {
      window.quizSound.playWrong();
      els.judgeOverlay.classList.remove('hidden', 'is-correct');
      els.judgeOverlay.classList.add('is-wrong');
      els.judgeSymbol.textContent = '×';
      els.judgeLabel.textContent = 'WRONG';
    } else {
      window.quizSound.playThrough();
      els.judgeOverlay.classList.add('hidden');
    }

    els.answerDisplayText.textContent = q.answerDisplay;
    els.explanationText.textContent = q.explanation;
    els.explanationCard.classList.remove('show');
    els.phaseReveal.classList.remove('hidden');

    if (status !== 'through') {
      scheduleTimeout(() => {
        els.judgeOverlay.classList.add('hidden');
      }, 960);
    }

    const explanationStartDelay = status === 'through' ? 280 : 450;
    scheduleTimeout(() => {
      els.explanationCard.classList.add('show');

      scheduleTimeout(() => {
        const goToResult = async () => {
          hideSkipButtons();
          const stats = await answerPromise;
          showQuestionResultScreen(q, status, buzzCharIndex, stats);
        };
        enableSkipButton(els.qSkipBtn, goToResult);
        startAutoProgressBar(els.qAutoBarWrap, els.qAutoBar, EXPLANATION_WAIT_MS, goToResult);
      }, 750);
    }, explanationStartDelay);
  }

  /* =========================================================
     ③ PER-QUESTION RESULT SCREEN
     ========================================================= */
  function showQuestionResultScreen(question, status, buzzCharIndex, stats) {
    clearAllTimers();
    hideSkipButtons();
    els.resAutoBarWrap.classList.add('hidden');
    els.chartCard.classList.remove('ratio-active');
    els.chartContainer.classList.remove('reveal-ratio');

    els.resQBadge.textContent = `QUESTION ${state.currentQuestionIdx + 1} RESULT`;
    els.resStatusBadge.className = `res-status-badge status-${status}`;
    if (status === 'correct') {
      els.resStatusBadge.textContent = '正解！';
      els.resBuzzInfo.textContent = `${buzzCharIndex} 文字目で早押し正解`;
    } else if (status === 'wrong') {
      els.resStatusBadge.textContent = '不正解';
      els.resBuzzInfo.textContent = `${buzzCharIndex} 文字目で早押し誤答`;
    } else {
      els.resStatusBadge.textContent = '未回答（スルー）';
      els.resBuzzInfo.textContent = 'ボタンは押されませんでした';
    }

    const accuracy = stats ? stats.accuracyRate.toFixed(1) : '0.0';
    els.resAccuracy.textContent = accuracy;

    // Horizontal 3-segment accuracy bar: Red (left = correct), Blue (middle = wrong), Gray (right = through)
    const totalAttempts = stats ? stats.totalAttempts : 0;
    const correctCount = stats ? stats.correctCount : 0;
    const throughCount = stats ? stats.throughCount : 0;
    const wrongCount =
      stats && typeof stats.wrongCount === 'number'
        ? stats.wrongCount
        : Math.max(0, totalAttempts - correctCount - throughCount);

    const correctPctBar = totalAttempts > 0 ? (correctCount / totalAttempts) * 100 : 0;
    const wrongPctBar = totalAttempts > 0 ? (wrongCount / totalAttempts) * 100 : 0;
    const throughPctBar = totalAttempts > 0 ? (throughCount / totalAttempts) * 100 : 0;

    els.rateSegCorrect.style.width = '0%';
    els.rateSegWrong.style.width = '0%';
    els.rateSegThrough.style.width = '0%';
    els.capCorrect.textContent = `${correctPctBar.toFixed(1)}%`;
    els.capWrong.textContent = `${wrongPctBar.toFixed(1)}%`;
    els.capThrough.textContent = `${throughPctBar.toFixed(1)}%`;

    if (stats && status === 'correct' && stats.correctRank === 1) {
      els.resCorrectMessage.innerHTML = `あなたは<span class="highlight-num">初めて</span>の正解者です！`;
    } else if (stats && status === 'correct' && stats.correctRank) {
      els.resCorrectMessage.innerHTML = `あなたは<span class="highlight-num">${stats.correctRank}</span>人目の正解者です！`;
    } else if (stats) {
      els.resCorrectMessage.innerHTML = `これまでの正解者：<span class="highlight-num">${stats.correctCount}</span>人`;
    } else {
      els.resCorrectMessage.textContent = 'データを集計中...';
    }

    const dist = (stats && stats.distribution) || Array.from(question.text).map((ch, idx) => ({
      charIndex: idx + 1,
      char: ch,
      total: 0,
      correct: 0,
      wrong: 0
    }));

    const maxTotal = Math.max(1, ...dist.map(d => d.total), throughCount);
    els.chartContainer.innerHTML = '';

    const barWraps = [];
    dist.forEach(item => {
      const col = document.createElement('div');
      col.className = 'bar-col';
      const isYou = status !== 'through' && item.charIndex === buzzCharIndex;
      if (isYou) col.classList.add('is-you');

      const track = document.createElement('div');
      track.className = 'bar-track';

      const wrap = document.createElement('div');
      wrap.className = 'bar-fill-wrap';
      const targetHeightPct = item.total > 0 ? Math.max(6, (item.total / maxTotal) * 100) : 0;
      wrap.dataset.targetHeight = `${targetHeightPct}%`;

      if (isYou) {
        const marker = document.createElement('div');
        marker.className = 'you-marker';
        marker.innerHTML = '<span class="you-marker-label">あなた</span><span class="you-marker-tri">▼</span>';
        wrap.appendChild(marker);
      }

      const fill = document.createElement('div');
      fill.className = 'bar-fill';

      if (item.total > 0) {
        const correctPct = (item.correct / item.total) * 100;
        const wrongPct = (item.wrong / item.total) * 100;

        const segWrong = document.createElement('div');
        segWrong.className = 'bar-seg-wrong';
        segWrong.style.setProperty('--wrong-pct', `${wrongPct}%`);

        const segCorrect = document.createElement('div');
        segCorrect.className = 'bar-seg-correct';
        segCorrect.style.setProperty('--correct-pct', `${correctPct}%`);

        fill.appendChild(segWrong);
        fill.appendChild(segCorrect);
      }

      wrap.appendChild(fill);
      track.appendChild(wrap);
      col.appendChild(track);

      const charEl = document.createElement('div');
      charEl.className = 'bar-char';
      charEl.textContent = item.char;
      col.appendChild(charEl);

      els.chartContainer.appendChild(col);
      barWraps.push(wrap);
    });

    // Final column after the last character: "未回答" (Gray)
    {
      const col = document.createElement('div');
      col.className = 'bar-col bar-col-through';
      const isYouThrough = status === 'through';
      if (isYouThrough) col.classList.add('is-you');

      const track = document.createElement('div');
      track.className = 'bar-track';

      const wrap = document.createElement('div');
      wrap.className = 'bar-fill-wrap';
      const targetHeightPct = throughCount > 0 ? Math.max(6, (throughCount / maxTotal) * 100) : 0;
      wrap.dataset.targetHeight = `${targetHeightPct}%`;

      if (isYouThrough) {
        const marker = document.createElement('div');
        marker.className = 'you-marker';
        marker.innerHTML = '<span class="you-marker-label">あなた</span><span class="you-marker-tri">▼</span>';
        wrap.appendChild(marker);
      }

      const fill = document.createElement('div');
      fill.className = 'bar-fill bar-fill-through';
      if (throughCount > 0) {
        const segThrough = document.createElement('div');
        segThrough.className = 'bar-seg-through';
        fill.appendChild(segThrough);
      }

      wrap.appendChild(fill);
      track.appendChild(wrap);
      col.appendChild(track);

      const charEl = document.createElement('div');
      charEl.className = 'bar-char bar-char-through';
      charEl.textContent = '未回答';
      col.appendChild(charEl);

      els.chartContainer.appendChild(col);
      barWraps.push(wrap);
    }

    showScreen('result');

    // Animate horizontal accuracy bar right away
    scheduleTimeout(() => {
      els.rateSegCorrect.style.width = `${correctPctBar}%`;
      els.rateSegWrong.style.width = `${wrongPctBar}%`;
      els.rateSegThrough.style.width = `${throughPctBar}%`;
    }, 120);

    // Stage 1: Bars rise smoothly (with ▼ riding right on top of player's bar)
    scheduleTimeout(() => {
      window.quizSound.playChartReveal();
      barWraps.forEach(wrap => {
        wrap.style.height = wrap.dataset.targetHeight;
      });

      // Stage 2: Red (bottom = correct) / Blue (top = wrong) / Gray (未回答) reveal smoothly
      scheduleTimeout(() => {
        els.chartCard.classList.add('ratio-active');
        els.chartContainer.classList.add('reveal-ratio');

        scheduleTimeout(() => {
          const advanceFromResult = () => {
            hideSkipButtons();
            if (state.currentQuestionIdx + 1 < state.questions.length) {
              startQuestion(state.currentQuestionIdx + 1);
              return;
            }

            // Secret 4th question unlock check at the end of Q3's result screen:
            // >= 2 correct out of 3 AND elapsed time < 65 seconds from game start
            if (state.currentQuestionIdx === 2 && state.activeMode && state.activeMode.secretQuestion) {
              const elapsedSec = (performance.now() - state.gameStartTime) / 1000;
              const correctSoFar = state.sessionResults.filter(r => r.status === 'correct').length;
              if (correctSoFar >= 2 && elapsedSec < SECRET_TIME_LIMIT_SEC) {
                state.questions.push(state.activeMode.secretQuestion);
                startQuestion(3);
                return;
              }
            }

            submitAndShowFinalResult();
          };

          enableSkipButton(els.resSkipBtn, advanceFromResult);
          startAutoProgressBar(els.resAutoBarWrap, els.resAutoBar, RESULT_WAIT_MS, advanceFromResult);
        }, 900);
      }, 1050);
    }, 550);
  }

  /* =========================================================
     ⑤ FINAL RESULT SCREEN
     ========================================================= */
  async function submitAndShowFinalResult() {
    clearAllTimers();
    hideSkipButtons();
    setSecretMode(false);
    els.finalAutoBarWrap.classList.add('hidden');

    let summary = null;
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modeId: state.activeMode.id,
          details: state.sessionResults.map(r => ({
            questionId: r.questionId,
            status: r.status,
            buzzCharIndex: r.buzzCharIndex
          }))
        })
      });
      summary = await res.json();
    } catch (err) {
      console.error('Session submit failed:', err);
    }

    const totalQ = state.sessionResults.length;
    const correctCount = summary
      ? summary.correctCount
      : state.sessionResults.filter(r => r.status === 'correct').length;

    els.finalScoreHeadline.textContent = `${totalQ}問中 ${correctCount}問正解`;

    els.finalPills.innerHTML = '';
    state.sessionResults.forEach(r => {
      const pill = document.createElement('div');
      pill.className = `final-pill ${r.status}`;
      pill.textContent = r.status === 'correct' ? '○' : r.status === 'wrong' ? '×' : '－';
      els.finalPills.appendChild(pill);
    });

    els.finalTableBody.innerHTML = '';
    state.sessionResults.forEach((r, idx) => {
      const tr = document.createElement('tr');
      const resSymbol = r.status === 'correct' ? '○' : r.status === 'wrong' ? '×' : '－';
      const buzzText = r.status === 'through' ? 'スルー' : `${r.buzzCharIndex}文字目`;
      tr.innerHTML = `
        <td><strong>Q${idx + 1}</strong></td>
        <td class="cell-text">${escapeHtml(r.text)}</td>
        <td class="cell-buzz">${escapeHtml(buzzText)}</td>
        <td class="cell-res ${r.status}">${resSymbol}</td>
      `;
      els.finalTableBody.appendChild(tr);
    });

    els.finalRankNum.textContent = summary ? String(summary.overallRank) : '-';
    els.finalRankTotal.textContent = summary ? `${summary.totalPlayers} 人中` : '-- 人中';
    els.finalRankCard.classList.remove('rank-gold', 'rank-silver', 'rank-bronze');
    if (summary && summary.overallRank === 1) {
      els.finalRankCard.classList.add('rank-gold');
    } else if (summary && summary.overallRank === 2) {
      els.finalRankCard.classList.add('rank-silver');
    } else if (summary && summary.overallRank === 3) {
      els.finalRankCard.classList.add('rank-bronze');
    }
    els.finalScoreFormula.textContent = summary
      ? `総合スコア: ${summary.totalScore}（低いほど上位）`
      : '';
    els.finalAvgScore.textContent = summary ? summary.averageCorrect.toFixed(2) : '--';
    els.finalDeviation.textContent =
      summary && summary.buzzDeviation !== null ? summary.buzzDeviation.toFixed(1) : '---';

    const kpiCards = Array.from(els.screens.final.querySelectorAll('.kpi-card'));
    kpiCards.forEach(c => c.classList.remove('show'));

    showScreen('final');

    kpiCards.forEach((card, idx) => {
      scheduleTimeout(() => {
        card.classList.add('show');
      }, 280 + idx * 240);
    });

    scheduleTimeout(() => {
      startAutoProgressBar(els.finalAutoBarWrap, els.finalAutoBar, FINAL_WAIT_MS, () => {
        showThankYouScreen();
      });
    }, 1150);
  }

  /* =========================================================
     ⑥ THANK YOU SCREEN
     ========================================================= */
  function showThankYouScreen() {
    clearAllTimers();
    hideSkipButtons();
    els.screens.thankyou.classList.remove('rays-active');
    showScreen('thankyou');
    window.quizSound.playEndBgm();

    // 1.2s after end music begins, trigger radial light-ray burst from "Thank you for playing!"
    scheduleTimeout(() => {
      els.screens.thankyou.classList.add('rays-active');
    }, THANKYOU_RAY_DELAY_MS);

    scheduleTimeout(() => {
      returnToTitle();
    }, THANKYOU_WAIT_MS);
  }

  function returnToTitle() {
    clearAllTimers();
    hideSkipButtons();
    setSecretMode(false);
    els.screens.thankyou.classList.remove('rays-active');
    setModeClass('normal');
    showScreen('title');
    window.quizSound.playTitleBgm();
    // Refresh config & player counts silently in the background (no UI freeze!)
    fetchConfig().catch(() => {});
  }

  /* =========================================================
     ADMIN MODAL
     ========================================================= */
  async function openAdminModal() {
    els.adminModal.classList.remove('hidden');
    try {
      const res = await fetch('/api/admin/status', { cache: 'no-store' });
      const data = await res.json();
      els.adminUrls.innerHTML =
        data.lanUrls && data.lanUrls.length > 0
          ? data.lanUrls.map(u => `<div>${escapeHtml(u)}</div>`).join('')
          : `<div>${escapeHtml(window.location.origin)}</div>`;
      const breakdown = (data.modes || []).map(m => `${m.name}: ${m.players}人`).join(' / ');
      els.adminStatsInfo.textContent = `合計 ${data.totalPlayers}人（${breakdown}）`;
    } catch (err) {
      els.adminStatsInfo.textContent = 'ステータス取得エラー';
    }
  }

  async function resetStats(mode) {
    const label = mode === 'empty' ? '全モードのデータを0件にリセット' : '各モード60人分のダミーを再生成';
    if (!window.confirm(`${label}しますか？`)) return;
    await fetch('/api/admin/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, count: 60 })
    });
    await openAdminModal();
    await fetchConfig();
  }

  /* =========================================================
     EVENT BINDINGS
     ========================================================= */
  // Unlock audio & start Title BGM on first interaction anywhere if autoplay was blocked
  window.addEventListener('pointerdown', () => {
    window.quizSound.unlock();
    if (state.currentScreen === 'title' && window.quizSound.desiredBgm !== 'title') {
      window.quizSound.playTitleBgm();
    }
  }, { passive: true });

  els.buzzerBtn.addEventListener('pointerdown', e => {
    e.preventDefault();
    handleBuzz();
  });

  els.qSkipBtn.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    triggerSkip();
  });

  els.resSkipBtn.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    triggerSkip();
  });

  els.screens.thankyou.addEventListener('pointerdown', () => {
    if (state.currentScreen === 'thankyou') {
      returnToTitle();
    }
  });

  // Hidden Admin trigger: 5 rapid taps on top-left corner of Title screen
  els.adminHotspot.addEventListener('pointerdown', e => {
    e.stopPropagation();
    state.adminTapCount += 1;
    clearTimeout(state.adminTapTimer);
    if (state.adminTapCount >= 5) {
      state.adminTapCount = 0;
      openAdminModal();
    } else {
      state.adminTapTimer = setTimeout(() => {
        state.adminTapCount = 0;
      }, 1500);
    }
  });

  els.adminCloseBtn.addEventListener('click', () => {
    els.adminModal.classList.add('hidden');
  });
  els.adminResetSeed.addEventListener('click', () => resetStats('seed'));
  els.adminResetEmpty.addEventListener('click', () => resetStats('empty'));

  // Keyboard shortcuts for convenient PC testing
  window.addEventListener('keydown', e => {
    if (e.code === 'Space' && state.currentScreen === 'question') {
      e.preventDefault();
      handleBuzz();
    } else if (e.key === 'a' && state.currentScreen === 'title') {
      openAdminModal();
    }
  });

  // Initialize
  fetchConfig()
    .then(() => {
      window.quizSound.playTitleBgm();
    })
    .catch(err => console.error('Initial load error:', err));
})();
