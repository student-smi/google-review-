// Small color helpers for the customer review page.
// We avoid CSS color-mix() so older Android WebViews still render the tints.

export type Mood = 'bad' | 'good' | 'excellent';
export type FlowLang = 'en' | 'hi' | 'gu';

const DEFAULT_ACCENT = '#D97706';

function parseHex(color: string): [number, number, number] | null {
  const hex = (color || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [0, 1, 2].map((i) => parseInt(hex[i] + hex[i], 16)) as [number, number, number];
  }
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  }
  return null;
}

/** rgba() string for a hex color at the given alpha (0..1). Falls back to the default accent. */
export function withAlpha(color: string | null | undefined, alpha: number): string {
  const rgb = parseHex(color || '') || parseHex(DEFAULT_ACCENT)!;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function safeColor(color: string | null | undefined, fallback = DEFAULT_ACCENT): string {
  return parseHex(color || '') ? (color as string) : fallback;
}
