export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function extractCanonicalYoutubeChannelId(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^UC[A-Za-z0-9_-]{22}$/.test(trimmed)) {
    return trimmed;
  }
  const urlMatch = trimmed.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/i);
  if (urlMatch) {
    return urlMatch[1];
  }
  return null;
}
