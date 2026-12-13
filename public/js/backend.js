/**
 * Dual Backend Abstraction (Cloud Firestore OR Local Node.js Server)
 * - If window.FIREBASE_CONFIG.apiKey & projectId are set -> uses Cloud Firestore directly.
 * - Otherwise -> uses local /api/* endpoints seamlessly.
 */
(() => {
  const FB_VERSION = '10.14.1';
  const isFirebaseConfigured = Boolean(
    window.FIREBASE_CONFIG &&
      window.FIREBASE_CONFIG.apiKey &&
      window.FIREBASE_CONFIG.projectId
  );

  let fbPromise = null;
  let cachedConfig = null;

  function getFirebase() {
    if (!fbPromise) {
      fbPromise = (async () => {
        const [{ initializeApp }, firestore] = await Promise.all([
          import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app.js`),
          import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-firestore.js`)
        ]);
        const app = initializeApp(window.FIREBASE_CONFIG);
        const db = firestore.getFirestore(app);
        return { db, fs: firestore };
      })();
    }
    return fbPromise;
  }

  function getAllModeQuestions(mode) {
    const list = [...(mode.questions || [])];
    if (mode.secretQuestion) list.push(mode.secretQuestion);
    return list;
  }

  async function ensureFirestoreConfig() {
    const { db, fs } = await getFirebase();
    const ref = fs.doc(db, 'config', 'main');
    const snap = await fs.getDoc(ref);
    if (snap.exists()) {
      cachedConfig = snap.data();
      return cachedConfig;
    }
    // First-time bootstrap from bundled /data/questions.json
    const res = await fetch('/data/questions.json', { cache: 'no-store' });
    const initial = await res.json();
    await fs.setDoc(ref, initial);
    cachedConfig = initial;
    return initial;
  }

  async function commitBatchedOps(db, fs, ops) {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = fs.writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        if (op.type === 'set') batch.set(op.ref, op.data);
        else if (op.type === 'delete') batch.delete(op.ref);
      }
      await batch.commit();
    }
  }

  /* Lightweight client-side realistic seed generator (for Firebase admin 1-click seed) */
  function createSeedOps(db, fs, config, visitorsPerMode = 60) {
    let state = 20261211 >>> 0;
    const rand = () => {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const gauss = (mean, sd) => {
      let u = 0, v = 0;
      while (u === 0) u = rand();
      while (v === 0) v = rand();
      return mean + Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sd;
    };
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const ops = [];

    const modeBoost = { beginner: 0.14, student: 0.04, normal: 0.0, hardcore: -0.14 };

    for (const mode of config.modes) {
      const boost = modeBoost[mode.id] ?? 0;
      const baseTime = Date.now() - visitorsPerMode * 180000;

      for (let i = 0; i < visitorsPerMode; i++) {
        const skill = (rand() - 0.5) * 0.36;
        let correctCount = 0;
        let totalScore = 0;
        const details = [];
        const sessionKey = `seed-${mode.id}-${i + 1}`;

        mode.questions.forEach((q, qIdx) => {
          const len = Math.max(1, Array.from(q.text).length);
          const throughProb = clamp(0.1 - boost * 0.35, 0.03, 0.25);
          let status, buzzCharIndex;
          if (rand() < throughProb) {
            status = 'through';
            buzzCharIndex = len;
          } else {
            const peak = qIdx === 0 ? 0.44 : qIdx === 1 ? 0.62 : 0.72;
            buzzCharIndex = clamp(Math.round(gauss(len * (peak - skill * 0.25), len * 0.13)), 2, len);
            const prob = clamp(0.64 + boost + skill * 0.4, 0.15, 0.94);
            status = rand() < prob ? 'correct' : 'wrong';
          }
          const ts = baseTime + i * 180000 + qIdx * 20000;
          ops.push({
            type: 'set',
            ref: fs.doc(fs.collection(db, 'answers')),
            data: { modeId: mode.id, questionId: q.id, status, buzzCharIndex, timestamp: ts, sessionKey }
          });
          if (status === 'correct') {
            correctCount += 1;
            totalScore += -100 + buzzCharIndex;
          } else {
            totalScore += 100 + buzzCharIndex;
          }
          details.push({ questionId: q.id, status, buzzCharIndex });
        });

        ops.push({
          type: 'set',
          ref: fs.doc(fs.collection(db, 'sessions')),
          data: {
            modeId: mode.id,
            correctCount,
            totalScore,
            details,
            timestamp: baseTime + i * 180000 + 80000,
            sessionKey
          }
        });

        if (mode.secretQuestion && correctCount >= 2 && rand() < 0.7) {
          const sq = mode.secretQuestion;
          const slen = Math.max(1, Array.from(sq.text).length);
          const sStatus = rand() < 0.18 ? 'through' : rand() < clamp(0.5 + boost, 0.2, 0.8) ? 'correct' : 'wrong';
          const sPos = sStatus === 'through' ? slen : clamp(Math.round(gauss(slen * 0.65, slen * 0.14)), 2, slen);
          ops.push({
            type: 'set',
            ref: fs.doc(fs.collection(db, 'answers')),
            data: { modeId: mode.id, questionId: sq.id, status: sStatus, buzzCharIndex: sPos, timestamp: baseTime + i * 180000 + 70000, sessionKey }
          });
        }
      }
    }
    return ops;
  }

  /* =========================================================
     FIREBASE IMPLEMENTATION
     ========================================================= */
  const firebaseApi = {
    isFirebase: true,

    async getConfig() {
      const { db, fs } = await getFirebase();
      const [config, sessSnap] = await Promise.all([
        ensureFirestoreConfig(),
        fs.getDocs(fs.collection(db, 'sessions'))
      ]);
      const counts = {};
      sessSnap.forEach(docSnap => {
        const m = docSnap.data().modeId;
        counts[m] = (counts[m] || 0) + 1;
      });
      const modes = config.modes.map(m => ({
        id: m.id,
        name: m.name,
        english: m.english,
        description: m.description,
        totalPlayers: counts[m.id] || 0,
        questions: (m.questions || []).slice(0, 3),
        secretQuestion: m.secretQuestion || null
      }));
      const totalPlayers = modes.reduce((s, m) => s + m.totalPlayers, 0);
      return {
        eventTitle: config.eventTitle || '早押し3問勝負！',
        eventSubtitle: config.eventSubtitle || 'AZ - QUIZ',
        totalPlayers,
        modes
      };
    },

    async submitAnswer({ modeId, questionId, status, buzzCharIndex, sessionKey }) {
      const { db, fs } = await getFirebase();
      const config = cachedConfig || (await ensureFirestoreConfig());
      const mode = config.modes.find(m => m.id === modeId);
      const question = mode ? getAllModeQuestions(mode).find(q => q.id === questionId) : null;
      const chars = Array.from(question ? question.text : '');
      const maxLen = Math.max(1, chars.length);
      const safeStatus = ['correct', 'wrong', 'through'].includes(status) ? status : 'through';
      const safeIdx = safeStatus === 'through' ? maxLen : Math.max(1, Math.min(maxLen, Number(buzzCharIndex) || maxLen));

      await fs.addDoc(fs.collection(db, 'answers'), {
        modeId,
        questionId,
        status: safeStatus,
        buzzCharIndex: safeIdx,
        timestamp: Date.now(),
        sessionKey: sessionKey || ''
      });

      const q = fs.query(fs.collection(db, 'answers'), fs.where('questionId', '==', questionId));
      const snap = await fs.getDocs(q);
      const records = [];
      snap.forEach(d => records.push(d.data()));

      const totalAttempts = records.length;
      const correctCount = records.filter(r => r.status === 'correct').length;
      const wrongCount = records.filter(r => r.status === 'wrong').length;
      const throughCount = records.filter(r => r.status === 'through').length;
      const accuracyRate = totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 1000) / 10 : 0;

      const distribution = chars.map((ch, idx) => ({
        charIndex: idx + 1,
        char: ch,
        total: 0,
        correct: 0,
        wrong: 0
      }));
      for (const r of records) {
        if (r.status === 'correct' || r.status === 'wrong') {
          const ci = Math.max(1, Math.min(chars.length, Math.round(r.buzzCharIndex)));
          const cell = distribution[ci - 1];
          if (cell) {
            cell.total += 1;
            if (r.status === 'correct') cell.correct += 1;
            else cell.wrong += 1;
          }
        }
      }

      return {
        modeId,
        questionId,
        totalAttempts,
        correctCount,
        wrongCount,
        throughCount,
        accuracyRate,
        correctRank: safeStatus === 'correct' ? correctCount : null,
        playerStatus: safeStatus,
        playerBuzzCharIndex: safeStatus === 'through' ? null : safeIdx,
        distribution
      };
    },

    async submitSession({ modeId, details, sessionKey }) {
      const { db, fs } = await getFirebase();
      const config = cachedConfig || (await ensureFirestoreConfig());
      const mode = config.modes.find(m => m.id === modeId);
      const qMap = new Map((mode ? getAllModeQuestions(mode) : []).map(q => [q.id, q]));

      let correctCount = 0;
      let totalScore = 0;
      const cleanDetails = (details || []).map(item => {
        const q = qMap.get(item.questionId);
        const maxLen = q ? Array.from(q.text).length : 40;
        const st = ['correct', 'wrong', 'through'].includes(item.status) ? item.status : 'through';
        const bi = st === 'through' ? maxLen : Math.max(1, Math.min(maxLen, Number(item.buzzCharIndex) || maxLen));
        if (st === 'correct') {
          correctCount += 1;
          totalScore += -100 + bi;
        } else {
          totalScore += 100 + bi;
        }
        return { questionId: item.questionId, status: st, buzzCharIndex: bi };
      });

      await fs.addDoc(fs.collection(db, 'sessions'), {
        modeId,
        correctCount,
        totalScore,
        details: cleanDetails,
        timestamp: Date.now(),
        sessionKey: sessionKey || ''
      });

      const sessSnap = await fs.getDocs(
        fs.query(fs.collection(db, 'sessions'), fs.where('modeId', '==', modeId))
      );
      const sessions = [];
      sessSnap.forEach(d => sessions.push(d.data()));

      const totalPlayers = sessions.length;
      const averageCorrect =
        totalPlayers > 0
          ? Math.round((sessions.reduce((s, x) => s + (x.correctCount || 0), 0) / totalPlayers) * 100) / 100
          : 0;
      const betterCount = sessions.filter(s => s.totalScore < totalScore).length;
      const overallRank = betterCount + 1;

      // Buzz deviation for correctly answered questions
      const correctDetails = cleanDetails.filter(d => d.status === 'correct');
      let buzzDeviation = null;
      if (correctDetails.length > 0) {
        const devs = [];
        for (const d of correctDetails) {
          const ansSnap = await fs.getDocs(
            fs.query(fs.collection(db, 'answers'), fs.where('questionId', '==', d.questionId))
          );
          const recs = [];
          ansSnap.forEach(docSnap => recs.push(docSnap.data()));
          let samples = recs.filter(r => r.status === 'correct').map(r => r.buzzCharIndex);
          if (samples.length < 2) {
            samples = recs.filter(r => r.status === 'correct' || r.status === 'wrong').map(r => r.buzzCharIndex);
          }
          if (samples.length < 2) {
            devs.push(50.0);
          } else {
            const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
            const sd = Math.sqrt(samples.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / samples.length);
            devs.push(sd < 1e-6 ? 50.0 : Math.max(20, Math.min(85, 50 + (10 * (mean - d.buzzCharIndex)) / sd)));
          }
        }
        buzzDeviation = Math.round((devs.reduce((a, b) => a + b, 0) / devs.length) * 10) / 10;
      }

      return {
        modeId,
        modeName: mode ? mode.name : modeId,
        correctCount,
        totalQuestions: cleanDetails.length || 3,
        totalScore,
        averageCorrect,
        buzzDeviation,
        overallRank,
        totalPlayers
      };
    },

    async getAdminStatus() {
      const cfg = await this.getConfig();
      return {
        totalPlayers: cfg.totalPlayers,
        seeded: false,
        publicUrl: window.location.origin,
        lanUrls: [window.location.origin],
        modes: cfg.modes.map(m => ({ id: m.id, name: m.name, players: m.totalPlayers }))
      };
    },

    async getAdminQuestions() {
      return ensureFirestoreConfig();
    },

    async saveAdminQuestions(data) {
      const { db, fs } = await getFirebase();
      await fs.setDoc(fs.doc(db, 'config', 'main'), data);
      cachedConfig = data;
      return { ok: true };
    },

    async getAdminSessions(modeId = 'all') {
      const { db, fs } = await getFirebase();
      const config = await ensureFirestoreConfig();
      const modeNames = new Map(config.modes.map(m => [m.id, m.name]));
      const q =
        modeId === 'all'
          ? fs.collection(db, 'sessions')
          : fs.query(fs.collection(db, 'sessions'), fs.where('modeId', '==', modeId));
      const snap = await fs.getDocs(q);
      const rows = [];
      snap.forEach(d => {
        const s = d.data();
        rows.push({
          id: d.id,
          modeId: s.modeId,
          modeName: modeNames.get(s.modeId) || s.modeId,
          correctCount: s.correctCount,
          totalQuestions: (s.details || []).length || 3,
          totalScore: s.totalScore,
          details: s.details || [],
          timestamp: s.timestamp || 0
        });
      });
      rows.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      return { sessions: rows };
    },

    async deleteAdminSession(modeId, sessionId) {
      const { db, fs } = await getFirebase();
      const sessRef = fs.doc(db, 'sessions', sessionId);
      const sessSnap = await fs.getDoc(sessRef);
      if (!sessSnap.exists()) return { ok: false };
      const sess = sessSnap.data();

      const ops = [{ type: 'delete', ref: sessRef }];
      if (sess.sessionKey) {
        const ansSnap = await fs.getDocs(
          fs.query(fs.collection(db, 'answers'), fs.where('sessionKey', '==', sess.sessionKey))
        );
        ansSnap.forEach(d => ops.push({ type: 'delete', ref: d.ref }));
      }
      await commitBatchedOps(db, fs, ops);
      return { ok: true };
    },

    async resetStats(payload) {
      const { db, fs } = await getFirebase();
      const config = await ensureFirestoreConfig();

      if (payload.mode === 'empty_mode' && payload.modeId) {
        const [sSnap, aSnap] = await Promise.all([
          fs.getDocs(fs.query(fs.collection(db, 'sessions'), fs.where('modeId', '==', payload.modeId))),
          fs.getDocs(fs.query(fs.collection(db, 'answers'), fs.where('modeId', '==', payload.modeId)))
        ]);
        const ops = [];
        sSnap.forEach(d => ops.push({ type: 'delete', ref: d.ref }));
        aSnap.forEach(d => ops.push({ type: 'delete', ref: d.ref }));
        await commitBatchedOps(db, fs, ops);
        return { ok: true };
      }

      // Clear all sessions & answers
      const [allS, allA] = await Promise.all([
        fs.getDocs(fs.collection(db, 'sessions')),
        fs.getDocs(fs.collection(db, 'answers'))
      ]);
      const delOps = [];
      allS.forEach(d => delOps.push({ type: 'delete', ref: d.ref }));
      allA.forEach(d => delOps.push({ type: 'delete', ref: d.ref }));
      await commitBatchedOps(db, fs, delOps);

      if (payload.mode === 'seed') {
        const seedOps = createSeedOps(db, fs, config, Number(payload.count) || 60);
        await commitBatchedOps(db, fs, seedOps);
      }
      return { ok: true };
    }
  };

  /* =========================================================
     LOCAL NODE.JS SERVER IMPLEMENTATION
     ========================================================= */
  const localApi = {
    isFirebase: false,

    async getConfig() {
      const r = await fetch('/api/config', { cache: 'no-store' });
      if (!r.ok) throw new Error('設定の取得に失敗しました');
      return r.json();
    },

    async submitAnswer(payload) {
      const r = await fetch('/api/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return r.json();
    },

    async submitSession(payload) {
      const r = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return r.json();
    },

    async getAdminStatus() {
      const r = await fetch('/api/admin/status', { cache: 'no-store' });
      return r.json();
    },

    async getAdminQuestions() {
      const r = await fetch('/api/admin/questions', { cache: 'no-store' });
      return r.json();
    },

    async saveAdminQuestions(data) {
      const r = await fetch('/api/admin/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!r.ok) throw new Error('保存に失敗しました');
      return r.json();
    },

    async getAdminSessions(modeId = 'all') {
      const r = await fetch(`/api/admin/sessions?modeId=${encodeURIComponent(modeId)}`, { cache: 'no-store' });
      return r.json();
    },

    async deleteAdminSession(modeId, sessionId) {
      const r = await fetch(`/api/admin/sessions/${encodeURIComponent(modeId)}/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE'
      });
      return { ok: r.ok };
    },

    async resetStats(payload) {
      const r = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { ok: r.ok };
    }
  };

  window.quizApi = isFirebaseConfigured ? firebaseApi : localApi;
})();
