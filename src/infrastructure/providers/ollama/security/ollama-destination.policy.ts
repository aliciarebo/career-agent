const ALLOWED_ORIGINS: ReadonlySet<string> = new Set([
  'http://localhost:11434',
  'http://127.0.0.1:11434',
  'http://[::1]:11434',
]);

export function isAllowedOllamaDestination(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }

  const url = new URL(value);

  return ALLOWED_ORIGINS.has(url.origin);
}
