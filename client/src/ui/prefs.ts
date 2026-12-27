/** graphics: 'auto' = low on phones and tablets, medium elsewhere (concept 7.4) */
export type GraphicsLevel = 'auto' | 'high' | 'medium' | 'low';

export interface Prefs {
  graphics: GraphicsLevel;
  /** gamepad stick dead zone (0..0.5) */
  deadZone: number;
}

const KEY = 'spidi-flight-prefs';

export const DEFAULT_PREFS: Readonly<Prefs> = Object.freeze({ graphics: 'auto', deadZone: 0.15 });

/** Reads stored prefs; unknown or broken values fall back to the defaults. */
export function parsePrefs(raw: string | null): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS };
  if (!raw) return p;
  try {
    const o = JSON.parse(raw) as Partial<Prefs>;
    if (o.graphics && ['auto', 'high', 'medium', 'low'].includes(o.graphics)) p.graphics = o.graphics;
    if (typeof o.deadZone === 'number' && o.deadZone >= 0 && o.deadZone <= 0.5) p.deadZone = o.deadZone;
  } catch {
    /* broken: defaults */
  }
  return p;
}

export function loadPrefs(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return parsePrefs(null);
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
