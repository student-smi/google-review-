import { describe, it, expect } from 'vitest';
import {
  buildMoodDrafts,
  sanitizeMoodDraft,
  joinChipList,
  REVIEW_DRAFT_MAX_CHARS,
  REVIEW_TARGET_MIN_WORDS,
  REVIEW_TARGET_MAX_WORDS,
  type ReviewMood,
  type DraftLang
} from '../../server/ai/moodDrafts';
import { generateCustomerReviewDraft } from '../../server/ai/provider';

const MOODS: ReviewMood[] = ['bad', 'good', 'excellent'];
const LANGS: DraftLang[] = ['en', 'hi', 'gu', 'hinglish'];

// Claims a draft must never invent on the customer's behalf
const INVENTED = /\b(5|five)[\s-]*stars?\b|\bstaff\b|\bclean|\bhygien|\bprices?\b|\bambi(e|a)nce\b|\bfamily\b|स्टाफ|સ્ટાફ|५ स्टार|૫ સ્ટાર/i;

describe('Mood-aware review drafts (no fabrication)', () => {
  it('returns 3 distinct drafts for every mood and language, naming the business and every chip', () => {
    const chips = ['Fast Service', 'Taste & Flavour'];
    for (const mood of MOODS) {
      for (const lang of LANGS) {
        const options = buildMoodDrafts({ businessName: 'Royal Sweets', mood, chips, lang, seed: 3 });
        expect(options).toHaveLength(3);
        expect(new Set(options.map((o) => o.text)).size).toBe(3);
        for (const o of options) {
          expect(o.text).toContain('Royal Sweets');
          chips.forEach((c) => expect(o.text, `${mood}/${lang}: ${o.text}`).toContain(c));
          expect(o.text.length).toBeLessThanOrEqual(REVIEW_DRAFT_MAX_CHARS);
        }
      }
    }
  });

  it('never invents staff, cleanliness, prices or star ratings the customer did not mention', () => {
    for (const mood of MOODS) {
      for (const lang of LANGS) {
        for (let seed = 0; seed < 3; seed++) {
          buildMoodDrafts({ businessName: 'Cafe One', mood, chips: ['Quality'], lang, seed }).forEach((o) => {
            expect(o.text, `${mood}/${lang}/${seed}: ${o.text}`).not.toMatch(INVENTED);
          });
        }
      }
    }
  });

  it('keeps the customer own words verbatim', () => {
    const note = 'Idli was soft and fresh';
    const [first] = buildMoodDrafts({ businessName: 'Cafe One', mood: 'excellent', chips: [], ownWords: note, lang: 'en' });
    expect(first.text).toContain('Idli was soft and fresh.');
  });

  it('writes honestly negative drafts for a bad experience', () => {
    const options = buildMoodDrafts({ businessName: 'Cafe One', mood: 'bad', chips: ['Fast Service'], lang: 'en' });
    for (const o of options) {
      expect(o.text).not.toMatch(/loved|excellent|(?<!not a )great|highly recommended/i);
      expect(o.text).toMatch(/disappointing|did not go well|not a great|needs improvement|not happy|expected better/i);
    }
  });

  it('still works with no chips and no note (generic, still honest)', () => {
    const options = buildMoodDrafts({ businessName: 'Cafe One', mood: 'good', chips: [], lang: 'gu' });
    expect(options[0].text).toContain('Cafe One');
    expect(options[0].text).not.toMatch(/\{L\}|\{B\}/);
  });

  it('joins chip lists naturally per language', () => {
    expect(joinChipList(['A', 'B', 'C'], 'en')).toBe('A, B and C');
    expect(joinChipList(['A', 'B'], 'hi')).toBe('A और B');
    expect(joinChipList(['A'], 'gu')).toBe('A');
  });
});

describe('sanitizeMoodDraft (AI output check)', () => {
  it('rejects AI drafts that add claims the customer did not make', () => {
    expect(sanitizeMoodDraft('Great food and the staff were lovely. 5 stars!', ['Taste'], '')).toBeNull();
    expect(sanitizeMoodDraft('Very clean place with fair prices.', [], '')).toBeNull();
  });

  it('allows a claim when the customer chose it, and strips wrapping quotes', () => {
    expect(sanitizeMoodDraft('"The staff were quick and helpful."', ['Staff'], '')).toBe('The staff were quick and helpful.');
  });

  it('trims overly long drafts at a sentence boundary', () => {
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const out = sanitizeMoodDraft(long, [], '', 20)!;
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(out.endsWith('.')).toBe(true);
  });
});

