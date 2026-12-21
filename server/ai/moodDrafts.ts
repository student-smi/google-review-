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

/** Target review length. Extra length comes only from general feelings, never new facts. */
export const REVIEW_TARGET_MIN_WORDS = 30;
export const REVIEW_TARGET_MAX_WORDS = 45;

// middles: general feelings about the visit (no facts) used to reach the target length.
// hi/gu/hinglish avoid gendered first-person verbs (e.g. चाहूँगा) since we do not know the customer.
type Phrasebook = Record<ReviewMood, { openers: string[]; chipLines: string[]; middles: string[]; closers: string[] }>;

// {B} = business name, {L} = joined chip list
const PHRASES: Record<DraftLang, Phrasebook> = {
  en: {
    excellent: {
      openers: ['Loved my visit to {B}!', 'Had an excellent experience at {B}.', 'Really great experience at {B}.'],
      chipLines: ['{L} stood out for me.', 'Really liked the {L}.', 'Special mention for {L}.'],
      middles: [
        'The whole visit felt smooth from start to finish, and I left in a really good mood.',
        'It turned out even better than I expected, and I am genuinely glad I came here.',
        'From the moment I arrived it was an enjoyable experience that I will remember.'
      ],
      closers: ['Highly recommended to anyone, thank you!', 'Thank you, I will definitely be back!', 'Would gladly recommend it to friends.']
    },
    good: {
      openers: ['Had a good experience at {B}.', 'Nice visit to {B}.', 'Good experience overall at {B}.'],
      chipLines: ['Liked the {L}.', '{L} met my expectations.', 'The {L} was good.'],
      middles: [
        'Overall the visit went well and I was satisfied with how things turned out.',
        'It was a pleasant experience and things went the way I expected them to.',
        'Everything went smoothly and I came away happy with my visit.'
      ],
      closers: ['Thank you, I would visit again.', 'All in all a good experience, thank you.', 'Thanks to the team, a nice visit.']
    },
    bad: {
      openers: [
        'My experience at {B} was disappointing.',
        'Not a great experience at {B} this time.',
        'My visit to {B} did not go well.'
      ],
      chipLines: ['{L} needs improvement.', 'Not happy with the {L} this time.', 'Expected better {L}.'],
      middles: [
        'It did not match what I was expecting, and I left feeling a bit let down.',
        'I had hoped for a better experience, and some things could clearly be handled better.',
        'The visit was below my expectations this time, which was disappointing.'
      ],
      closers: ['I hope they look into this and improve.', 'Sharing this honestly in the hope it gets better.', 'Hope the next visit is a better experience.']
    }
  },
  hinglish: {
    excellent: {
      openers: ['{B} mein experience bahut badhiya raha!', '{B} visit karke maza aa gaya!', '{B} ka experience ekdum mast tha.'],
      chipLines: ['{L} khaas pasand aaya.', '{L} bahut badhiya tha.', '{L} ke liye special mention.'],
      middles: [
        'Poora visit bahut smooth raha aur mann ekdum khush ho gaya.',
        'Shuru se end tak experience bahut accha raha, yahan aakar sach mein maza aaya.',
        'Jitni umeed thi usse bhi better experience mila, dil se khushi hui.'
      ],
      closers: ['Sabko recommend karne layak jagah, thank you!', 'Dobara zaroor aana hai, bahut thanks!', 'Doston ko bhi zaroor batana hai, thank you!']
    },
    good: {
      openers: ['{B} mein experience accha raha.', '{B} mein accha experience mila.', '{B} ka experience overall accha tha.'],
      chipLines: ['{L} accha laga.', '{L} expectation ke hisaab se tha.', '{L} pasand aaya.'],
      middles: [
        'Overall visit accha raha aur jo expect kiya tha waisa hi mila.',
        'Experience pleasant raha aur sab kuch theek se ho gaya.',
        'Sab kuch smoothly hua aur is visit se satisfaction mila.'
      ],
      closers: ['Thank you, dobara aana accha lagega.', 'Overall accha experience raha, thank you.', 'Team ko thanks, visit accha raha.']
    },
    bad: {
      openers: ['{B} mein experience accha nahi raha.', 'Is baar {B} ka experience disappointing tha.', '{B} se zyada umeed thi.'],
      chipLines: ['{L} mein sudhaar ki zarurat hai.', '{L} se satisfaction nahi mila.', '{L} better hona chahiye.'],
      middles: [
        'Jo expect kiya tha waisa nahi mila, thoda disappointment hua.',
        'Isse better experience ki umeed thi, kuch cheezein aur acche se ho sakti thi.',
        'Is baar visit expectation se kam raha, jo thoda nirashajanak tha.'
      ],
      closers: ['Umeed hai is par dhyaan diya jayega aur sudhaar hoga.', 'Honest feedback de rahe hain taaki aage better ho.', 'Umeed hai agli baar ka experience better hoga.']
    }
  },
  hi: {
    excellent: {
      openers: ['{B} में मेरा अनुभव बहुत शानदार रहा!', '{B} पर आकर बहुत अच्छा लगा!', '{B} का अनुभव बेहतरीन रहा।'],
      chipLines: ['{L} खास तौर पर पसंद आया।', '{L} बहुत बढ़िया था।', '{L} की खास तारीफ़।'],
      middles: [
        'पूरा अनुभव बहुत सहज रहा और मन सच में खुश हो गया।',
        'शुरू से आखिर तक अनुभव बहुत अच्छा रहा, यहाँ आकर सच में मज़ा आया।',
        'जितनी उम्मीद थी उससे भी बेहतर अनुभव मिला, दिल से खुशी हुई।'
      ],
      closers: ['सबको सुझाने लायक जगह, बहुत धन्यवाद!', 'दोबारा ज़रूर आना है, बहुत-बहुत धन्यवाद!', 'दोस्तों को भी ज़रूर बताना है, धन्यवाद!']
    },
    good: {
      openers: ['{B} में अनुभव अच्छा रहा।', '{B} पर अच्छा अनुभव मिला।', '{B} का अनुभव कुल मिलाकर अच्छा रहा।'],
      chipLines: ['{L} अच्छा लगा।', '{L} उम्मीद के मुताबिक था।', '{L} पसंद आया।'],
      middles: [
        'कुल मिलाकर अनुभव अच्छा रहा और जैसी उम्मीद थी वैसा ही मिला।',
        'अनुभव सुखद रहा और सब कुछ ठीक से हो गया।',
        'सब कुछ आराम से हुआ और इस विज़िट से संतुष्टि मिली।'
      ],
      closers: ['धन्यवाद, दोबारा आना अच्छा लगेगा।', 'कुल मिलाकर अच्छा अनुभव रहा, धन्यवाद।', 'टीम को धन्यवाद, विज़िट अच्छी रही।']
    },
    bad: {
      openers: ['{B} में मेरा अनुभव अच्छा नहीं रहा।', 'इस बार {B} का अनुभव निराशाजनक रहा।', '{B} से ज़्यादा उम्मीद थी।'],
      chipLines: ['{L} में सुधार की ज़रूरत है।', '{L} को लेकर संतुष्टि नहीं मिली।', '{L} बेहतर होना चाहिए।'],
      middles: [
        'जैसी उम्मीद थी वैसा अनुभव नहीं मिला, थोड़ी निराशा हुई।',
        'इससे बेहतर अनुभव की उम्मीद थी, कुछ चीज़ें और अच्छे से हो सकती थीं।',
        'इस बार अनुभव उम्मीद से कम रहा, जो थोड़ा निराशाजनक था।'
      ],
      closers: ['उम्मीद है इस पर ध्यान दिया जाएगा और सुधार होगा।', 'यह ईमानदार फीडबैक इसलिए दे रहे हैं ताकि आगे बेहतर हो।', 'उम्मीद है अगली बार का अनुभव बेहतर होगा।']
    }
  },
  gu: {
    excellent: {
      openers: ['{B} માં મારો અનુભવ ખૂબ સરસ રહ્યો!', '{B} ની મુલાકાત ખૂબ જ ગમી!', '{B} નો અનુભવ શાનદાર રહ્યો.'],
      chipLines: ['{L} ખાસ ગમ્યું.', '{L} ખૂબ સરસ હતું.', '{L} માટે ખાસ અભિનંદન.'],
      middles: [
        'આખો અનુભવ ખૂબ સરળ રહ્યો અને મન ખરેખર ખુશ થઈ ગયું.',
        'શરૂઆતથી અંત સુધી અનુભવ ખૂબ સરસ રહ્યો, અહીં આવીને ખરેખર મજા આવી.',
        'જેટલી અપેક્ષા હતી તેના કરતાં પણ સારો અનુભવ મળ્યો, દિલથી ખુશી થઈ.'
      ],
      closers: ['બધાને ભલામણ કરવા જેવી જગ્યા, ખૂબ આભાર!', 'ફરી ચોક્કસ આવવું છે, ખૂબ ખૂબ આભાર!', 'મિત્રોને પણ ચોક્કસ જણાવવું છે, આભાર!']
    },
    good: {
      openers: ['{B} માં અનુભવ સારો રહ્યો.', '{B} માં સારો અનુભવ મળ્યો.', '{B} નો અનુભવ એકંદરે સારો રહ્યો.'],
      chipLines: ['{L} સારું લાગ્યું.', '{L} અપેક્ષા મુજબ હતું.', '{L} ગમ્યું.'],
      middles: [
        'એકંદરે અનુભવ સારો રહ્યો અને જેવી અપેક્ષા હતી તેવું જ મળ્યું.',
        'અનુભવ સુખદ રહ્યો અને બધું જ અપેક્ષા મુજબ બરાબર થઈ ગયું.',
        'બધું સરળતાથી થયું અને આ મુલાકાતથી સંતોષ મળ્યો.'
      ],
      closers: ['આભાર, ફરી આવવું ગમશે.', 'એકંદરે સારો અનુભવ રહ્યો, આભાર.', 'ટીમનો આભાર, મુલાકાત સારી રહી.']
    },
    bad: {
      openers: ['{B} માં મારો અનુભવ સારો ન રહ્યો.', 'આ વખતે {B} નો અનુભવ નિરાશાજનક રહ્યો.', '{B} પાસેથી વધુ અપેક્ષા હતી.'],
      chipLines: ['{L} માં સુધારાની જરૂર છે.', '{L} બાબતે સંતોષ ન થયો.', '{L} વધુ સારું હોવું જોઈએ.'],
      middles: [
        'જેવી અપેક્ષા હતી તેવો અનુભવ ન મળ્યો, થોડી નિરાશા થઈ.',
        'આના કરતાં સારા અનુભવની આશા હતી, કેટલીક બાબતો વધુ સારી રીતે થઈ શકી હોત.',
        'આ વખતે અનુભવ અપેક્ષા કરતાં ઓછો રહ્યો, જે થોડું નિરાશાજનક હતું.'
      ],
      closers: ['આશા છે આ બાબતે ધ્યાન આપવામાં આવશે અને સુધારો થશે.', 'આ પ્રામાણિક પ્રતિસાદ એટલા માટે આપીએ છીએ કે આગળ વધુ સારું થાય.', 'આશા છે આવતી વખતનો અનુભવ વધુ સારો રહેશે.']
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
    const closer = book.closers[(seed + i + 2) % 3];
    // Reach the target length with general feelings only (up to two middles), never new facts
    for (let m = 0; m < 2; m++) {
      if (countWords([...parts, closer].join(' ')) >= REVIEW_TARGET_MIN_WORDS) break;
      parts.push(book.middles[(seed + i + m) % 3]);
    }
    parts.push(closer);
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
