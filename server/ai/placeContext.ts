/**
 * Verified business facts from the Google listing, used as light context in customer review drafts.
 *
 * Only the place TYPE (e.g. "Sweet shop", "Dental clinic") is fetched. Rating, Google's editorial
 * summary and the address are deliberately NOT used: they are not the customer's own experience.
 *
 * Free-tier discipline: results are kept in the Workers Cache API (free, no KV writes) for 7 days,
 * so at most one Places call per place per week per colo. Any failure returns null (fail-open).
 */

const PLACE_ID_RE = /^[A-Za-z0-9_-]{10,300}$/;
const CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const FETCH_TIMEOUT_MS = 1500;

export interface PlaceContext {
  placeType: string | null;
}

function cleanPlaceType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[^\p{L}\p{N} &'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 60) return null;
  // Generic Google types add nothing useful to a review
  if (/^(establishment|point of interest|store|business)$/i.test(text)) return null;
  return text;
}

export async function getPlaceContext(placeId: string | null | undefined, apiKey: string | null | undefined): Promise<PlaceContext | null> {
  if (!placeId || !apiKey || !PLACE_ID_RE.test(placeId)) return null;

  const cache: Cache | undefined = (globalThis as any).caches?.default;
  const cacheKey = new Request(`https://place-context.internal/v1/${placeId}`);

  try {
    const hit = cache ? await cache.match(cacheKey) : undefined;
    if (hit) return (await hit.json()) as PlaceContext;
  } catch {}

  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'primaryTypeDisplayName' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const context: PlaceContext = { placeType: cleanPlaceType(data?.primaryTypeDisplayName?.text) };

    if (cache) {
      const stored = new Response(JSON.stringify(context), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${CACHE_TTL_SECONDS}` }
      });
      await cache.put(cacheKey, stored).catch(() => {});
    }
    return context;
  } catch {
    return null;
  }
}
