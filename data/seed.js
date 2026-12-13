/**
 * Generates realistic initial visitor & buzz-point statistics per mode
 * tailored to the actual decisive hint points (確定ポイント) of each of the 16 questions.
 */

function createSeededRandom(seed = 20261211) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussianRandom(rand, mean, stdDev) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * stdDev;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

// Per-question realistic buzz profiles (peaks as ratio 0..1 of question length)
const QUESTION_PROFILES = {
  // 初心者
  beginner_q1: {
    peaks: [
      { ratio: 0.44, weight: 0.55, spread: 0.08, correctProb: 0.9 },
      { ratio: 0.66, weight: 0.35, spread: 0.1, correctProb: 0.88 },
      { ratio: 0.25, weight: 0.1, spread: 0.06, correctProb: 0.55 }
    ],
    throughProb: 0.04
  },
  beginner_q2: {
    peaks: [
      { ratio: 0.34, weight: 0.48, spread: 0.07, correctProb: 0.86 },
      { ratio: 0.72, weight: 0.42, spread: 0.1, correctProb: 0.92 },
      { ratio: 0.18, weight: 0.1, spread: 0.05, correctProb: 0.45 }
    ],
    throughProb: 0.03
  },
  beginner_q3: {
    peaks: [
      { ratio: 0.36, weight: 0.52, spread: 0.08, correctProb: 0.84 },
      { ratio: 0.76, weight: 0.36, spread: 0.1, correctProb: 0.82 },
      { ratio: 0.2, weight: 0.12, spread: 0.06, correctProb: 0.48 }
    ],
    throughProb: 0.07
  },
  beginner_q4_secret: {
    peaks: [
      { ratio: 0.28, weight: 0.45, spread: 0.07, correctProb: 0.88 },
      { ratio: 0.78, weight: 0.42, spread: 0.1, correctProb: 0.74 },
      { ratio: 0.52, weight: 0.13, spread: 0.08, correctProb: 0.62 }
    ],
    throughProb: 0.08
  },

  // 受験生
  student_q1: {
    peaks: [
      { ratio: 0.4, weight: 0.38, spread: 0.08, correctProb: 0.74 },
      { ratio: 0.74, weight: 0.48, spread: 0.09, correctProb: 0.78 },
      { ratio: 0.22, weight: 0.14, spread: 0.06, correctProb: 0.36 }
    ],
    throughProb: 0.11
  },
  student_q2: {
    peaks: [
      { ratio: 0.24, weight: 0.28, spread: 0.07, correctProb: 0.68 },
      { ratio: 0.65, weight: 0.54, spread: 0.1, correctProb: 0.86 },
      { ratio: 0.88, weight: 0.18, spread: 0.06, correctProb: 0.82 }
    ],
    throughProb: 0.06
  },
  student_q3: {
    peaks: [
      { ratio: 0.38, weight: 0.32, spread: 0.08, correctProb: 0.52 }, // 大化の改新と勘違い誤答も混じる
      { ratio: 0.86, weight: 0.52, spread: 0.08, correctProb: 0.78 },
      { ratio: 0.6, weight: 0.16, spread: 0.08, correctProb: 0.62 }
    ],
    throughProb: 0.1
  },
  student_q4_secret: {
    peaks: [
      { ratio: 0.68, weight: 0.56, spread: 0.1, correctProb: 0.64 },
      { ratio: 0.88, weight: 0.3, spread: 0.07, correctProb: 0.6 },
      { ratio: 0.42, weight: 0.14, spread: 0.08, correctProb: 0.38 }
    ],
    throughProb: 0.12
  },

  // ふつう
  normal_q1: {
    peaks: [
      { ratio: 0.3, weight: 0.62, spread: 0.07, correctProb: 0.88 },
      { ratio: 0.68, weight: 0.28, spread: 0.1, correctProb: 0.85 },
      { ratio: 0.16, weight: 0.1, spread: 0.05, correctProb: 0.52 }
    ],
    throughProb: 0.05
  },
  normal_q2: {
    peaks: [
      { ratio: 0.38, weight: 0.35, spread: 0.08, correctProb: 0.78 },
      { ratio: 0.74, weight: 0.52, spread: 0.1, correctProb: 0.84 },
      { ratio: 0.2, weight: 0.13, spread: 0.06, correctProb: 0.42 }
    ],
    throughProb: 0.08
  },
  normal_q3: {
    peaks: [
      { ratio: 0.52, weight: 0.48, spread: 0.1, correctProb: 0.74 },
      { ratio: 0.84, weight: 0.38, spread: 0.09, correctProb: 0.7 },
      { ratio: 0.28, weight: 0.14, spread: 0.07, correctProb: 0.45 }
    ],
    throughProb: 0.11
  },
  normal_q4_secret: {
    peaks: [
      { ratio: 0.54, weight: 0.48, spread: 0.09, correctProb: 0.62 },
      { ratio: 0.82, weight: 0.38, spread: 0.09, correctProb: 0.52 },
      { ratio: 0.3, weight: 0.14, spread: 0.07, correctProb: 0.32 }
    ],
    throughProb: 0.18
  },

  // ガチ
  hardcore_q1: {
    peaks: [
      { ratio: 0.72, weight: 0.5, spread: 0.09, correctProb: 0.48 },
      { ratio: 0.55, weight: 0.28, spread: 0.08, correctProb: 0.32 }, // 北尾まどか誤答ゾーン
      { ratio: 0.9, weight: 0.22, spread: 0.06, correctProb: 0.45 }
    ],
    throughProb: 0.22
  },
  hardcore_q2: {
    peaks: [
      { ratio: 0.28, weight: 0.36, spread: 0.07, correctProb: 0.66 },
      { ratio: 0.72, weight: 0.48, spread: 0.1, correctProb: 0.62 },
      { ratio: 0.5, weight: 0.16, spread: 0.08, correctProb: 0.48 }
    ],
    throughProb: 0.14
  },
  hardcore_q3: {
    peaks: [
      { ratio: 0.26, weight: 0.38, spread: 0.07, correctProb: 0.58 },
      { ratio: 0.74, weight: 0.48, spread: 0.1, correctProb: 0.52 },
      { ratio: 0.5, weight: 0.14, spread: 0.08, correctProb: 0.42 }
    ],
    throughProb: 0.18
  },
  hardcore_q4_secret: {
    peaks: [
      { ratio: 0.66, weight: 0.52, spread: 0.09, correctProb: 0.3 },
      { ratio: 0.88, weight: 0.34, spread: 0.07, correctProb: 0.28 },
      { ratio: 0.44, weight: 0.14, spread: 0.07, correctProb: 0.18 }
    ],
    throughProb: 0.26
  }
};

