const PLACEHOLDER_PREFIXES = ['MY_', 'YOUR_', 'REPLACE_', 'EXAMPLE_', 'CHANGEME', '<'];

export function isConfiguredEnvValue(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  return !PLACEHOLDER_PREFIXES.some((prefix) => upper.startsWith(prefix));
}

export function pickConfiguredValue(...candidates: Array<string | undefined | null>): string {
  for (const val of candidates) {
    if (isConfiguredEnvValue(val)) {
      return val!.trim();
    }
  }
  return '';
}
