/**
 * Extract a safe, human-readable string message from an Axios/FastAPI error.
 * Guarantees a non-empty string so React/react-hot-toast never receives raw
 * Pydantic v2 422 `detail` arrays or objects as JSX children.
 */
export function extractApiError(err, fallback = 'Request failed') {
  const safeFallback =
    typeof fallback === 'string' && fallback.trim() ? fallback : 'Request failed';

  const detail = err?.response?.data?.detail;

  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const msg = item.msg || item.message;
          if (typeof msg === 'string' && msg.trim()) return msg.trim();
          try {
            return JSON.stringify(item);
          } catch {
            return '';
          }
        }
        return item != null ? String(item).trim() : '';
      })
      .filter(Boolean);

    if (messages.length > 0) {
      return messages.join('; ');
    }
    return safeFallback;
  }

  if (detail && typeof detail === 'object') {
    const objMsg = detail.msg || detail.message;
    if (typeof objMsg === 'string' && objMsg.trim()) {
      return objMsg;
    }
    return safeFallback;
  }

  const dataMessage = err?.response?.data?.message;
  if (typeof dataMessage === 'string' && dataMessage.trim()) {
    return dataMessage;
  }

  if (!err?.response && typeof err?.message === 'string' && err.message.trim()) {
    return err.message;
  }

  return safeFallback;
}
