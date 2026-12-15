// Mood-aware, fabrication-free review drafts for the customer review page.
//
// Product rules this file enforces (see CLAUDE.md "Non-negotiable product rules"):
//  - Only uses what the customer actually gave us: business name, the chips they
//    picked, and their own words. No staff/cleanliness/price/star-count claims,
//    no word-count padding with invented praise.
//  - Sentiment follows the customer's chosen mood, including honest "bad" drafts.
//    Every mood still goes to the same Google link (zero review-gating).
//
// Shared by the Worker (AI fallback) and the SPA (instant local drafts), so keep it
// dependency-free and cheap.

export type ReviewMood = 'bad' | 'good' | 'excellent';
export type DraftLang = 'en' | 'hi' | 'gu' | 'hinglish';

export interface MoodDraftOption {
  id: string;
  title: string;
  text: string;
  wordCount: number;
}

export interface MoodDraftInput {
  businessName: string;
  mood: ReviewMood;
  chips: string[];
  ownWords?: string;
  lang?: DraftLang;
  seed?: number;
}

export const REVIEW_DRAFT_MAX_CHARS = 500;

type Phrasebook = Record<ReviewMood, { openers: string[]; chipLines: string[]; closers: string[] }>;

// {B} = business name, {L} = joined chip list
const PHRASES: Record<DraftLang, Phrasebook> = {
  en: {
    excellent: {
      openers: ['Loved my visit to {B}!', 'Had an excellent experience at {B}.', 'Really great experience at {B}.'],
      chipLines: ['{L} stood out for me.', 'Really liked the {L}.', 'Special mention for {L}.'],
      closers: ['Highly recommended!', 'Thank you!', 'Would recommend it.']
    },
    good: {
      openers: ['Had a good experience at {B}.', 'Nice visit to {B}.', 'Good experience overall at {B}.'],
      chipLines: ['Liked the {L}.', '{L} met my expectations.', 'The {L} was good.'],
      closers: ['Thank you.', 'Overall a good experience.', 'Thanks to the team.']
    },
    bad: {
      openers: [
        'My experience at {B} was disappointing.',
        'Not a great experience at {B} this time.',
        'My visit to {B} did not go well.'
      ],
      chipLines: ['{L} needs improvement.', 'Not happy with the {L} this time.', 'Expected better {L}.'],
      closers: ['Hope they improve.', 'Hope this feedback helps.', 'Hope it is better next time.']
    }
  },
  hinglish: {
    excellent: {
      openers: ['{B} mein experience bahut badhiya raha!', '{B} visit karke maza aa gaya!', '{B} ka experience ekdum mast tha.'],
      chipLines: ['{L} khaas pasand aaya.', '{L} bahut badhiya tha.', '{L} ke liye special mention.'],
      closers: ['Thank you!', 'Highly recommended!', 'Bahut bahut thanks!']
    },
    good: {
      openers: ['{B} mein experience accha raha.', '{B} mein accha experience mila.', '{B} ka experience overall accha tha.'],
      chipLines: ['{L} accha laga.', '{L} expectation ke hisaab se tha.', '{L} pasand aaya.'],
      closers: ['Thank you.', 'Overall accha experience.', 'Team ko thanks.']
    },
    bad: {
      openers: ['{B} mein experience accha nahi raha.', 'Is baar {B} ka experience disappointing tha.', '{B} se zyada umeed thi.'],
      chipLines: ['{L} mein sudhaar ki zarurat hai.', '{L} se satisfaction nahi mila.', '{L} better hona chahiye.'],
      closers: ['Umeed hai aage improve hoga.', 'Umeed hai ye feedback kaam aayega.', 'Agli baar better experience ki umeed hai.']
    }
  },
  hi: {
    excellent: {
      openers: ['{B} में मेरा अनुभव बहुत शानदार रहा!', '{B} पर आकर बहुत अच्छा लगा!', '{B} का अनुभव बेहतरीन रहा।'],
      chipLines: ['{L} खास तौर पर पसंद आया।', '{L} बहुत बढ़िया था।', '{L} की खास तारीफ़।'],
      closers: ['धन्यवाद!', 'बहुत-बहुत धन्यवाद!', 'सुझाने लायक जगह।']
    },
    good: {
      openers: ['{B} में अनुभव अच्छा रहा।', '{B} पर अच्छा अनुभव मिला।', '{B} का अनुभव कुल मिलाकर अच्छा रहा।'],
      chipLines: ['{L} अच्छा लगा।', '{L} उम्मीद के मुताबिक था।', '{L} पसंद आया।'],
      closers: ['धन्यवाद।', 'कुल मिलाकर अच्छा अनुभव।', 'टीम को धन्यवाद।']
    },
    bad: {
      openers: ['{B} में मेरा अनुभव अच्छा नहीं रहा।', 'इस बार {B} का अनुभव निराशाजनक रहा।', '{B} से ज़्यादा उम्मीद थी।'],
      chipLines: ['{L} में सुधार की ज़रूरत है।', '{L} को लेकर संतुष्टि नहीं मिली।', '{L} बेहतर होना चाहिए।'],
      closers: ['उम्मीद है आगे सुधार होगा।', 'आशा है यह फीडबैक मदद करेगा।', 'अगली बार बेहतर अनुभव की उम्मीद है।']
    }
  },
  gu: {
    excellent: {
      openers: ['{B} માં મારો અનુભવ ખૂબ સરસ રહ્યો!', '{B} ની મુલાકાત ખૂબ જ ગમી!', '{B} નો અનુભવ શાનદાર રહ્યો.'],
      chipLines: ['{L} ખાસ ગમ્યું.', '{L} ખૂબ સરસ હતું.', '{L} માટે ખાસ અભિનંદન.'],
      closers: ['આભાર!', 'ખૂબ ખૂબ આભાર!', 'ભલામણ કરવા જેવી જગ્યા.']
    },
    good: {
      openers: ['{B} માં અનુભવ સારો રહ્યો.', '{B} માં સારો અનુભવ મળ્યો.', '{B} નો અનુભવ એકંદરે સારો રહ્યો.'],
      chipLines: ['{L} સારું લાગ્યું.', '{L} અપેક્ષા મુજબ હતું.', '{L} ગમ્યું.'],
      closers: ['આભાર.', 'એકંદરે સારો અનુભવ.', 'ટીમનો આભાર.']
    },
    bad: {
      openers: ['{B} માં મારો અનુભવ સારો ન રહ્યો.', 'આ વખતે {B} નો અનુભવ નિરાશાજનક રહ્યો.', '{B} પાસેથી વધુ અપેક્ષા હતી.'],
      chipLines: ['{L} માં સુધારાની જરૂર છે.', '{L} બાબતે સંતોષ ન થયો.', '{L} વધુ સારું હોવું જોઈએ.'],
      closers: ['આશા છે આગળ સુધારો થશે.', 'આશા છે આ પ્રતિસાદ મદદરૂપ થશે.', 'આવતી વખતે સારા અનુભવની આશા છે.']
    }
  }
};

