import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPlaceContext } from '../../server/ai/placeContext';

const PLACE_ID = 'ChIJN1t_tDeuEmsRUsoyG83frY4';

afterEach(() => vi.unstubAllGlobals());

describe('getPlaceContext', () => {
  it('returns null without a key or with a malformed place id, and never calls Google', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await getPlaceContext(PLACE_ID, '')).toBeNull();
    expect(await getPlaceContext('../../evil', 'key')).toBeNull();
    expect(await getPlaceContext(null, 'key')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks Google only for the place type', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ primaryTypeDisplayName: { text: 'Sweet shop' } })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await getPlaceContext(PLACE_ID, 'key')).toEqual({ placeType: 'Sweet shop' });
    const [, init] = fetchMock.mock.calls[0] as any;
    expect(init.headers['X-Goog-FieldMask']).toBe('primaryTypeDisplayName');
  });

  it('drops generic types and fails open on errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ primaryTypeDisplayName: { text: 'Establishment' } }))));
    expect(await getPlaceContext(PLACE_ID, 'key')).toEqual({ placeType: null });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 403 })));
    expect(await getPlaceContext(PLACE_ID, 'key')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
    expect(await getPlaceContext(PLACE_ID, 'key')).toBeNull();
  });
});
