import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import {
  BACKEND_DB_PATH,
  BACKEND_PORT,
  BACKEND_UPLOADS_DIR,
  FRONTEND_PORT,
  isPortOpen,
  listDirSorted,
  readRuntimeMeta,
  removeRuntimeMeta,
  sha256File,
} from './env.mjs';

function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    // Already terminated
  }
}

async function waitForPortClosed(host, port, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const open = await isPortOpen(host, port, 300);
    if (!open) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function removeDirWithRetry(dirPath, retries = 5) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  for (let i = 0; i < retries; i++) {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  fs.rmSync(dirPath, { recursive: true, force: true });
}

export default async function globalTeardown() {
  const meta = readRuntimeMeta();
  if (!meta) return;

  try {
    if (!meta.externalServer && meta.pids) {
      killProcessTree(meta.pids.frontendPid);
      killProcessTree(meta.pids.backendPid);

      await waitForPortClosed('127.0.0.1', FRONTEND_PORT);
      await waitForPortClosed('127.0.0.1', BACKEND_PORT);
      // Small grace delay so Windows releases SQLite file handles
      await new Promise((r) => setTimeout(r, 300));
    }

    if (meta.tmpDir) {
      await removeDirWithRetry(meta.tmpDir);
    }

    // Cryptographic zero-pollution verification
    if (meta.origDbSha256) {
      const currentSha = fs.existsSync(BACKEND_DB_PATH) ? sha256File(BACKEND_DB_PATH) : null;
      if (currentSha !== meta.origDbSha256) {
        throw new Error(
          `ZERO-POLLUTION VIOLATION: backend/student_activity.db SHA-256 changed! expected=${meta.origDbSha256} actual=${currentSha}`
        );
      }
    }

    const currentUploads = listDirSorted(BACKEND_UPLOADS_DIR);
    const origUploads = meta.origUploads || [];
    if (JSON.stringify(currentUploads) !== JSON.stringify(origUploads)) {
      throw new Error(
        `ZERO-POLLUTION VIOLATION: backend/uploads/ changed! expected=${JSON.stringify(origUploads)} actual=${JSON.stringify(currentUploads)}`
      );
    }
  } finally {
    removeRuntimeMeta();
  }
}
