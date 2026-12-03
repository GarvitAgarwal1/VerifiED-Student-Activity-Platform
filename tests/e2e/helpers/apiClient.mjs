import { BACKEND_URL, readRuntimeMeta } from './env.mjs';

export function getBackendBaseUrl() {
  const meta = readRuntimeMeta();
  return meta?.backendUrl || BACKEND_URL;
}

export function getApiBaseUrl() {
  return `${getBackendBaseUrl()}/api/v1`;
}

export async function apiRequest(
  apiPath,
  { method = 'GET', token, json, formData, body, headers = {}, binary = false } = {}
) {
  const url = apiPath.startsWith('http')
    ? apiPath
    : `${getApiBaseUrl()}${apiPath.startsWith('/') ? '' : '/'}${apiPath}`;

  const reqHeaders = { ...headers };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  let reqBody = body;
  if (json !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(json);
  } else if (formData !== undefined) {
    reqBody = formData;
  }

  const start = performance.now();
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: reqBody,
  });
  const elapsedMs = performance.now() - start;

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  let text = '';
  let buffer = null;

  if (binary) {
    const ab = await res.arrayBuffer();
    buffer = Buffer.from(ab);
  } else {
    text = await res.text();
    if (contentType.includes('application/json') && text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
  }

  return {
    status: res.status,
    ok: res.ok,
    data,
    text,
    buffer,
    headers: res.headers,
    elapsedMs,
  };
}

export async function loginApi(email, password) {
  const params = new URLSearchParams();
  params.set('username', email);
  params.set('password', password);

  const res = await apiRequest('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  return {
    ...res,
    access_token: res.data?.access_token || null,
    refresh_token: res.data?.refresh_token || null,
  };
}

export async function submitActivityMultipart(token, fields, fileSpec) {
  const formData = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) {
      formData.append(k, String(v));
    }
  }
  if (fileSpec) {
    const blob = new Blob([fileSpec.buffer], { type: fileSpec.mimeType });
    formData.append('file', blob, fileSpec.filename);
  }
  return apiRequest('/activities', {
    method: 'POST',
    token,
    formData,
  });
}

export async function pollUntil(fn, predicate, { timeoutMs = 15_000, intervalMs = 250, label = 'condition' } = {}) {
  const start = Date.now();
  let lastValue;
  let lastError;
  while (Date.now() - start < timeoutMs) {
    try {
      lastValue = await fn();
      if (predicate(lastValue)) {
        return lastValue;
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(
    `pollUntil(${label}) timed out after ${timeoutMs}ms. Last value=${JSON.stringify(lastValue)} Last error=${lastError?.message || 'none'}`
  );
}

export async function generateAndPollPortfolio(token, { timeoutMs = 12_000, intervalMs = 250 } = {}) {
  const gen = await apiRequest('/portfolio/generate', {
    method: 'POST',
    token,
  });
  if (![200, 201, 202].includes(gen.status)) {
    throw new Error(`POST /portfolio/generate failed (${gen.status}): ${gen.text}`);
  }
  const mine = await pollUntil(
    () => apiRequest('/portfolio/mine', { token }),
    (r) => r.ok && Boolean(r.data?.file_path) && Boolean(r.data?.verification_token),
    { timeoutMs, intervalMs, label: 'portfolio mine' }
  );
  return { gen, mine };
}
