import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BACKEND_DB_PATH,
  BACKEND_DIR,
  BACKEND_PORT,
  BACKEND_UPLOADS_DIR,
  BACKEND_URL,
  FRONTEND_DIR,
  FRONTEND_PORT,
  FRONTEND_URL,
  PYTHON_EXE,
  VITE_BIN,
  isPortOpen,
  listDirSorted,
  sha256File,
  writeRuntimeMeta,
} from './env.mjs';

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    // Process already exited
  }
}

async function waitForHttpReady(url, timeoutMs = 30_000, proc = null, { label = url, getLogs = () => '' } = {}) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeoutMs) {
    if (proc && proc.exitCode !== null) {
      const logs = getLogs();
      throw new Error(
        `${label} exited early (exitCode=${proc.exitCode}) before becoming ready at ${url}.\nLogs:\n${logs}`
      );
    }
    try {
      const res = await fetch(url);
      if (proc && proc.exitCode !== null) {
        const logs = getLogs();
        throw new Error(
          `${label} exited early (exitCode=${proc.exitCode}) while probing ${url} (possible port collision).\nLogs:\n${logs}`
        );
      }
      if (res.ok) return;
      lastError = new Error(`HTTP ${res.status} from ${url}`);
    } catch (err) {
      if (err?.message?.includes('exited early')) throw err;
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const logs = getLogs();
  throw new Error(
    `Timed out waiting for ${label} at ${url} after ${timeoutMs}ms: ${lastError?.message || 'unknown'}\nLogs:\n${logs}`
  );
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  if (!fs.existsSync(src)) return;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export default async function globalSetup() {
  const origDbSha256 = fs.existsSync(BACKEND_DB_PATH) ? sha256File(BACKEND_DB_PATH) : null;
  const origUploads = listDirSorted(BACKEND_UPLOADS_DIR);

  if (process.env.E2E_EXTERNAL_SERVER === '1') {
    writeRuntimeMeta({
      externalServer: true,
      backendUrl: BACKEND_URL,
      frontendUrl: FRONTEND_URL,
      origDbSha256,
      origUploads,
      pids: {},
    });
    await waitForHttpReady(`${BACKEND_URL}/health`, 15_000, null, { label: 'external backend' });
    await waitForHttpReady(`${FRONTEND_URL}/`, 15_000, null, { label: 'external frontend' });
    return;
  }

  if (await isPortOpen('127.0.0.1', BACKEND_PORT)) {
    throw new Error(
      `Port ${BACKEND_PORT} is already in use on 127.0.0.1. Refusing to spawn isolated E2E backend to prevent hitting a stale/live server. Stop the existing server or override E2E_BACKEND_PORT / E2E_EXTERNAL_SERVER=1.`
    );
  }
  if (await isPortOpen('127.0.0.1', FRONTEND_PORT)) {
    throw new Error(
      `Port ${FRONTEND_PORT} is already in use on 127.0.0.1. Refusing to spawn isolated E2E frontend to prevent hitting a stale/live server. Stop the existing server or override E2E_FRONTEND_PORT / E2E_EXTERNAL_SERVER=1.`
    );
  }

  if (!fs.existsSync(PYTHON_EXE)) {
    throw new Error(`Backend Python executable not found: ${PYTHON_EXE}`);
  }
  if (!fs.existsSync(VITE_BIN)) {
    throw new Error(`Frontend Vite entrypoint not found: ${VITE_BIN}`);
  }
  if (!fs.existsSync(BACKEND_DB_PATH)) {
    throw new Error(`Source SQLite DB not found: ${BACKEND_DB_PATH}`);
  }

  const runId = crypto.randomUUID();
  const tmpDir = path.join(os.tmpdir(), `verified-e2e-${runId}`);
  const tmpDbPath = path.join(tmpDir, 'student_activity.db');
  const tmpUploadsDir = path.join(tmpDir, 'uploads');
  const tmpReportsDir = path.join(tmpDir, 'reports');

  fs.mkdirSync(tmpDir, { recursive: true });
  fs.copyFileSync(BACKEND_DB_PATH, tmpDbPath);
  for (const sidecar of ['-wal', '-shm']) {
    const sidecarSrc = `${BACKEND_DB_PATH}${sidecar}`;
    if (fs.existsSync(sidecarSrc)) {
      fs.copyFileSync(sidecarSrc, `${tmpDbPath}${sidecar}`);
    }
  }
  copyDirRecursive(BACKEND_UPLOADS_DIR, tmpUploadsDir);
  fs.mkdirSync(tmpReportsDir, { recursive: true });

  const dbUri = `sqlite:///${tmpDbPath.replace(/\\/g, '/')}`;
  const corsOrigins = [
    `http://127.0.0.1:${FRONTEND_PORT}`,
    `http://localhost:${FRONTEND_PORT}`,
    'http://127.0.0.1:5173',
    'http://localhost:5173',
  ].join(',');

  const backendLogs = [];
  const frontendLogs = [];

  const backendEnv = {
    ...process.env,
    DATABASE_URL: dbUri,
    UPLOAD_DIR: tmpUploadsDir,
    REPORT_DIR: tmpReportsDir,
    CORS_ORIGINS: corsOrigins,
    PYTHONUNBUFFERED: '1',
  };
  // Ensure Redis is not accidentally picked up if testing local no-Redis path
  delete backendEnv.REDIS_URL;
  delete backendEnv.CELERY_BROKER_URL;

  const backendProc = spawn(
    PYTHON_EXE,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(BACKEND_PORT)],
    {
      cwd: BACKEND_DIR,
      env: backendEnv,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  backendProc.stdout.on('data', (chunk) => {
    backendLogs.push(chunk.toString());
    if (backendLogs.length > 60) backendLogs.shift();
  });
  backendProc.stderr.on('data', (chunk) => {
    backendLogs.push(chunk.toString());
    if (backendLogs.length > 60) backendLogs.shift();
  });

  const frontendEnv = {
    ...process.env,
    VITE_API_URL: BACKEND_URL,
  };
  const frontendProc = spawn(
    process.execPath,
    [VITE_BIN, '--host', '127.0.0.1', '--port', String(FRONTEND_PORT), '--strictPort'],
    {
      cwd: FRONTEND_DIR,
      env: frontendEnv,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  frontendProc.stdout.on('data', (chunk) => {
    frontendLogs.push(chunk.toString());
    if (frontendLogs.length > 60) frontendLogs.shift();
  });
  frontendProc.stderr.on('data', (chunk) => {
    frontendLogs.push(chunk.toString());
    if (frontendLogs.length > 60) frontendLogs.shift();
  });

  writeRuntimeMeta({
    externalServer: false,
    backendUrl: BACKEND_URL,
    frontendUrl: FRONTEND_URL,
    tmpDir,
    dbPath: tmpDbPath,
    uploadsDir: tmpUploadsDir,
    reportsDir: tmpReportsDir,
    origDbSha256,
    origUploads,
    pids: {
      backendPid: backendProc.pid,
      frontendPid: frontendProc.pid,
    },
  });

  try {
    await waitForHttpReady(`${BACKEND_URL}/health`, 90_000, backendProc, {
      label: 'backend uvicorn',
      getLogs: () => backendLogs.join(''),
    });
    await waitForHttpReady(`${FRONTEND_URL}/`, 60_000, frontendProc, {
      label: 'frontend vite',
      getLogs: () => frontendLogs.join(''),
    });
  } catch (err) {
    killTree(frontendProc.pid);
    killTree(backendProc.pid);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}
