const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=$|[/?#])/i;

/**
 * Normalizes backend file/API paths and legacy local origins into safe relative /api/v1/... URLs.
 * External https://, data:, and blob: URLs are returned unchanged.
 */
export function resolveApiUrl(path) {
  if (typeof path !== 'string') return '';
  const trimmed = path.trim();
  if (!trimmed) return '';

  if (/^(data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  const withoutLocalOrigin = trimmed.replace(LOCAL_ORIGIN_RE, '');
  if (!withoutLocalOrigin) {
    return '';
  }

  if (/^https?:\/\//i.test(withoutLocalOrigin)) {
    return withoutLocalOrigin;
  }

  const normalizedSlashes = withoutLocalOrigin.replace(/\\/g, '/');

  if (normalizedSlashes.startsWith('/api/')) {
    return normalizedSlashes;
  }

  if (normalizedSlashes.startsWith('api/')) {
    return `/${normalizedSlashes}`;
  }

  const normalizedLeading = normalizedSlashes.replace(/^\.\//, '').replace(/^\/+/, '');
  if (!normalizedLeading) {
    return '';
  }

  if (normalizedLeading.startsWith('uploads/')) {
    return `/api/v1/${normalizedLeading}`;
  }

  if (normalizedSlashes.startsWith('/')) {
    return `/api/v1${normalizedSlashes}`;
  }

  return `/api/v1/uploads/${normalizedLeading}`;
}

export default resolveApiUrl;