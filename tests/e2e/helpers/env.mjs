import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const E2E_ROOT = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(E2E_ROOT, '..', '..');
export const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
export const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
export const PYTHON_EXE = path.join(BACKEND_DIR, 'venv', 'Scripts', 'python.exe');
export const VITE_BIN = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
export const BACKEND_DB_PATH = path.join(BACKEND_DIR, 'student_activity.db');
export const BACKEND_UPLOADS_DIR = path.join(BACKEND_DIR, 'uploads');
export const RUNTIME_META_PATH = path.join(E2E_ROOT, '.e2e-runtime.json');
export const SCREENSHOTS_DIR = path.join(E2E_ROOT, 'screenshots');

export const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 18000);
export const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT || 15173);
export const BACKEND_URL = process.env.E2E_BACKEND_URL || `http://127.0.0.1:${BACKEND_PORT}`;
export const FRONTEND_URL = process.env.E2E_FRONTEND_URL || `http://127.0.0.1:${FRONTEND_PORT}`;

export const DEMO_ACCOUNTS = {
  admin: {
    email: 'admin@demo.com',
    password: 'Admin@123',
    role: 'admin',
    homeRoute: '/admin',
  },
  faculty: {
    email: 'faculty1@demo.com',
    password: 'Faculty@123',
    role: 'faculty',
    homeRoute: '/faculty',
  },
  student: {
    email: 'student1@demo.com',
    password: 'Student@123',
    role: 'student',
    homeRoute: '/student',
  },
};

export const CANONICAL_DEPARTMENTS = [
  { id: 1, name: 'Computer Science', code: 'CSE' },
  { id: 2, name: 'Information Tech', code: 'IT' },
  { id: 3, name: 'Electronics', code: 'ECE' },
  { id: 4, name: 'Mechanical', code: 'ME' },
  { id: 5, name: 'CS (AI & Data Science)', code: 'CSE-AIDS' },
  { id: 6, name: 'Civil Engineering', code: 'CE' },
  { id: 7, name: 'Electrical Engineering', code: 'EE' },
  { id: 8, name: 'Chemical Engineering', code: 'CHE' },
  { id: 9, name: 'Biotechnology', code: 'BT' },
  { id: 10, name: 'Aerospace Engineering', code: 'AE' },
];

export const ALL_ACTIVITY_CATEGORIES = [
  'technical',
  'hackathon',
  'sports',
  'cultural',
  'ncc_nss',
  'social_service',
  'certification',
  'internship',
  'publication',
  'workshop',
  'other',
];

export function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

export function listDirSorted(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  function walk(current, prefix) {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else {
        const stat = fs.statSync(full);
        results.push(`${rel}:${stat.size}`);
      }
    }
  }
  walk(dirPath, '');
  return results.sort();
}

export function readRuntimeMeta() {
  if (!fs.existsSync(RUNTIME_META_PATH)) return null;
  return JSON.parse(fs.readFileSync(RUNTIME_META_PATH, 'utf8'));
}

export function writeRuntimeMeta(meta) {
  fs.writeFileSync(RUNTIME_META_PATH, JSON.stringify(meta, null, 2), 'utf8');
}

export function removeRuntimeMeta() {
  if (fs.existsSync(RUNTIME_META_PATH)) {
    fs.unlinkSync(RUNTIME_META_PATH);
  }
}

export function isPortOpen(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(val);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

export function uniqueSuffix() {
  return `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}
