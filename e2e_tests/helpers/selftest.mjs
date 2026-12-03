import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import globalSetup from './globalSetup.mjs';
import globalTeardown from './globalTeardown.mjs';
import {
  BACKEND_DB_PATH,
  BACKEND_PORT,
  BACKEND_UPLOADS_DIR,
  BACKEND_URL,
  E2E_ROOT,
  FRONTEND_PORT,
  FRONTEND_URL,
  isPortOpen,
  listDirSorted,
  readRuntimeMeta,
  sha256File,
} from './env.mjs';

function resolveChromiumLaunchOptions() {
  if (process.env.E2E_BROWSER_CHANNEL) {
    return { headless: true, channel: process.env.E2E_BROWSER_CHANNEL };
  }
  const localAppData = process.env.LOCALAPPDATA || '';
  const cachedChrome = path.join(localAppData, 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');
  const cachedHeadless = path.join(localAppData, 'ms-playwright', 'chromium_headless_shell-1255', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  if (fs.existsSync(cachedChrome) || fs.existsSync(cachedHeadless)) {
    return { headless: true };
  }
  return { headless: true, channel: 'msedge' };
}

async function runSelftest() {
  console.log('1/5 Running offline syntax & discovery check...');
  execFileSync(process.execPath, ['helpers/check.mjs'], { cwd: E2E_ROOT, stdio: 'inherit' });

  const dbShaBefore = sha256File(BACKEND_DB_PATH);
  const uploadsBefore = listDirSorted(BACKEND_UPLOADS_DIR);

  console.log('2/5 Launching Playwright browser...');
  const browser = await chromium.launch(resolveChromiumLaunchOptions());
  const version = browser.version();
  await browser.close();
  console.log(`   Browser launched & closed cleanly (version=${version}).`);

  console.log('3/5 Running globalSetup (isolated temp DB + uvicorn :18000 + vite :15173)...');
  let setupSucceeded = false;
  try {
    await globalSetup();
    setupSucceeded = true;

    const meta = readRuntimeMeta();
    if (!meta || !meta.dbPath || !fs.existsSync(meta.dbPath)) {
      throw new Error('Runtime metadata or temp DB missing after globalSetup');
    }

    console.log('4/5 Verifying isolated backend /health and frontend /...');
    const healthRes = await fetch(`${BACKEND_URL}/health`);
    if (!healthRes.ok) throw new Error(`Backend /health returned ${healthRes.status}`);
    const healthJson = await healthRes.json();
    if (healthJson.status !== 'ok') throw new Error(`Unexpected /health payload: ${JSON.stringify(healthJson)}`);

    const frontRes = await fetch(`${FRONTEND_URL}/`);
    if (!frontRes.ok) throw new Error(`Frontend / returned ${frontRes.status}`);
    const frontHtml = await frontRes.text();
    if (!frontHtml.toLowerCase().includes('<html')) {
      throw new Error('Frontend / did not return HTML');
    }
    console.log(`   Backend /health=${JSON.stringify(healthJson)} & Frontend / HTTP ${frontRes.status} OK.`);
  } finally {
    if (setupSucceeded || readRuntimeMeta()) {
      console.log('5/5 Running globalTeardown & verifying zero DB/upload pollution...');
      await globalTeardown();
    }
  }

  const backendStillOpen = await isPortOpen('127.0.0.1', BACKEND_PORT, 300);
  const frontendStillOpen = await isPortOpen('127.0.0.1', FRONTEND_PORT, 300);
  if (backendStillOpen || frontendStillOpen) {
    throw new Error(`Ports not closed after teardown: backend=${backendStillOpen}, frontend=${frontendStillOpen}`);
  }

  const dbShaAfter = sha256File(BACKEND_DB_PATH);
  const uploadsAfter = listDirSorted(BACKEND_UPLOADS_DIR);
  if (dbShaAfter !== dbShaBefore) {
    throw new Error(`DB SHA-256 changed! before=${dbShaBefore} after=${dbShaAfter}`);
  }
  if (JSON.stringify(uploadsAfter) !== JSON.stringify(uploadsBefore)) {
    throw new Error(`Uploads directory changed! before=${JSON.stringify(uploadsBefore)} after=${JSON.stringify(uploadsAfter)}`);
  }

  console.log(`SELFTEST PASSED: ports closed, DB SHA-256 unchanged (${dbShaAfter}), uploads unchanged (${uploadsAfter.length} files).`);
}

runSelftest().catch((err) => {
  console.error('SELFTEST FAILED:', err);
  process.exit(1);
});
