const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { generateSeedStatsForModes } = require('./data/seed');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const DATA_DIR = path.join(__dirname, 'data');
const QUESTIONS_PATH = path.join(DATA_DIR, 'questions.json');
const STATS_PATH = path.join(DATA_DIR, 'stats.json');
const PUBLIC_URL_PATH = path.join(DATA_DIR, 'public_url.txt');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SOUND_DIR = path.join(__dirname, 'サウンド');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function loadQuestionsConfig() {
  const raw = fs.readFileSync(QUESTIONS_PATH, 'utf-8');
  return JSON.parse(raw);
}

function saveQuestionsConfig(config) {
  const tmpPath = `${QUESTIONS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf-8');
  fs.renameSync(tmpPath, QUESTIONS_PATH);
}

function saveStats(stats) {
  const tmpPath = `${STATS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(stats, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STATS_PATH);
}

function getAllModeQuestions(mode) {
  const list = [...(mode.questions || [])];
  if (mode.secretQuestion) list.push(mode.secretQuestion);
  return list;
}

function ensureModeBuckets(stats, config) {
  if (!stats.modes || typeof stats.modes !== 'object') {
    stats.modes = {};
  }
  for (const mode of config.modes) {
    if (!stats.modes[mode.id]) {
      stats.modes[mode.id] = { answers: {}, sessions: [] };
    }
    const bucket = stats.modes[mode.id];
    if (!bucket.answers) bucket.answers = {};
    if (!Array.isArray(bucket.sessions)) bucket.sessions = [];
    for (const q of getAllModeQuestions(mode)) {
      if (!Array.isArray(bucket.answers[q.id])) {
        bucket.answers[q.id] = [];
      }
    }
  }
  return stats;
}

function loadOrInitStats() {
  const config = loadQuestionsConfig();
  if (fs.existsSync(STATS_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATS_PATH, 'utf-8'));
      if (parsed && parsed.version === 2 && parsed.modes) {
        return ensureModeBuckets(parsed, config);
      }
    } catch (err) {
      console.warn('stats.json の読み込みに失敗したため再生成します:', err.message);
    }
  }
  const seeded = generateSeedStatsForModes(config.modes, 60);
  saveStats(seeded);
  return seeded;
}

let statsStore = loadOrInitStats();

function getLanUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getModeBucket(modeId) {
  if (!statsStore.modes[modeId]) {
    statsStore.modes[modeId] = { answers: {}, sessions: [] };
  }
  return statsStore.modes[modeId];
}

function computeQuestionStats(modeId, question, playerStatus, playerBuzzCharIndex) {
  const bucket = getModeBucket(modeId);
  const records = bucket.answers[question.id] || [];
  const totalAttempts = records.length;
  const correctCount = records.filter(r => r.status === 'correct').length;
  const wrongCount = records.filter(r => r.status === 'wrong').length;
  const throughCount = records.filter(r => r.status === 'through').length;
  // Through is included in totalAttempts (treated as non-correct)
  const accuracyRate = totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 1000) / 10 : 0;

  const chars = Array.from(question.text);
  const distribution = chars.map((ch, idx) => ({
    charIndex: idx + 1,
    char: ch,
    total: 0,
    correct: 0,
    wrong: 0
  }));

  for (const r of records) {
    if (r.status === 'correct' || r.status === 'wrong') {
      const clampedIdx = Math.max(1, Math.min(chars.length, Math.round(r.buzzCharIndex)));
      const cell = distribution[clampedIdx - 1];
      if (cell) {
        cell.total += 1;
        if (r.status === 'correct') {
          cell.correct += 1;
        } else {
          cell.wrong += 1;
        }
      }
    }
  }

  return {
    modeId,
    questionId: question.id,
    totalAttempts,
    correctCount,
    wrongCount,
    throughCount,
    accuracyRate,
    correctRank: playerStatus === 'correct' ? correctCount : null,
    playerStatus,
    playerBuzzCharIndex: playerStatus === 'through' ? null : playerBuzzCharIndex,
    distribution
  };
}

