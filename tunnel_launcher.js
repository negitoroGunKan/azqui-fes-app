const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CLOUDFLARED_LOCAL = path.join(__dirname, 'tools', 'cloudflared.exe');
const PUBLIC_URL_FILE = path.join(__dirname, 'data', 'public_url.txt');
const TARGET_URL = process.env.QUIZ_LOCAL_URL || 'http://localhost:3000';
const TARGET_PORT = new URL(TARGET_URL).port || '3000';

let activeChild = null;

function clearSavedUrl() {
  try {
    if (fs.existsSync(PUBLIC_URL_FILE)) fs.unlinkSync(PUBLIC_URL_FILE);
  } catch (_) {}
}

function announceUrl(publicUrl, provider) {
  try {
    fs.writeFileSync(PUBLIC_URL_FILE, publicUrl, 'utf-8');
  } catch (_) {}
  console.log('');
  console.log('====================================================');
  console.log(`  公開URLの準備が完了しました！（${provider}）`);
  console.log('  別々のWi-Fiや4G/5GのiPadから以下を開いてください：');
  console.log('');
  console.log(`  >>>  ${publicUrl}  <<<`);
  console.log('');
  console.log('  管理アプリ(PC用): http://localhost:3000/admin.html');
  console.log('====================================================');
  console.log('');
}

function startLocalhostRun() {
  console.log('バックアップ経路（localhost.run）で公開URLを発行しています...');
  const child = spawn(
    'ssh',
    [
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=NUL',
      '-o', 'ServerAliveInterval=30',
      '-o', 'ExitOnForwardFailure=yes',
      '-R', `80:localhost:${TARGET_PORT}`,
      'nokey@localhost.run'
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  activeChild = child;

  let urlFound = false;
  function handleOutput(chunk) {
    const text = chunk.toString('utf-8');
    const match = text.match(/https:\/\/[a-zA-Z0-9.-]+\.lhr\.life/);
    if (match && !urlFound) {
      urlFound = true;
      announceUrl(match[0], 'localhost.run');
    }
  }

  child.stdout.on('data', handleOutput);
  child.stderr.on('data', handleOutput);

  child.on('error', err => {
    console.error('ssh トンネルの起動に失敗しました:', err.message);
    clearSavedUrl();
    process.exit(1);
  });

  child.on('exit', code => {
    clearSavedUrl();
    console.log(`公開トンネル（localhost.run）が終了しました (code: ${code})`);
  });
}

function startCloudflare() {
  const bin = fs.existsSync(CLOUDFLARED_LOCAL) ? CLOUDFLARED_LOCAL : 'cloudflared';
  const child = spawn(bin, ['tunnel', '--url', TARGET_URL, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  activeChild = child;

  let urlFound = false;
  function handleOutput(chunk) {
    const text = chunk.toString('utf-8');
    const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
    if (match && !urlFound) {
      urlFound = true;
      announceUrl(match[0], 'Cloudflare Tunnel');
    }
  }

  child.stdout.on('data', handleOutput);
  child.stderr.on('data', handleOutput);

  child.on('error', () => {
    startLocalhostRun();
  });

  child.on('exit', code => {
    if (!urlFound) {
      console.log(`Cloudflare側が混雑していたため自動切替します (code: ${code})`);
      startLocalhostRun();
    } else {
      clearSavedUrl();
      console.log(`公開トンネルが終了しました (code: ${code})`);
    }
  });
}

clearSavedUrl();
console.log('');
console.log('====================================================');
console.log('  公開URLを発行しています...');
console.log('  ※ このウィンドウを閉じると公開URLは終了します');
console.log('====================================================');
console.log('');

startCloudflare();

function cleanup() {
  clearSavedUrl();
  try {
    if (activeChild) activeChild.kill();
  } catch (_) {}
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