const DEFAULT_PROFILE = {
  peaks: [
    { ratio: 0.5, weight: 0.55, spread: 0.12, correctProb: 0.65 },
    { ratio: 0.76, weight: 0.35, spread: 0.1, correctProb: 0.68 },
    { ratio: 0.26, weight: 0.1, spread: 0.07, correctProb: 0.38 }
  ],
  throughProb: 0.12
};

function pickPeak(rand, peaks) {
  const totalW = peaks.reduce((s, p) => s + p.weight, 0);
  let r = rand() * totalW;
  for (const p of peaks) {
    r -= p.weight;
    if (r <= 0) return p;
  }
  return peaks[peaks.length - 1];
}

function simulateAnswer(rand, q, skillOffset) {
  const len = Math.max(1, Array.from(q.text).length);
  const prof = QUESTION_PROFILES[q.id] || DEFAULT_PROFILE;

  if (rand() < clamp(prof.throughProb * (1 - skillOffset * 0.8), 0.02, 0.45)) {
    return { status: 'through', buzzCharIndex: len };
  }

  const peak = pickPeak(rand, prof.peaks);
  const rawPos = gaussianRandom(rand, len * (peak.ratio - skillOffset * 0.18), len * peak.spread);
  const buzzCharIndex = clamp(Math.round(rawPos), 2, len);
  const correctProb = clamp(peak.correctProb + skillOffset * 0.38, 0.1, 0.96);
  const status = rand() < correctProb ? 'correct' : 'wrong';

  return { status, buzzCharIndex };
}

function generateSeedStatsForModes(modes, visitorsPerMode = 60) {
  const rand = createSeededRandom(20261211);
  const modeStats = {};

  for (const mode of modes) {
    const answers = {};
    const sessions = [];
    for (const q of mode.questions) {
      answers[q.id] = [];
    }
    if (mode.secretQuestion) {
      answers[mode.secretQuestion.id] = [];
    }

    const baseTime = Date.now() - visitorsPerMode * 180000;

    for (let i = 0; i < visitorsPerMode; i++) {
      const skillOffset = (rand() - 0.5) * 0.42;
      let sessionCorrectCount = 0;
      let sessionScore = 0;
      const sessionDetails = [];

      mode.questions.forEach((q, qIdx) => {
        const res = simulateAnswer(rand, q, skillOffset);
        const timestamp = baseTime + i * 180000 + qIdx * 22000;

        answers[q.id].push({
          status: res.status,
          buzzCharIndex: res.buzzCharIndex,
          timestamp
        });

        if (res.status === 'correct') {
          sessionCorrectCount += 1;
          sessionScore += -100 + res.buzzCharIndex;
        } else {
          sessionScore += 100 + res.buzzCharIndex;
        }

        sessionDetails.push({
          questionId: q.id,
          status: res.status,
          buzzCharIndex: res.buzzCharIndex
        });
      });

      // Realistic secret-question unlock for visitors who got >= 2 correct & played fast
      if (mode.secretQuestion && sessionCorrectCount >= 2 && rand() < 0.72) {
        const sq = mode.secretQuestion;
        const sRes = simulateAnswer(rand, sq, skillOffset);
        answers[sq.id].push({
          status: sRes.status,
          buzzCharIndex: sRes.buzzCharIndex,
          timestamp: baseTime + i * 180000 + 70000
        });
      }

      sessions.push({
        id: `seed-${mode.id}-${i + 1}`,
        correctCount: sessionCorrectCount,
        totalScore: sessionScore,
        details: sessionDetails,
        timestamp: baseTime + i * 180000 + 80000
      });
    }

    // Ensure every secret question has at least ~20 rich data points even on hardcore
    if (mode.secretQuestion) {
      const sq = mode.secretQuestion;
      while (answers[sq.id].length < 22) {
        const sRes = simulateAnswer(rand, sq, (rand() - 0.5) * 0.35);
        answers[sq.id].push({
          status: sRes.status,
          buzzCharIndex: sRes.buzzCharIndex,
          timestamp: baseTime + Math.floor(rand() * visitorsPerMode * 180000)
        });
      }
    }

    modeStats[mode.id] = { answers, sessions };
  }

  return {
    version: 2,
    seeded: true,
    modes: modeStats
  };
}

module.exports = { generateSeedStatsForModes };