function computeBuzzDeviation(modeId, details) {
  const correctDetails = details.filter(d => d.status === 'correct');
  if (correctDetails.length === 0) return null;

  const bucket = getModeBucket(modeId);
  const deviations = [];

  for (const d of correctDetails) {
    const records = bucket.answers[d.questionId] || [];
    let samples = records.filter(r => r.status === 'correct').map(r => r.buzzCharIndex);
    if (samples.length < 2) {
      samples = records
        .filter(r => r.status === 'correct' || r.status === 'wrong')
        .map(r => r.buzzCharIndex);
    }

    if (samples.length < 2) {
      deviations.push(50.0);
      continue;
    }

    const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
    const variance = samples.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / samples.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev < 1e-6) {
      deviations.push(50.0);
    } else {
      const rawDev = 50 + (10 * (mean - d.buzzCharIndex)) / stdDev;
      deviations.push(Math.max(20, Math.min(85, rawDev)));
    }
  }

  const avgDev = deviations.reduce((sum, v) => sum + v, 0) / deviations.length;
  return Math.round(avgDev * 10) / 10;
}

/**
 * Serves static files with HTTP Range support (important for iPad Safari MP3 streaming).
 */
function serveFileFromRoot(baseDir, relPath, req, res, cacheControl = 'no-cache') {
  let decoded;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(baseDir, safePath);

  if (!fullPath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const rangeHeader = req.headers.range;

    if (rangeHeader) {
      const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
        if (start >= stat.size || end >= stat.size || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
          res.end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
          'Cache-Control': cacheControl
        });
        fs.createReadStream(fullPath, { start, end }).pipe(res);
        return;
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/config') {
      const config = loadQuestionsConfig();
      ensureModeBuckets(statsStore, config);
      const modes = config.modes.map(m => ({
        id: m.id,
        name: m.name,
        english: m.english,
        description: m.description,
        totalPlayers: (statsStore.modes[m.id]?.sessions || []).length,
        questions: m.questions.slice(0, 3),
        secretQuestion: m.secretQuestion || null
      }));
      const totalPlayersAll = modes.reduce((sum, m) => sum + m.totalPlayers, 0);
      return sendJson(res, 200, {
        eventTitle: config.eventTitle || '早押しクイズ体験ブース',
        eventSubtitle: config.eventSubtitle || 'SOLO BUZZER QUIZ EXHIBITION',
        totalPlayers: totalPlayersAll,
        modes
      });
    }

    if (req.method === 'POST' && pathname === '/api/answer') {
      const body = await readJsonBody(req);
      const config = loadQuestionsConfig();
      const mode = config.modes.find(m => m.id === body.modeId);
      if (!mode) {
        return sendJson(res, 404, { error: 'Mode not found' });
      }
      const question = getAllModeQuestions(mode).find(q => q.id === body.questionId);
      if (!question) {
        return sendJson(res, 404, { error: 'Question not found' });
      }

      const status = ['correct', 'wrong', 'through'].includes(body.status) ? body.status : 'through';
      const maxLen = Array.from(question.text).length;
      const buzzCharIndex =
        status === 'through'
          ? maxLen
          : Math.max(1, Math.min(maxLen, Number(body.buzzCharIndex) || maxLen));

      const bucket = getModeBucket(mode.id);
      if (!Array.isArray(bucket.answers[question.id])) {
        bucket.answers[question.id] = [];
      }

      bucket.answers[question.id].push({
        status,
        buzzCharIndex,
        timestamp: Date.now()
      });

      saveStats(statsStore);

      const questionStats = computeQuestionStats(mode.id, question, status, buzzCharIndex);
      return sendJson(res, 200, questionStats);
    }

    if (req.method === 'POST' && pathname === '/api/session') {
      const body = await readJsonBody(req);
      const config = loadQuestionsConfig();
      const mode = config.modes.find(m => m.id === body.modeId);
      if (!mode) {
        return sendJson(res, 404, { error: 'Mode not found' });
      }

      const questionsById = new Map(getAllModeQuestions(mode).map(q => [q.id, q]));
      const rawDetails = Array.isArray(body.details) ? body.details : [];

      let correctCount = 0;
      let totalScore = 0;
      const details = rawDetails.map(item => {
        const q = questionsById.get(item.questionId);
        const maxLen = q ? Array.from(q.text).length : 40;
        const status = ['correct', 'wrong', 'through'].includes(item.status) ? item.status : 'through';
        const buzzCharIndex =
          status === 'through'
            ? maxLen
            : Math.max(1, Math.min(maxLen, Number(item.buzzCharIndex) || maxLen));

        if (status === 'correct') {
          correctCount += 1;
          totalScore += -100 + buzzCharIndex;
        } else {
          totalScore += 100 + buzzCharIndex;
        }

        return {
          questionId: item.questionId,
          status,
          buzzCharIndex
        };
      });

      const bucket = getModeBucket(mode.id);
      bucket.sessions.push({
        id: crypto.randomUUID(),
        correctCount,
        totalScore,
        details,
        timestamp: Date.now()
      });
      saveStats(statsStore);

      const totalPlayers = bucket.sessions.length;
      const averageCorrect =
        totalPlayers > 0
          ? Math.round(
              (bucket.sessions.reduce((sum, s) => sum + s.correctCount, 0) / totalPlayers) * 100
            ) / 100
          : 0;

      const betterCount = bucket.sessions.filter(s => s.totalScore < totalScore).length;
      const overallRank = betterCount + 1;
      const buzzDeviation = computeBuzzDeviation(mode.id, details);

      return sendJson(res, 200, {
        modeId: mode.id,
        modeName: mode.name,
        correctCount,
        totalQuestions: details.length || 3,
        totalScore,
        averageCorrect,
        buzzDeviation,
        overallRank,
        totalPlayers
      });
    }

    if (req.method === 'GET' && pathname === '/api/admin/questions') {
      const config = loadQuestionsConfig();
      return sendJson(res, 200, config);
    }

    if (req.method === 'POST' && pathname === '/api/admin/questions') {
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.modes) || body.modes.length === 0) {
        return sendJson(res, 400, { error: '不正な問題データ形式です' });
      }
      const sanitized = {
        eventTitle: String(body.eventTitle || '早押しクイズ体験ブース').trim(),
        eventSubtitle: String(body.eventSubtitle || 'SOLO BUZZER QUIZ EXHIBITION').trim(),
        modes: body.modes.map(m => ({
          id: String(m.id),
          name: String(m.name || m.id),
          english: String(m.english || String(m.id).toUpperCase()),
          description: String(m.description || ''),
          questions: (Array.isArray(m.questions) ? m.questions : []).slice(0, 3).map((q, idx) => ({
            id: String(q.id || `${m.id}_q${idx + 1}`),
            text: String(q.text || '').trim(),
            answerDisplay: String(q.answerDisplay || '').trim(),
            answerInput: String(q.answerInput || '').trim(),
            choicesPool: String(q.choicesPool || '').trim(),
            explanation: String(q.explanation || '').trim()
          })),
          secretQuestion: m.secretQuestion
            ? {
                id: String(m.secretQuestion.id || `${m.id}_q4_secret`),
                text: String(m.secretQuestion.text || '').trim(),
                answerDisplay: String(m.secretQuestion.answerDisplay || '').trim(),
                answerInput: String(m.secretQuestion.answerInput || '').trim(),
                choicesPool: String(m.secretQuestion.choicesPool || '').trim(),
                explanation: String(m.secretQuestion.explanation || '').trim()
              }
            : null
        }))
      };
      saveQuestionsConfig(sanitized);
      ensureModeBuckets(statsStore, sanitized);
      saveStats(statsStore);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname === '/api/admin/status') {
      const config = loadQuestionsConfig();
      const modeSummary = config.modes.map(m => ({
        id: m.id,
        name: m.name,
        players: (statsStore.modes[m.id]?.sessions || []).length
      }));
      const totalPlayers = modeSummary.reduce((sum, m) => sum + m.players, 0);
      let publicUrl = null;
      try {
        if (fs.existsSync(PUBLIC_URL_PATH)) {
          const val = fs.readFileSync(PUBLIC_URL_PATH, 'utf-8').trim();
          if (val) publicUrl = val;
        }
      } catch (_) {}
      return sendJson(res, 200, {
        totalPlayers,
        seeded: Boolean(statsStore.seeded),
        publicUrl,
        lanUrls: getLanUrls(PORT),
        modes: modeSummary
      });
    }

    if (req.method === 'GET' && pathname === '/api/admin/sessions') {
      const config = loadQuestionsConfig();
      const modeFilter = url.searchParams.get('modeId') || 'all';
      const modeNames = new Map(config.modes.map(m => [m.id, m.name]));
      const rows = [];

      for (const m of config.modes) {
        if (modeFilter !== 'all' && m.id !== modeFilter) continue;
        const bucket = getModeBucket(m.id);
        for (const s of bucket.sessions || []) {
          rows.push({
            id: s.id,
            modeId: m.id,
            modeName: modeNames.get(m.id) || m.id,
            correctCount: s.correctCount,
            totalQuestions: (s.details || []).length || 3,
            totalScore: s.totalScore,
            details: s.details || [],
            timestamp: s.timestamp || 0
          });
        }
      }

      rows.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      return sendJson(res, 200, { sessions: rows });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/admin/sessions/')) {
      const parts = pathname.slice('/api/admin/sessions/'.length).split('/');
      const modeId = decodeURIComponent(parts[0] || '');
      const sessionId = decodeURIComponent(parts[1] || '');
      const bucket = statsStore.modes[modeId];
      if (!bucket) {
        return sendJson(res, 404, { error: 'Mode not found' });
      }
      const idx = (bucket.sessions || []).findIndex(s => s.id === sessionId);
      if (idx === -1) {
        return sendJson(res, 404, { error: 'Session not found' });
      }
      const [removed] = bucket.sessions.splice(idx, 1);

      // Remove matching per-question answer records so accuracy & bar charts stay consistent
      for (const d of removed.details || []) {
        const list = bucket.answers[d.questionId];
        if (!Array.isArray(list) || list.length === 0) continue;
        let bestIdx = -1;
        let bestDiff = Infinity;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (item.status === d.status && item.buzzCharIndex === d.buzzCharIndex) {
            const diff = Math.abs((item.timestamp || 0) - (removed.timestamp || 0));
            if (diff < bestDiff) {
              bestDiff = diff;
              bestIdx = i;
            }
          }
        }
        if (bestIdx !== -1) {
          list.splice(bestIdx, 1);
        }
      }

      saveStats(statsStore);
      return sendJson(res, 200, { ok: true, deletedId: sessionId });
    }

    if (req.method === 'POST' && pathname === '/api/admin/reset') {
      const body = await readJsonBody(req);
      const config = loadQuestionsConfig();
      if (body.mode === 'empty_mode' && body.modeId) {
        const target = config.modes.find(m => m.id === body.modeId);
        if (!target) {
          return sendJson(res, 404, { error: 'Mode not found' });
        }
        const answers = {};
        for (const q of getAllModeQuestions(target)) answers[q.id] = [];
        statsStore.modes[target.id] = { answers, sessions: [] };
      } else if (body.mode === 'empty') {
        const modes = {};
        for (const m of config.modes) {
          const answers = {};
          for (const q of getAllModeQuestions(m)) answers[q.id] = [];
          modes[m.id] = { answers, sessions: [] };
        }
        statsStore = {
          version: 2,
          seeded: false,
          modes
        };
      } else {
        const count = Math.max(5, Math.min(500, Number(body.count) || 60));
        statsStore = generateSeedStatsForModes(config.modes, count);
      }
      saveStats(statsStore);
      const totalPlayers = Object.values(statsStore.modes).reduce(
        (sum, b) => sum + (b.sessions?.length || 0),
        0
      );
      return sendJson(res, 200, {
        ok: true,
        totalPlayers,
        seeded: statsStore.seeded
      });
    }

    // Serve audio files directly from サウンド/ folder (cached on iPad for zero-lag playback)
    if (req.method === 'GET' && pathname.startsWith('/sound/')) {
      const rel = pathname.slice('/sound/'.length);
      return serveFileFromRoot(SOUND_DIR, rel, req, res, 'public, max-age=86400');
    }

    // Serve static frontend files from public/
    if (req.method === 'GET') {
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const cache = pathname.startsWith('/images/') ? 'public, max-age=86400' : 'no-cache';
      return serveFileFromRoot(PUBLIC_DIR, rel, req, res, cache);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  } catch (err) {
    console.error('Request error:', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, HOST, () => {
  const lanUrls = getLanUrls(PORT);
  const totalPlayers = Object.values(statsStore.modes || {}).reduce(
    (sum, b) => sum + (b.sessions?.length || 0),
    0
  );
  console.log('');
  console.log('====================================================');
  console.log('  早押しクイズ展示用サーバーが起動しました');
  console.log('====================================================');
  console.log(`  PC (ローカル) : http://localhost:${PORT}`);
  if (lanUrls.length > 0) {
    for (const u of lanUrls) {
      console.log(`  iPadアクセス用: ${u}`);
    }
  }
  console.log(`  全モード合計来場者データ: ${totalPlayers}人`);
  console.log('====================================================');
  console.log('');
});