const AND_WORD: Record<DraftLang, string> = { en: 'and', hinglish: 'aur', hi: 'और', gu: 'અને' };
const OPTION_TITLES = ['Option 1', 'Option 2', 'Option 3'];

export function joinChipList(chips: string[], lang: DraftLang = 'en'): string {
  const clean = chips.map((c) => c.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] || '';
  return `${clean.slice(0, -1).join(', ')} ${AND_WORD[lang]} ${clean[clean.length - 1]}`;
}

function endWithPunctuation(text: string, lang: DraftLang): string {
  const t = text.trim();
  if (!t) return t;
  if (/[.!?।]$/.test(t)) return t;
  return t + (lang === 'hi' ? '।' : '.');
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Three distinct, honest drafts for the given mood. Deterministic for a given seed. */
export function buildMoodDrafts(input: MoodDraftInput): MoodDraftOption[] {
  const lang: DraftLang = input.lang && PHRASES[input.lang] ? input.lang : 'en';
  const mood: ReviewMood = PHRASES[lang][input.mood] ? input.mood : 'good';
  const book = PHRASES[lang][mood];
  const businessName = (input.businessName || '').trim() || 'this place';
  const list = joinChipList(input.chips || [], lang);
  const ownWords = endWithPunctuation((input.ownWords || '').replace(/\s+/g, ' '), lang);
  const seed = Math.abs(Math.floor(typeof input.seed === 'number' ? input.seed : 0));

  const fill = (tpl: string) => tpl.replace('{B}', businessName).replace('{L}', list);

  const options: MoodDraftOption[] = [];
  for (let i = 0; i < 3; i++) {
    const parts = [fill(book.openers[(seed + i) % 3])];
    if (list) parts.push(fill(book.chipLines[(seed + i + 1) % 3]));
    if (ownWords) parts.push(ownWords);
    parts.push(book.closers[(seed + i + 2) % 3]);
    const text = parts.join(' ').slice(0, REVIEW_DRAFT_MAX_CHARS).trim();
    options.push({ id: `mood_${mood}_${i + 1}`, title: OPTION_TITLES[i], text, wordCount: countWords(text) });
  }
  return options;
}

// Words an AI draft must not introduce unless the customer gave them to us.
const UNSUPPORTED_CLAIMS = [
  /\b(5|five)[\s-]*stars?\b/i,
  /\bstaff\b/i,
  /\bclean(liness)?\b/i,
  /\bhygien/i,
  /\bprices?\b/i,
  /\bambi(e|a)nce\b/i,
  /\bchef\b/i,
  /\bwaiter\b/i,
  /\bdiscount\b/i,
  /\bfamily\b/i,
  /₹|\brs\.?\s?\d/i,
  /स्टाफ|५\s*स्टार|સ્ટાફ|૫\s*સ્ટાર/
];

const SCRIPT_RANGES: Partial<Record<DraftLang, RegExp>> = { hi: /[ऀ-ॿ]/g, gu: /[઀-૿]/g };

/**
 * True when a Hindi/Gujarati draft is mostly in its own script (business name and chips may stay
 * in English letters). Models sometimes slip into romanised text, which reads wrong to the customer.
 */
export function isInTargetScript(text: string, lang: DraftLang, keepAsIs: string[] = []): boolean {
  const range = SCRIPT_RANGES[lang];
  if (!range) return true;
  let rest = text;
  for (const k of keepAsIs) if (k) rest = rest.split(k).join(' ');
  const native = (rest.match(range) || []).length;
  const latin = (rest.match(/[A-Za-z]/g) || []).length;
  return native > 0 && native / (native + latin) >= 0.6;
}

// Accusations / defamation risk — never from the AI unless the customer said it themselves.
const ACCUSATIONS = [/\bcheat(ed|ing|s)?\b/i, /\bfraud\b/i, /\bscam(med)?\b/i, /\bfake\b/i, /\bliars?\b/i, /\brude\b/i, /\bworst\b/i, /\bpathetic\b/i, /धोखा|ठग|ધોખો|છેતર/];

// A "bad" draft must not read as praise.
const PRAISE = [
  /\b(loved|amazing|excellent|awesome|fantastic|wonderful|outstanding|perfect)\b/i,
  /\bhighly recommend/i,
  /शानदार|बेहतरीन|ઉત્તમ|શાનદાર/
];

/**
 * Cleans an AI-written draft and checks it only uses what the customer gave us.
 * Returns null when the draft should be replaced by a template.
 */
export function sanitizeMoodDraft(
  raw: string,
  chips: string[],
  ownWords: string,
  maxWords = 60,
  mood?: ReviewMood
): string | null {
  let text = String(raw || '')
    .replace(/^["'“”\s]+|["'“”\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;

  const allowed = `${chips.join(' ')} ${ownWords}`.toLowerCase();
  for (const pattern of [...UNSUPPORTED_CLAIMS, ...ACCUSATIONS]) {
    const match = text.match(pattern);
    if (match && !allowed.includes(match[0].toLowerCase())) return null;
  }
  if (mood === 'bad' && PRAISE.some((p) => p.test(text))) return null;

  const words = text.split(' ');
  if (words.length > maxWords) {
    const sentences = text.match(/[^.!?।]+[.!?।]+/g) || [];
    let kept = '';
    for (const s of sentences) {
      const next = `${kept} ${s.trim()}`.trim();
      if (countWords(next) > maxWords) break;
      kept = next;
    }
    text = kept || `${words.slice(0, maxWords).join(' ')}.`;
  }
  if (!/[.!?।]$/.test(text)) text += /[\u0900-\u097F]/.test(text) ? '।' : '.';
  return text.slice(0, REVIEW_DRAFT_MAX_CHARS);
}
