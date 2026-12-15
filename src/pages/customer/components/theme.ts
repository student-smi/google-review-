// Color helpers + theme for the customer review page.
// We avoid CSS color-mix() so older Android WebViews still render the tints.

import { useEffect, useMemo, useState } from 'react';

export type Mood = 'bad' | 'good' | 'excellent';
export type FlowLang = 'en' | 'hi' | 'gu';

const DEFAULT_ACCENT = '#D97706';
const DEFAULT_PRIMARY = '#2563EB';

type RGB = [number, number, number];

function parseHex(color: string): RGB | null {
  const hex = (color || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [0, 1, 2].map((i) => parseInt(hex[i] + hex[i], 16)) as RGB;
  }
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
  }
  return null;
}

function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`;
}

/** rgba() string for a hex color at the given alpha (0..1). Falls back to the default accent. */
export function withAlpha(color: string | null | undefined, alpha: number): string {
  const rgb = parseHex(color || '') || parseHex(DEFAULT_ACCENT)!;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function safeColor(color: string | null | undefined, fallback = DEFAULT_ACCENT): string {
  return parseHex(color || '') ? (color as string) : fallback;
}

/** Blend `a` toward `b` by `amount` (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number): string {
  const x = parseHex(a) || parseHex(DEFAULT_PRIMARY)!;
  const y = parseHex(b) || [255, 255, 255];
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * amount) as RGB);
}

function luminance(color: string): number {
  const rgb = parseHex(color) || [0, 0, 0];
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Darken a color until white text on it is readable (WCAG AA, 4.5:1). */
export function readableOnWhiteText(color: string): string {
  let c = safeColor(color, DEFAULT_PRIMARY);
  for (let i = 0; i < 12 && contrastRatio(c, '#FFFFFF') < 4.5; i++) c = mix(c, '#000000', 0.1);
  return c;
}

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

export interface CustomerTheme {
  /** Buttons, selected states, badges. White text on it is always readable. */
  primary: string;
  /** Dark end of the hero gradient. */
  deep: string;
  /** Page background: a whisper of the brand color. */
  surface: string;
  /** Hero background when there is no cover photo. */
  heroBackground: string;
  /** Overlay on top of a cover photo, tinted with the brand instead of plain black. */
  coverOverlay: string;
}

export function buildTheme(base: string): CustomerTheme {
  const primary = readableOnWhiteText(base);
  const deep = mix(primary, '#0B1020', 0.55);
  return {
    primary,
    deep,
    surface: mix(primary, '#FFFFFF', 0.955),
    heroBackground: [
      `radial-gradient(90% 70% at 85% 0%, ${withAlpha(mix(primary, '#FFFFFF', 0.35), 0.55)} 0%, transparent 60%)`,
      `radial-gradient(70% 60% at 0% 100%, ${withAlpha(primary, 0.6)} 0%, transparent 70%)`,
      `linear-gradient(160deg, ${deep} 0%, ${primary} 100%)`
    ].join(', '),
    coverOverlay: `linear-gradient(180deg, ${withAlpha(deep, 0.62)} 0%, ${withAlpha(deep, 0.88)} 100%)`
  };
}

/** Form defaults: a business still on one of these never really picked a brand color. */
const UNCHOSEN_BRAND_COLORS = new Set(['#2563eb', '#4338ca']);

/* ------------------------------------------------------------------ */
/* Logo color                                                          */
/* ------------------------------------------------------------------ */

const logoColorCache = new Map<string, string | null>();

function cacheKey(url: string) {
  return url.length > 200 ? `${url.length}:${url.slice(-120)}` : url;
}

/**
 * Most prominent saturated color in a logo (ignores white/black/grey backgrounds).
 * Resolves null for greyscale logos or images the browser won't let us read (CORS).
 */
export function extractLogoColor(url: string): Promise<string | null> {
  const key = cacheKey(url);
  if (logoColorCache.has(key)) return Promise.resolve(logoColorCache.get(key)!);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
    const done = (c: string | null) => {
      logoColorCache.set(key, c);
      resolve(c);
    };
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const buckets = new Map<string, { w: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
          if (a < 160) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (max < 40 || min > 225) continue; // near black / near white
          const sat = (max - min) / max;
          if (sat < 0.3) continue; // greys
          const k = `${r >> 5}-${g >> 5}-${b >> 5}`;
          const bucket = buckets.get(k) || { w: 0, r: 0, g: 0, b: 0 };
          const w = sat; // favour vivid pixels
          bucket.w += w;
          bucket.r += r * w;
          bucket.g += g * w;
          bucket.b += b * w;
          buckets.set(k, bucket);
        }
        let best: { w: number; r: number; g: number; b: number } | null = null;
        for (const bucket of buckets.values()) if (!best || bucket.w > best.w) best = bucket;
        // Ignore a few stray colored pixels on an otherwise greyscale logo
        if (!best || best.w < size * size * 0.015) return done(null);
        done(toHex([best.r / best.w, best.g / best.w, best.b / best.w]));
      } catch {
        done(null); // tainted canvas (cross-origin logo)
      }
    };
    img.src = url;
  });
}

/**
 * The page theme: the owner's brand color if they picked one, otherwise the
 * color of their logo, otherwise a calm blue. One color family for the whole page.
 */
export function useCustomerTheme(brandColor?: string | null, logoUrl?: string | null): CustomerTheme {
  const explicit = parseHex(brandColor || '') && !UNCHOSEN_BRAND_COLORS.has((brandColor || '').toLowerCase())
    ? (brandColor as string)
    : null;
  const [logoColor, setLogoColor] = useState<string | null>(() =>
    !explicit && logoUrl ? logoColorCache.get(cacheKey(logoUrl)) ?? null : null
  );

  useEffect(() => {
    if (explicit || !logoUrl) {
      setLogoColor(null);
      return;
    }
    let cancelled = false;
    extractLogoColor(logoUrl).then((c) => {
      if (!cancelled) setLogoColor(c);
    });
    return () => {
      cancelled = true;
    };
  }, [explicit, logoUrl]);

  const base = explicit || logoColor || DEFAULT_PRIMARY;
  return useMemo(() => buildTheme(base), [base]);
}
