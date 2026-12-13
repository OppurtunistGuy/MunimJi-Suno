declare const __ENABLE_DELEGATION__: boolean | undefined;

const UAT_SESSION_STORAGE_KEY = 'munimji_uat_delegation_active';

/**
 * Compile-time gate:
 * - In Production builds (`vite build` without `VITE_ENABLE_DELEGATION=true`),
 *   Vite statically replaces `__ENABLE_DELEGATION__` with `false` and tree-shakes
 *   all delegation modules and UI out of the production bundle.
 * - In UAT builds (`VITE_ENABLE_DELEGATION=true`) or local dev/test, returns `true`.
 */
export function isDelegationCompiled(): boolean {
  if (typeof __ENABLE_DELEGATION__ !== 'undefined') {
    return Boolean(__ENABLE_DELEGATION__);
  }
  if (typeof process !== 'undefined' && process.env) {
    if (process.env.VITE_ENABLE_DELEGATION === 'true') return true;
    if (process.env.VITE_ENABLE_DELEGATION === 'false') return false;
    return process.env.NODE_ENV !== 'production';
  }
  return false;
}

/**
 * Runtime UAT URL / environment guard layered on top of the compile-time flag.
 * Returns `false` unconditionally in Production builds even if `?uat=1` is appended.
 */
export function isDelegationEnabled(options?: {
  search?: string;
  hostname?: string;
  envFlagOverride?: string;
}): boolean {
  if (!isDelegationCompiled()) {
    return false;
  }

  if (options?.envFlagOverride === 'false') return false;
  if (options?.envFlagOverride === 'true') return true;

  if (typeof window === 'undefined') {
    // Node/SSR/test runtime: rely on compile-time / process env gate
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production') {
      return process.env.VITE_ENABLE_DELEGATION === 'true';
    }
    return true;
  }

  const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
  const search = options?.search ?? window.location.search ?? '';
  const hostname = (options?.hostname ?? window.location.hostname ?? '').toLowerCase();
  const params = new URLSearchParams(search);

  if (params.get('uat') === '0' || params.get('prodSim') === '1') {
    return false;
  }

  if (params.get('uat') === '1') {
    try {
      window.sessionStorage.setItem(UAT_SESSION_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    return true;
  }

  if (metaEnv.VITE_ENABLE_DELEGATION === 'true') {
    return true;
  }

  try {
    if (window.sessionStorage.getItem(UAT_SESSION_STORAGE_KEY) === '1') {
      return true;
    }
  } catch {
    // ignore
  }

  if (metaEnv.DEV) {
    return true;
  }

  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.includes('uat') ||
    hostname.includes('ais-dev') ||
    hostname.includes('ais-pre')
  ) {
    return true;
  }

  return false;
}