describe('generateCustomerReviewDraft with mood', () => {
  it('uses the AI for a bad experience but rejects praise and accusations', async () => {
    let called = false;
    const ai = {
      run: async () => {
        called = true;
        return {
          drafts: [
            'Loved it, amazing quality!',
            'Worst place, they cheat customers on quality.',
            'Not happy with the quality this time. Hope it gets better.'
          ]
        };
      }
    };
    const res = await generateCustomerReviewDraft(ai, {
      businessName: 'Cafe One', chips: ['Quality'], freeText: '', language: 'en', tone: 'warm', mood: 'bad'
    });
    expect(called).toBe(true);
    expect(res.usedFallback).toBe(false);
    expect(res.drafts[0].text).not.toMatch(/loved|amazing/i); // replaced by honest template
    expect(res.drafts[1].text).not.toMatch(/cheat|worst/i);
    expect(res.drafts[2].text).toBe('Not happy with the quality this time. Hope it gets better.');
  });

  it('keeps an accusation only when the customer said it themselves', () => {
    expect(sanitizeMoodDraft('The billing felt like a scam to me.', [], '')).toBeNull();
    expect(sanitizeMoodDraft('Felt like a scam, as I said.', [], 'felt like a scam')).not.toBeNull();
  });

  it('replaces AI drafts that invent details with honest templates', async () => {
    const ai = {
      run: async () => ({ drafts: ['Quality was great and the staff were amazing, 5 stars!', 'Really liked the Quality here.', ''] })
    };
    const res = await generateCustomerReviewDraft(ai, {
      businessName: 'Cafe One', chips: ['Quality'], freeText: '', language: 'en', tone: 'warm', mood: 'good'
    });
    expect(res.drafts).toHaveLength(3);
    expect(res.drafts[0].text).not.toMatch(INVENTED);
    expect(res.drafts[1].text).toBe('Really liked the Quality here.');
    expect(res.drafts[2].text).toContain('Cafe One');
    expect(res.usedFallback).toBe(false);
  });

  it('gives the AI the Google place type and city, and accepts drafts that mention them', async () => {
    let systemPrompt = '';
    const ai = {
      run: async (_model: string, input: any) => {
        systemPrompt = input.messages[0].content;
        return {
          drafts: [
            'A lovely family restaurant in Surat. Really liked the Quality and will come back.',
            'Really liked the Quality here.',
            'Good visit, the Quality was nice.'
          ]
        };
      }
    };
    const res = await generateCustomerReviewDraft(ai, {
      businessName: 'Cafe One', chips: ['Quality'], freeText: '', language: 'en', tone: 'warm', mood: 'good',
      placeType: 'Family restaurant', city: 'Surat'
    });
    expect(systemPrompt).toContain('type "family restaurant"');
    expect(systemPrompt).toContain('city "Surat"');
    // "family" is normally an invented-detail word, but here it comes from the Google listing
    expect(res.drafts[0].text).toContain('family restaurant in Surat');
  });

  it('still rejects "family" when it is not part of the place type', async () => {
    const ai = { run: async () => ({ drafts: ['Great for family outings, liked the Quality.', 'Liked the Quality.', 'Quality was good.'] }) };
    const res = await generateCustomerReviewDraft(ai, {
      businessName: 'Cafe One', chips: ['Quality'], freeText: '', language: 'en', tone: 'warm', mood: 'good',
      placeType: 'Cafe', city: 'Surat'
    });
    expect(res.drafts[0].text).not.toMatch(/family/i);
  });

  it('falls back to templates when the AI throws', async () => {
    const ai = { run: async () => { throw new Error('quota'); } };
    const res = await generateCustomerReviewDraft(ai, {
      businessName: 'Cafe One', chips: [], freeText: '', language: 'hi', tone: 'warm', mood: 'excellent'
    });
    expect(res.usedFallback).toBe(true);
    expect(res.drafts[0].text).toContain('Cafe One');
  });
});

describe('isInTargetScript', () => {
  it('accepts native-script Hindi/Gujarati with English business/chip names', async () => {
    const { isInTargetScript } = await import('../../server/ai/moodDrafts');
    expect(isInTargetScript('Upmark માં Practical Training સારું રહ્યું, ટ્રેનરે દરેક શંકા દૂર કરી.', 'gu', ['Upmark', 'Practical Training'])).toBe(true);
    expect(isInTargetScript('Upmark में ट्रेनिंग अच्छी थी।', 'hi', ['Upmark'])).toBe(true);
  });

  it('rejects romanised drafts for hi/gu, and ignores the check for English', async () => {
    const { isInTargetScript } = await import('../../server/ai/moodDrafts');
    expect(isInTargetScript('Upmark ma mari visit sahi rahi, trainer ne har doubt clear kiya.', 'gu', ['Upmark'])).toBe(false);
    expect(isInTargetScript('Upmark ka experience achha tha.', 'hi', ['Upmark'])).toBe(false);
    expect(isInTargetScript('Good visit.', 'en')).toBe(true);
  });
});

describe('template draft length', () => {
  it('lands at 30-45 words when the customer gives only chips (or nothing)', () => {
    for (const lang of ['en', 'hinglish', 'hi', 'gu'] as DraftLang[])
      for (const mood of MOODS)
        for (const chips of [[], ['Fast Service'], ['Fast Service', 'Quality', 'Taste']])
          for (const seed of [0, 1, 2]) {
            for (const d of buildMoodDrafts({ businessName: 'Upmark (Main Branch)', mood, chips, ownWords: '', lang, seed })) {
              expect(d.wordCount, d.text).toBeGreaterThanOrEqual(REVIEW_TARGET_MIN_WORDS);
              expect(d.wordCount, d.text).toBeLessThanOrEqual(REVIEW_TARGET_MAX_WORDS);
            }
          }
  });
});
