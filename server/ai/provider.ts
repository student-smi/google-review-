import { validateReviewDraft, getFallbackTemplate, getFallbackTemplates, countWords, enforceWordCount } from './guardrails';
import { buildMoodDrafts, sanitizeMoodDraft, isInTargetScript, REVIEW_TARGET_MAX_WORDS, type ReviewMood } from './moodDrafts';

export interface GenerateReviewDraftParams {
  businessName: string;
  category?: string | null;
  address?: string | null;
  city?: string | null;
  googlePlaceId?: string | null;
  rating?: number | null;
  summary?: string | null;
  /** Verified place type from the Google listing (e.g. "Sweet shop"), see ai/placeContext.ts */
  placeType?: string | null;
  chips: string[];
  freeText: string;
  language: 'en' | 'hi' | 'gu' | 'hinglish';
  tone: 'warm' | 'concise' | 'formal';
  seed?: number;
  /** Customer's own mood from the review page. When set, the honest mood-aware path is used. */
  mood?: ReviewMood | null;
}

const MOOD_SENTIMENT: Record<ReviewMood, string> = {
  excellent: 'very positive and enthusiastic',
  good: 'positive but measured. Do NOT use superlatives such as "best", "amazing", "perfect", "outstanding" or "exceptional"',
  bad:
    'honestly disappointed but calm and constructive. Say what did not meet expectations and that you hope it improves. ' +
    'No praise, no insults, no accusations (cheating, fraud, scam), no legal or health claims, no ALL CAPS'
};

// Model for customer review drafts. Tested Dec 2026 on en/hi/gu:
//  - llama-3.2-3b / llama-3.1-8b-fast: broken Hindi/Gujarati (wrong script, garbled), embellish facts.
//  - llama-3.3-70b-fast: clean hi/gu, sticks to the customer's highlights. ~60 neurons/call,
//    so calls are capped (3 per visit on the client, 25/day per business in routes/ai.ts).
export const MOOD_DRAFT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Style-only variation so drafts don't all read alike. These change HOW it is said, never WHAT.
const STYLE_ANGLES = [
  'Draft 1 uses longer sentences. Draft 2 uses shorter, punchier sentences. Draft 3 mixes both.',
  'Draft 1 starts with how the visit felt. Draft 2 starts by naming a highlight. Draft 3 starts with the business name.',
  'Draft 1 casual and conversational. Draft 2 simple and direct. Draft 3 friendly but brief.',
  'Draft 1 mentions the highlights in one sentence. Draft 2 spreads them over two sentences. Draft 3 ends with a short closing line.'
];

const GOOD_EXAMPLE_HIGHLIGHTS = '"Fast Service", "Quality"';
const MOOD_EXAMPLES: Record<ReviewMood, { ok: string; notOk: string }> = {
  excellent: {
    ok: 'Really happy with my visit today! The fast service and the quality both stood out for me. The whole experience felt smooth from start to finish, and I left in a great mood. Will happily come back again.',
    notOk: 'Amazing place, the staff were so polite and the prices are great. 5 stars! (adds staff, prices and stars the customer never mentioned)'
  },
  good: {
    ok: 'Good visit overall. The service was quick and the quality was what I expected. Everything went smoothly and I came away satisfied with how things turned out. Thank you, I would visit again.',
    notOk: 'Best place in town, perfect service and super clean! (superlatives and an invented "clean")'
  },
  bad: {
    ok: 'Not a great visit this time. The service was slow and the quality was below what I expected. I had hoped for a better experience and left a bit disappointed. Hope they look into this and improve.',
    notOk: 'Worst place ever, they cheat customers and the staff were rude. (accusations and invented staff)'
  }
};

/**
 * Pulls the list of drafts out of whatever shape Workers AI returns:
 * {drafts}, {response: {drafts}}, {response: "json"}, OpenAI-style {choices[0].message.content},
 * and slightly broken JSON (e.g. missing commas between strings).
 */
export function extractDraftList(response: any): string[] | null {
  const pick = (v: any): string[] | null =>
    Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.text || x?.review || x?.draft || '')).filter(Boolean) : null;

  const direct = pick(response?.drafts) || pick(response?.response?.drafts);
  if (direct?.length) return direct;

  const raw: string =
    typeof response === 'string'
      ? response
      : typeof response?.response === 'string'
      ? response.response
      : typeof response?.choices?.[0]?.message?.content === 'string'
      ? response.choices[0].message.content
      : '';
  if (!raw) return null;

  const cleaned = raw.replace(/```(json)?/gi, '').trim();
  const obj = cleaned.match(/\{[\s\S]*\}/);
  if (obj) {
    try {
      const parsed = pick(JSON.parse(obj[0])?.drafts);
      if (parsed?.length) return parsed;
    } catch {}
  }

  // Lenient fallback: every reasonably long quoted string after "drafts"
  const body = cleaned.slice(Math.max(0, cleaned.indexOf('drafts') + 6));
  const strings = [...body.matchAll(/"((?:[^"\\]|\\.){12,})"/g)].map((m) => {
    try {
      return JSON.parse(`"${m[1]}"`) as string;
    } catch {
      return m[1];
    }
  });
  return strings.length ? strings : null;
}

/**
 * Mood-aware AI drafts (all moods, including "bad"). Output is checked by sanitizeMoodDraft;
 * templates are only the fail-open backup when the AI fails or every draft is rejected.
 */
async function generateMoodReviewDrafts(
  aiBinding: any,
  params: GenerateReviewDraftParams & { mood: ReviewMood }
): Promise<{ drafts: Array<{ id: string; title: string; text: string; wordCount: number }>; usedFallback: boolean; debug?: any }> {
  const { businessName, chips, freeText, language, seed, mood } = params;
  // Lower-case so it reads naturally mid-sentence ("a good sweet shop", not "a good Sweet Shop")
  const placeType = (params.placeType || '').trim().toLowerCase();
  const city = (params.city || '').trim();
  const placeFacts = [placeType, city].filter(Boolean);
  const templates = buildMoodDrafts({ businessName, mood, chips, ownWords: freeText, lang: language, seed });

  if (!aiBinding) {
    return { drafts: templates, usedFallback: true };
  }

  const highlights = chips.length > 0 ? chips.map((c) => `"${c}"`).join(', ') : '(none selected)';
  const languageRule =
    language === 'hi'
      ? 'Hindi in Devanagari script'
      : language === 'gu'
      ? 'Gujarati script'
      : language === 'hinglish'
      ? 'Hinglish (Hindi written in English letters)'
      : 'English';
  const variation = typeof seed === 'number' ? Math.abs(seed) : Date.now();
  const styleAngle = STYLE_ANGLES[variation % STYLE_ANGLES.length];
  const example = MOOD_EXAMPLES[mood];

  const systemPrompt = `You help a real customer put their OWN experience at "${businessName}" into words for a Google review.
STRICT HONESTY RULES:
1. Use ONLY the highlights and note the customer gave. Mention every selected highlight (you may rephrase it naturally).
2. Do NOT add anything they did not say: no staff, cleanliness, prices, food items, ambience, family, star ratings, dates or names.
2b. Do NOT describe a highlight with qualities or details the customer did not give. NOT allowed: "well structured", "easy to follow", "covered a wide range of topics", "knowledgeable", "in-depth", "learned a lot", "valuable insights", "fresh", "tasty", "affordable". Talk about each highlight the way a normal person would, in plain everyday words, e.g. "really enjoyed the SEO course", "the trainer was genuinely helpful" (or for a bad mood "the SEO course was not what I hoped for"). Never repeat a highlight's own word back (no "the Helpful trainer was helpful"), never write "was liked", and avoid awkward double negatives.
3. Overall sentiment: ${MOOD_SENTIMENT[mood]}.
4. LENGTH: every review MUST be exactly 4 sentences and 30 to 45 words. Count the words: under 30 is too short and not allowed. Keep it natural and first person, like a real person typing on a phone. If the customer gave little detail, reach the length ONLY with general feelings that match the mood (how the visit felt overall; for good moods, coming back or recommending it; for a bad mood, hoping it improves), never with new facts.
5. Language: ${languageRule}. Write every draft fully in this language and script, even if the customer's note is in another language or in English letters: translate its meaning. Only the business name and highlight names may stay as written.
6. Make the three drafts clearly different from each other. ${styleAngle}
7. Business facts from its Google listing: ${placeFacts.length ? [placeType && `type "${placeType}"`, city && `city "${city}"`].filter(Boolean).join(', ') : '(none)'}. You MAY mention these once in a draft, naturally (e.g. "a good ${placeType || 'place'}${city ? ` in ${city}` : ''}"), but do not force them into every draft and do not add any other fact about the place (no rating, address or claims about what it offers).
8. Return ONLY valid JSON: {"drafts": ["review 1", "review 2", "review 3"]}. Before answering, check each draft has 4 sentences and at least 30 words.

Example for highlights ${GOOD_EXAMPLE_HIGHLIGHTS} (English, same mood):
GOOD: "${example.ok}"
NOT ALLOWED: "${example.notOk}"`;

  const userPrompt = `Business: ${businessName}
Customer's mood: ${mood}
Customer's highlights: ${highlights}
Customer's own note: ${freeText ? `"${freeText}"` : '(none)'}
Variation id: ${variation}`;

  try {
    const response = await aiBinding.run(MOOD_DRAFT_MODEL, {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 700,
      temperature: 0.95
    });

    const list = extractDraftList(response);

    if (!list || list.length === 0) {
      const rawPreview = typeof response === 'string' ? response : JSON.stringify(response ?? null);
      return { drafts: templates, usedFallback: true, debug: { error: 'parse_or_shape_error', raw: rawPreview.slice(0, 600) } };
    }

    let replaced = 0;
    const drafts = templates.map((tpl, i) => {
      const item: any = list![i];
      const rawText = typeof item === 'string' ? item : item?.text || item?.review || item?.draft || '';
      // Listing facts count as given, so e.g. a "Family restaurant" type is not flagged as invented
      const sanitized = sanitizeMoodDraft(rawText, [...chips, ...placeFacts], freeText, REVIEW_TARGET_MAX_WORDS, mood);
      const clean = sanitized && isInTargetScript(sanitized, language, [businessName, ...chips, ...placeFacts]) ? sanitized : null;
      if (!clean) replaced++;
      const text = clean || tpl.text;
      return { id: `ai_${mood}_${i + 1}`, title: tpl.title, text, wordCount: countWords(text) };
    });

    return { drafts, usedFallback: replaced === drafts.length };
  } catch (err: any) {
    console.warn('Workers AI mood draft failed, using templates:', err);
    return { drafts: templates, usedFallback: true, debug: { error: String(err?.message || err) } };
  }
}

export async function generateCustomerReviewDraft(
  aiBinding: any,
  params: GenerateReviewDraftParams
): Promise<{ drafts: Array<{ id: string; title: string; text: string; wordCount: number }>; usedFallback: boolean; debug?: any }> {
  if (params.mood === 'bad' || params.mood === 'good' || params.mood === 'excellent') {
    return generateMoodReviewDrafts(aiBinding, { ...params, mood: params.mood });
  }

  const { businessName, category, address, city, chips, freeText, language, seed } = params;
  const fallbacks = getFallbackTemplates(businessName, chips, freeText, language, category, city, seed);

  if (!aiBinding) {
    return { drafts: fallbacks, usedFallback: true };
  }

  const placeDetails: string[] = [];
  if (category) placeDetails.push(`Business Category: ${category}`);
  if (city) placeDetails.push(`City/Location: ${city}`);
  if (address) placeDetails.push(`Address: ${address}`);
  const placeContext = placeDetails.length > 0 ? `\nVerified Google Place Metadata: [${placeDetails.join(' | ')}]` : '';

  const selectedKeywordsText = chips.length > 0 ? chips.map((c) => `"${c}"`).join(', ') : '"great service", "positive experience"';

  const perspectivePool = [
    'Focus on prompt turnaround, courteous staff, and overall customer satisfaction.',
    'Highlight attention to detail, high reliability, and great value for money.',
    'Emphasize peace of mind, clean/hygienic setup, and polite, attentive service.',
    'Focus on seamless communication, trustworthy recommendations, and exceeding expectations.',
    'Express genuine delight as a repeat or first-time customer having a wonderful 5-star experience.'
  ];
  const chosenPerspective = perspectivePool[(seed ? Math.abs(seed) : Math.floor(Math.random() * 1000)) % perspectivePool.length];

  const systemPrompt = `You are an expert Google Review assistant for genuine customers visiting "${businessName}".${placeContext}
TASK: Write THREE DISTINCT, NATURAL, 5-STAR Google reviews for this business.
CRITICAL INSTRUCTIONS FOR HIGH VARIETY & NATURAL WRITING:
1. You MUST naturally incorporate the customer's chosen highlights: [${selectedKeywordsText}] into each review option.
2. Do NOT just list the keywords with commas. Weave them grammatically and naturally into complete sentences that sound authentic, human, and conversational!
3. HIGH VARIETY RULE: Every generation must be fresh and unique! Never reuse the same formulaic sentence starters like "I recently visited...". Vary openings creatively (e.g., "Really impressed with...", "Can't say enough good things about...", "Stopped by and...", "Super happy with...", "Top notch experience with...", etc.).
4. Customer Angle/Emphasis for this run: ${chosenPerspective}
5. Unique Variation Jitter ID: #${seed || Math.floor(Math.random() * 1000000)}

WORD COUNT CONSTRAINT (STRICT - NON-NEGOTIABLE):
Every single generated review option MUST contain BETWEEN 30 AND 50 WORDS (Minimum 30 words, Maximum 50 words). Do NOT generate reviews shorter than 30 words or longer than 50 words.

REVIEW VARIATIONS:
- Option 1 (Short & Crisp): 30 to 38 words focusing directly on key highlights (${selectedKeywordsText}) and great experience.
- Option 2 (Warm & Detailed): 40 to 48 words detailing what made the visit memorable, mentioning the business "${businessName}", specific highlights (${selectedKeywordsText}), and recommending it to others${city ? ` in ${city}` : ''}.
- Option 3 (Balanced & Friendly): 32 to 42 words in an upbeat, casual tone praising the service and highlights.

RULES:
1. Every review must sound like a real customer wrote it.
2. STRICT LENGTH: Minimum 30 words, Maximum 50 words per review.
3. Language: ${language === 'hi' ? 'Hindi in Devanagari script (strictly 30 to 50 words per draft)' : language === 'gu' ? 'Gujarati script (strictly 30 to 50 words per draft)' : language === 'hinglish' ? 'Hinglish (Hindi written in English alphabets, strictly 30 to 50 words per draft)' : 'English (strictly 30 to 50 words per draft)'}.
4. Return ONLY valid JSON: {"drafts": ["review option 1", "review option 2", "review option 3"]}
5. Do NOT include markdown codeblocks or explanations outside the JSON.`;

  const userPrompt = `Business: ${businessName}${category ? ` (${category})` : ''}${city ? ` in ${city}` : ''}
Selected Customer Highlights: ${selectedKeywordsText}
${freeText ? `Customer Personal Note: "${freeText}"` : ''}
Creative Angle: ${chosenPerspective}
Generate 3 fresh, uniquely phrased 5-star reviews naturally weaving in these customer highlights. Remember: strictly 30 to 50 words per option!`;

  try {
    const response = await aiBinding.run('@cf/meta/llama-3.2-3b-instruct', {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 750,
      temperature: 0.88
    });

    // Check if Cloudflare AI already parsed the response into an object
    if (response && typeof response === 'object' && Array.isArray((response as any)?.drafts)) {
      const validatedDrafts = (response as any).drafts.slice(0, 3).map((text: any, i: number) => {
        const rawStr = String(text || '').trim();
        const v = validateReviewDraft(rawStr, chips, freeText, language, businessName);
        const finalDraft = v.isValid ? v.sanitizedDraft : (v.sanitizedDraft || fallbacks[i]?.text || fallbacks[0].text);
        const title = i === 0 ? 'Short & Crisp' : i === 1 ? 'Warm & Detailed' : 'Balanced & Friendly';
        return {
          id: `opt_${i + 1}`,
          title,
          text: finalDraft,
          wordCount: countWords(finalDraft)
        };
      });
      return { drafts: validatedDrafts, usedFallback: false };
    }

    if (response?.response && typeof response.response === 'object' && Array.isArray((response.response as any)?.drafts)) {
      const validatedDrafts = (response.response as any).drafts.slice(0, 3).map((text: any, i: number) => {
        const rawStr = String(text || '').trim();
        const v = validateReviewDraft(rawStr, chips, freeText, language, businessName);
        const finalDraft = v.isValid ? v.sanitizedDraft : (v.sanitizedDraft || fallbacks[i]?.text || fallbacks[0].text);
        const title = i === 0 ? 'Short & Crisp' : i === 1 ? 'Warm & Detailed' : 'Balanced & Friendly';
        return {
          id: `opt_${i + 1}`,
          title,
          text: finalDraft,
          wordCount: countWords(finalDraft)
        };
      });
      return { drafts: validatedDrafts, usedFallback: false };
    }

    let raw = '';
    if (typeof response === 'string') {
      raw = response;
    } else if (typeof response?.response === 'string') {
      raw = response.response;
    } else {
      raw = JSON.stringify(response || {});
    }

    raw = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    if (raw.includes('{') && !raw.endsWith('}')) {
      if (raw.endsWith(']')) {
        raw = raw + '}';
      } else {
        const lastBracket = raw.lastIndexOf(']');
        if (lastBracket !== -1) {
          raw = raw.substring(0, lastBracket + 1) + '}';
        } else {
          const lastQuote = raw.lastIndexOf('"');
          if (lastQuote !== -1) {
            raw = raw.substring(0, lastQuote + 1) + ']}';
          }
        }
      }
    }

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed?.drafts) && parsed.drafts.length >= 2) {
          const validatedDrafts = parsed.drafts.slice(0, 3).map((item: any, i: number) => {
            const rawText = (typeof item === 'string' ? item : (item?.review || item?.text || item?.draft || '')).trim();
            const v = validateReviewDraft(rawText, chips, freeText, language, businessName);
            const title = i === 0 ? 'Short & Crisp' : i === 1 ? 'Warm & Detailed' : 'Balanced & Friendly';
            const finalDraft = v.isValid ? v.sanitizedDraft : (v.sanitizedDraft || fallbacks[i]?.text || fallbacks[0].text);
            return {
              id: `opt_${i + 1}`,
              title,
              text: finalDraft,
              wordCount: countWords(finalDraft)
            };
          });

          return { drafts: validatedDrafts, usedFallback: false };
        }
      } catch (parseErr) {
        console.warn('Failed to parse matched JSON from AI:', parseErr);
      }
    }
    return { drafts: fallbacks, usedFallback: true, debug: { error: 'parse_or_shape_error', raw } };
  } catch (err: any) {
    console.warn('Workers AI generation failed, using 3 fallback options:', err);
    return { drafts: fallbacks, usedFallback: true, debug: { error: String(err?.message || err) } };
  }
}

export interface GenerateOwnerRepliesParams {
  businessName: string;
  customerName?: string;
  reviewText: string;
  rating?: number;
  category?: string;
  city?: string;
  brandVoice?: string;
  resolutionContact?: string;
  seed?: number;
}

export function sanitizeOwnerReply(text: string, businessName: string): string {
  if (!text) return '';
  return text
    // Replace [Your Name] (our management) or any placeholder variant with Team <BusinessName>
    .replace(/\[\s*(your\s*name|name|owner|owner's\s*name|insert\s*name|your\s*business|business\s*name|manager)\s*\]\s*(\(our\s*management\))?/gi, `Team ${businessName}`)
    // Remove standalone bracketed placeholders e.g. [xyz]
    .replace(/\[[^\]]+\]/g, '')
    // Remove trailing parenthetical "(our management)"
    .replace(/\s*\(our\s*management\)/gi, '')
    // Clean up excessive blank lines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getOwnerReplyFallbacks(
  businessName: string,
  customerName?: string,
  reviewText?: string,
  rating = 5,
  category?: string,
  city?: string,
  resolutionContact?: string,
  seed?: number
): { warm: string; professional: string; concise: string } {
  const cName = customerName && customerName.trim() ? customerName.trim() : 'Valued Customer';
  const locInfo = city ? ` (${city})` : '';
  const s = seed ? Math.abs(seed) : Math.floor(Math.random() * 1000);
  const isNegative =
    (typeof rating === 'number' && rating > 0 && rating <= 3) ||
    /bad|worst|poor|terrible|rude|horrible|waste|scam|cheat|disappoint|pathetic|delay|unprofessional|slow/i.test(reviewText || '');
  const contactText = resolutionContact && resolutionContact !== 'our management'
    ? ` directly at ${resolutionContact}`
    : '';

  if (isNegative) {
    const warmNeg = [
      `Dear ${cName},\n\nThank you for bringing this to our attention. We are genuinely sorry to hear that your experience with ${businessName}${locInfo} didn't meet your expectations. Your satisfaction matters deeply to us, and we would love the opportunity to understand what happened and make things right. Please connect with our management team${contactText}.\n\nSincerely,\nTeam ${businessName}`,
      `Hi ${cName},\n\nWe appreciate your honest feedback, though we are heartbroken to hear that your visit fell short. At ${businessName}, we hold ourselves to high standards and apologize for the disappointment. We'd appreciate the chance to speak with you${contactText} so we can resolve this personally.\n\nWarm regards,\nManagement, ${businessName}`
    ];
    const profNeg = [
      `Dear ${cName},\n\nThank you for sharing your feedback. At ${businessName}${locInfo}, we hold customer satisfaction as our highest priority, and we regret that your recent experience was unsatisfactory. We take your comments seriously and invite you to contact us${contactText} so we can investigate and properly address your concerns.\n\nRespectfully,\nTeam ${businessName}`,
      `Hello ${cName},\n\nWe acknowledge your review regarding ${businessName}. We apologize for not meeting your expectations on this occasion. Our team is committed to continuous improvement, and we would welcome the opportunity to discuss this further with you${contactText}.\n\nSincerely,\nManagement, ${businessName}`
    ];
    const conciseNeg = [
      `Dear ${cName}, we sincerely apologize for falling short during your visit. Please reach out to us${contactText} so our team can personally assist and make this right.\n\n— Team ${businessName}`,
      `Hi ${cName}, we are truly sorry your experience wasn't up to mark. Please contact us${contactText} so we can look into this immediately.\n\n— Team ${businessName}`
    ];
    return {
      warm: warmNeg[s % warmNeg.length],
      professional: profNeg[s % profNeg.length],
      concise: conciseNeg[s % conciseNeg.length]
    };
  }

  // Positive / neutral reviews - 4 distinct variations per tone
  const warmVariations = [
    `Hi ${cName},\n\nYour wonderful review truly made our day! Thank you so much for choosing ${businessName}${locInfo} and sharing such kind words. We are thrilled to know our team delivered such a positive experience. We look forward to welcoming you back soon!\n\nWarm regards,\nTeam ${businessName}`,
    `Dear ${cName},\n\nThank you so much for taking the time to share this incredible review! Having you visit ${businessName}${locInfo} was an absolute pleasure, and knowing our commitment to excellence resonated with you means the world to our team. See you again soon!\n\nWith gratitude,\nThe ${businessName} Team`,
    `Hello ${cName}!\n\nHuge thanks from everyone at ${businessName}${locInfo} for the stellar feedback! We work hard to ensure every customer receives top-tier service, and reviews like yours inspire us even more. We can't wait to serve you again!\n\nBest wishes,\nTeam ${businessName}`,
    `Hi ${cName},\n\nThank you for the wonderful 5-star review! Our entire team at ${businessName} is overjoyed to hear your feedback. Customer happiness is always our top priority, and we truly appreciate your trust and recommendation!\n\nWarmly,\nTeam ${businessName}`
  ];

  const profVariations = [
    `Dear ${cName},\n\nThank you for sharing your thoughtful review of ${businessName}${locInfo}. We take immense pride in upholding the highest standards of service, and we are delighted that our team met your expectations. We look forward to continuing to serve you.\n\nSincerely,\nTeam ${businessName}`,
    `Hello ${cName},\n\nThank you for reviewing ${businessName}${locInfo}. Your feedback is invaluable to us, and we are pleased that you had a seamless, professional experience. Rest assured, our dedication to exceptional quality remains our highest commitment.\n\nBest regards,\nThe ${businessName} Management Team`,
    `Dear ${cName},\n\nWe sincerely appreciate you taking the time to review your experience with ${businessName}. Delivering reliable, high-grade results is at the core of everything we do, and we are honored by your trust and patronage.\n\nKind regards,\nTeam ${businessName}`,
    `Greetings ${cName},\n\nThank you for your review. We are delighted that ${businessName} delivered the level of professionalism and quality you deserve. We appreciate your valuable partnership and look forward to assisting you again in the future.\n\nRespectfully,\nTeam ${businessName}`
  ];

  const conciseVariations = [
    `Hi ${cName}, thank you for the fantastic review of ${businessName}! We truly appreciate your support and look forward to serving you again.\n\n— Team ${businessName}`,
    `Thanks so much for the 5 stars, ${cName}! Really glad you had a great experience with ${businessName}. See you next time!\n\n— Team ${businessName}`,
    `Hi ${cName}, huge thanks for your kind words! We're thrilled you had a top-notch experience at ${businessName}.\n\n— The ${businessName} Team`,
    `Thank you ${cName}! Your support of ${businessName} means a lot to our team. Looking forward to your next visit!\n\n— Team ${businessName}`
  ];

  return {
    warm: warmVariations[s % warmVariations.length],
    professional: profVariations[s % profVariations.length],
    concise: conciseVariations[s % conciseVariations.length]
  };
}

export async function generateOwnerReplies(
  aiBinding: any,
  params: GenerateOwnerRepliesParams
) {
  const { businessName, customerName, reviewText, rating, category, city, brandVoice, resolutionContact, seed } = params;
  const fallbacks = getOwnerReplyFallbacks(businessName, customerName, reviewText, rating, category, city, resolutionContact, seed);

  if (!aiBinding) {
    return fallbacks;
  }

  const locInfo = city ? ` (${city})` : '';
  const ownerReplyAngles = [
    'Express vibrant gratitude, specifically echoing the customer\'s favorite aspects with heartfelt appreciation.',
    'Emphasize our team\'s dedication to high quality, punctuality, and ongoing customer happiness.',
    'Highlight our local commitment and passion for delivering standout results for every client.',
    'Celebrate their feedback as a morale boost for the entire staff, warmly inviting them back soon.',
    'Provide a polished, confident executive response affirming our long-term commitment to client success.'
  ];
  const chosenAngle = ownerReplyAngles[(seed ? Math.abs(seed) : Math.floor(Math.random() * 1000)) % ownerReplyAngles.length];

  const isNegative =
    (typeof rating === 'number' && rating > 0 && rating <= 3) ||
    /bad|worst|poor|terrible|rude|horrible|waste|scam|cheat|disappoint|pathetic|delay|unprofessional|slow/i.test(reviewText || '');

  const prompt = `You are the owner of "${businessName}"${locInfo}${category ? ` (${category})` : ''}.
TASK: Generate THREE COMPLETELY DISTINCT, FRESH, AUTHENTIC review reply options for this Google review:
CUSTOMER REVIEW DETAILS:
- Review text: "${reviewText}"
- Customer name: "${customerName || 'Customer'}"
- Rating: ${rating ? `${rating} stars` : (isNegative ? '1 star' : '5 stars')}
${resolutionContact && resolutionContact !== 'our management' ? `- Direct resolution contact: "${resolutionContact}"` : ''}
- Reply creative angle: ${chosenAngle}
- Variation jitter seed: #${seed || Math.floor(Math.random() * 1000000)}

CORE DIRECTIVE (MANDATORY):
1. CUSTOMIZED TO THE REVIEW, RATING, AND REVIEWER:
   - Greet the reviewer directly by their name (e.g., "${customerName ? customerName.split(' ')[0] : 'Valued Customer'}").
   - Explicitly reflect and mention the specific details or experiences written in their review ("${reviewText.slice(0, 140)}...").
2. TONE BASED ON RATING & SENTIMENT:
   - NEGATIVE REVIEWS (Rating 1-3 stars or complaints/criticism): Reply in a genuinely APOLOGETIC, humble, polite, and reassuring tone. Take full accountability without arguing, making excuses, or shifting blame. Apologize sincerely for their disappointment and invite them to connect directly via ${resolutionContact || 'our management team'} so you can investigate and make it right.
   - POSITIVE REVIEWS (Rating 4-5 stars or compliments): Reply warmly, enthusiastically, and gratefully. Thank them specifically for their kind feedback and patronage, and welcome them back soon.

OUTPUT REQUIREMENTS:
Return valid JSON with exactly three keys: "warm", "professional", and "concise".

CRITICAL DIVERSITY & HUMAN QUALITY RULES:
1. Address the customer by name naturally. Vary greetings (e.g. "Hi [Name]", "Dear [Name]", "Hello [Name]").
2. Reference specific services or details mentioned in their review so it feels 100% human and personalized.
3. THREE DISTINCT STYLES:
   - "warm": Heartfelt, friendly, empathetic, community-spirited (2-3 sentences).
   - "professional": Polished, courteous, service & quality-oriented, refined tone (2-3 sentences).
   - "concise": Punchy, direct, upbeat, under 30 words.
4. STRICT CRITICAL RULE: NEVER use brackets or placeholders like "[Your Name]", "[Name]", "[Owner]", "[Business Name]", or "(our management)". Everything must be 100% complete text ready to publish immediately on Google Maps. Sign off naturally as "The ${businessName} Team" or "Team ${businessName}".
5. Never argue, never blame the customer, never reveal private details.`;

  try {
    const response = await aiBinding.run('@cf/meta/llama-3.2-3b-instruct', {
      messages: [
        { role: 'system', content: 'You are an AI assistant helping business owners reply professionally to Google reviews. Respond strictly in valid JSON.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 500,
      temperature: 0.85
    });

    const extractReplyString = (val: any, fallback: string): string => {
      let raw = fallback;
      if (typeof val === 'string') raw = val.trim();
      else if (val && typeof val === 'object') {
        if (typeof val.response === 'string') {
          const next = typeof val.next_steps === 'string' ? `\n\n${val.next_steps.trim()}` : '';
          raw = `${val.response.trim()}${next}`.trim();
        } else if (typeof val.text === 'string') raw = val.text.trim();
        else if (typeof val.reply === 'string') raw = val.reply.trim();
        else {
          const parts = Object.values(val).filter((v) => typeof v === 'string') as string[];
          if (parts.length > 0) raw = parts.join('\n\n').trim();
        }
      }
      return sanitizeOwnerReply(raw, businessName);
    };

    const text = typeof response === 'object' && typeof response?.response === 'string'
      ? response.response.trim()
      : typeof response === 'string' ? response.trim() : '';

    if (response && typeof response === 'object' && (response.warm || response.response?.warm)) {
      const src = response.warm ? response : response.response;
      return {
        warm: extractReplyString(src.warm, fallbacks.warm),
        professional: extractReplyString(src.professional, fallbacks.professional),
        concise: extractReplyString(src.concise, fallbacks.concise)
      };
    }

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        warm: extractReplyString(parsed.warm, fallbacks.warm),
        professional: extractReplyString(parsed.professional, fallbacks.professional),
        concise: extractReplyString(parsed.concise, fallbacks.concise)
      };
    }
  } catch (err) {
    console.warn('AI reply generation failed, using diverse fallbacks:', err);
  }

  return fallbacks;
}

export interface GenerateBusinessKeywordsParams {
  businessName: string;
  category?: string | null;
  city?: string | null;
  address?: string | null;
  summary?: string | null;
  types?: string[] | null;
}

export async function generateBusinessKeywords(
  aiBinding: any,
  params: GenerateBusinessKeywordsParams
): Promise<{ keywords: string[]; usedFallback: boolean }> {
  const { businessName, category, city, address, summary, types } = params;

  if (aiBinding) {
    const details: string[] = [];
    if (category) details.push(`Category: "${category}"`);
    if (types && types.length > 0) details.push(`Google Types: [${types.join(', ')}]`);
    if (summary) details.push(`Google Place Summary: "${summary}"`);
    if (city || address) details.push(`Location: "${city || ''} ${address || ''}"`);

    const systemPrompt = `You are an expert local SEO & Google Business Profile consultant in India.
Your task is to analyze the user's specific business and generate 8 to 12 authentic, high-impact review highlight keywords/chips for customer Google Reviews.
Business Name: "${businessName}"
${details.join('\n')}

RULES:
1. Generate strictly 8 to 12 short review highlight phrases (2 to 4 words each).
2. Each keyword must be something a real, satisfied customer would proudly mention about THIS specific business type (e.g. food taste, cleanliness, specific treatment, staff behavior, pricing, ambiance, quick delivery).
3. Do NOT make generic filler. Must be highly tailored to "${businessName}" and "${category || 'local store'}".
4. Format strictly as JSON with a "keywords" array of strings:
{"keywords": ["Highlight 1", "Highlight 2", "Highlight 3", ...]}
5. Do NOT include markdown blocks or any other explanation.`;

    const userPrompt = `Generate 8-12 tailored Google review chips for ${businessName} (${category || 'Local Business'}, ${city || 'India'})${summary ? `. Business summary: ${summary}` : ''}.`;

    try {
      const response = await aiBinding.run('@cf/meta/llama-3.2-3b-instruct', {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        max_tokens: 600,
        temperature: 0.3
      });

      if (response && typeof response === 'object' && Array.isArray((response as any)?.keywords)) {
        return {
          keywords: (response as any).keywords.slice(0, 12),
          usedFallback: false
        };
      }

      let raw = '';
      if (typeof response === 'string') {
        raw = response;
      } else if (typeof response?.response === 'string') {
        raw = response.response;
      } else {
        raw = JSON.stringify(response || {});
      }
      raw = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

      // 1. Try JSON extraction
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed?.keywords) && parsed.keywords.length > 0) {
            const cleanKeywords = parsed.keywords
              .map((k: string) => String(k).replace(/^[-*•\d.]+\s*/, '').trim())
              .filter((k: string) => k.length > 1 && k.length < 40)
              .slice(0, 12);
            if (cleanKeywords.length >= 4) {
              return { keywords: cleanKeywords, usedFallback: false };
            }
          }
        } catch {}
      }

      // 2. Try line-by-line bullet points / numbered lists if JSON didn't parse
      const lineMatches = raw
        .split('\n')
        .map((line) => line.replace(/^[-*•\d.)\]]+\s*/, '').trim())
        .filter((line) => line.length > 2 && line.length < 40 && !line.startsWith('{') && !line.startsWith('}'));

      if (lineMatches.length >= 4) {
        return { keywords: lineMatches.slice(0, 10), usedFallback: false };
      }
    } catch (err) {
      console.warn('AI keyword suggestion failed, falling back to specialized industry profiles:', err);
    }
  }

  // Specialized industry & business information profile mapping (100% tailored to actual business)
  const dynamicKeywords: string[] = [];
  const textContext = `${businessName} ${category || ''} ${(types || []).join(' ')} ${summary || ''} ${city || ''} ${address || ''}`.toLowerCase();

  if (
    textContext.includes('marketing') ||
    textContext.includes('agency') ||
    textContext.includes('seo') ||
    textContext.includes('digital') ||
    textContext.includes('advertising') ||
    textContext.includes('media') ||
    textContext.includes('upmark')
  ) {
    dynamicKeywords.push(
      'Creative Marketing Strategy',
      'Impressive SEO Growth',
      'Prompt & Quick Response',
      'Clear ROI & Results',
      'Professional & Dedicated Team',
      'Transparent Reporting',
      'High Quality Campaigns',
      'Great Value for Money'
    );
  } else if (
    textContext.includes('software') ||
    textContext.includes(' tech') ||
    textContext.includes('web') ||
    textContext.includes('developer') ||
    textContext.includes('application') ||
    category === 'it' ||
    category === 'software'
  ) {
    dynamicKeywords.push(
      'Expert Technical Support',
      'Fast Bug Resolution',
      'Custom Feature Development',
      'Clean UI/UX Design',
      'Smooth Implementation',
      'Reliable & Secure System',
      'Professional Guidance'
    );
  } else if (
    textContext.includes('sweet') ||
    textContext.includes('bakery') ||
    textContext.includes('cake') ||
    textContext.includes('mithai') ||
    textContext.includes('dairy') ||
    textContext.includes('farsan')
  ) {
    dynamicKeywords.push(
      'Fresh & Authentic Taste',
      'Pure Desi Ghee Preparation',
      'Clean & Hygienic Counter',
      'Neat Packaging',
      'Polite & Quick Staff',
      'Delicious Sweets',
      'High Quality Ingredients'
    );
  } else if (
    textContext.includes('dental') ||
    textContext.includes('clinic') ||
    textContext.includes('hospital') ||
    textContext.includes('doctor') ||
    textContext.includes('physio') ||
    textContext.includes('health') ||
    textContext.includes('pharma')
  ) {
    dynamicKeywords.push(
      'Painless & Gentle Treatment',
      'Experienced & Caring Doctor',
      'Minimal Wait Time',
      'Clean & Sanitized Clinic',
      'Helpful & Polite Staff',
      'Accurate Diagnosis',
      'Clear Medical Advice'
    );
  } else if (
    textContext.includes('cafe') ||
    textContext.includes('restaurant') ||
    textContext.includes('food') ||
    textContext.includes('dining') ||
    textContext.includes('kitchen') ||
    textContext.includes('hotel') ||
    textContext.includes('dhaba')
  ) {
    dynamicKeywords.push(
      'Delicious & Fresh Food',
      'Cozy & Pleasant Ambiance',
      'Fast & Attentive Service',
      'Clean & Hygienic Seating',
      'Courteous & Polite Staff',
      'Great Food Quality',
      'Pocket-Friendly Prices'
    );
  } else if (
    textContext.includes('salon') ||
    textContext.includes('spa') ||
    textContext.includes('beauty') ||
    textContext.includes('parlour') ||
    textContext.includes('hair') ||
    textContext.includes('makeup')
  ) {
    dynamicKeywords.push(
      'Skilled & Polite Stylist',
      'Hygienic & Clean Tools',
      'Relaxing Ambiance',
      'Punctual Appointment',
      'Trendy Hair Styling',
      'Great Skin & Hair Care',
      'Premium Quality Products'
    );
  } else if (
    textContext.includes('jewel') ||
    textContext.includes('gold') ||
    textContext.includes('diamond') ||
    textContext.includes('silver')
  ) {
    dynamicKeywords.push(
      '100% Certified Hallmarked',
      'Unique & Modern Designs',
      'Transparent Making Charges',
      'Helpful & Courteous Staff',
      'Honest & Trustworthy Dealing',
      'Exceptional Shopping Experience'
    );
  } else if (
    textContext.includes('saree') ||
    textContext.includes('cloth') ||
    textContext.includes('boutique') ||
    textContext.includes('fashion') ||
    textContext.includes('tailor') ||
    textContext.includes('garment')
  ) {
    dynamicKeywords.push(
      'Wide Variety & Latest Collection',
      'Perfect Fitting & Stitching',
      'Premium Fabric Quality',
      'Affordable & Fair Prices',
      'Friendly & Patient Staff',
      'Great Bridal & Party Wear'
    );
  } else if (
    textContext.includes('gym') ||
    textContext.includes('fitness') ||
    textContext.includes('workout') ||
    textContext.includes('trainer') ||
    textContext.includes('yoga')
  ) {
    dynamicKeywords.push(
      'Modern & Maintained Equipment',
      'Supportive & Certified Trainers',
      'Energetic & Positive Vibe',
      'Clean & Hygienic Gym',
      'Customized Workout Guidance',
      'Friendly Community'
    );
  } else if (
    textContext.includes('education') ||
    textContext.includes('class') ||
    textContext.includes('tuition') ||
    textContext.includes('coaching') ||
    textContext.includes('school') ||
    textContext.includes('academy')
  ) {
    dynamicKeywords.push(
      'Clear Concept Explanation',
      'Personal Attention to Students',
      'Exam-Oriented Preparation',
      'Dedicated & Friendly Teachers',
      'Quality Study Material',
      'Regular Doubt Clearing'
    );
  } else if (
    textContext.includes('car') ||
    textContext.includes('auto') ||
    textContext.includes('garage') ||
    textContext.includes('mechanic') ||
    textContext.includes('vehicle') ||
    textContext.includes('motor')
  ) {
    dynamicKeywords.push(
      'Quick & Professional Car Service',
      'Genuine Spare Parts Used',
      'Transparent Cost Estimate',
      'Experienced Mechanics',
      'Clean Car Delivery on Time',
      'Reliable & Honest Advice'
    );
  } else if (
    textContext.includes('ca') ||
    textContext.includes('tax') ||
    textContext.includes('accountant') ||
    textContext.includes('legal') ||
    textContext.includes('lawyer') ||
    textContext.includes('advocate')
  ) {
    dynamicKeywords.push(
      'Accurate & Timely Tax Filing',
      'Clear Financial Guidance',
      'Fast Documentation Handling',
      'Trustworthy & Honest Advice',
      'Prompt Query Resolution',
      'Professional Compliance'
    );
  } else if (
    textContext.includes('photo') ||
    textContext.includes('studio') ||
    textContext.includes('shoot') ||
    textContext.includes('wedding') ||
    textContext.includes('video')
  ) {
    dynamicKeywords.push(
      'Stunning & Creative Photography',
      'Natural Lighting & Poses',
      'Punctual Photo & Video Delivery',
      'Friendly & Patient Photographer',
      'Cinematic Video Quality',
      'High Resolution Album Prints'
    );
  } else {
    dynamicKeywords.push(
      `Excellent Service at ${businessName}`,
      'Polite & Helpful Staff',
      'Fair & Honest Dealing',
      'Prompt Customer Support',
      'Clean & Professional Setup',
      'Highly Recommended'
    );
  }

  return { keywords: dynamicKeywords, usedFallback: true };
}

// ====================================================================
// AI-POWERED LOCAL SEO KEYWORD SUGGESTION ENGINE (Google Places New)
// ====================================================================

export interface LocalSeoKeywordSuggestion {
  keyword: string;
  type: 'local_seo' | 'product_service' | 'experience_topic';
  reason: string;
  source: 'place_data' | 'verified_business_data' | 'available_review_themes' | 'inference';
  confidence: 'high' | 'medium' | 'low';
}

export interface LocalSeoAnalysisOutput {
  businessName: string;
  businessCategory: string;
  location: string;
  keywordSuggestions: LocalSeoKeywordSuggestion[];
  customerQuestions: string[];
}

export interface LocalSeoAnalysisInput {
  businessName: string;
  category?: string | null;
  locality?: string | null;
  city?: string | null;
  address?: string | null;
  types?: string[] | null;
  summary?: string | null;
  websiteUri?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  reviews?: Array<{ text: string; rating?: number }> | null;
}

/**
 * Extracts locality / neighborhood and city from Google Places formatted address
 */
export function extractLocalityAndCity(
  address?: string | null,
  fallbackCity?: string | null
): { locality: string; city: string } {
  if (!address || typeof address !== 'string') {
    return { locality: '', city: fallbackCity || '' };
  }

  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  let city = fallbackCity || '';
  let locality = '';

  const stateRegex = /^(gujarat|maharashtra|rajasthan|delhi|karnataka|tamil nadu|uttar pradesh|madhya pradesh|punjab|haryana|kerala|west bengal|telangana|andhra pradesh|goa|bihar)$/i;

  for (let i = parts.length - 1; i >= 0; i--) {
    let part = parts[i];
    if (/india/i.test(part)) continue;
    if (/^\d{6}$/.test(part) || /\b\d{6}\b/.test(part)) {
      part = part.replace(/\b\d{6}\b/g, '').trim();
    }
    if (!part || stateRegex.test(part)) continue;

    if (!city) {
      city = part;
      continue;
    }
    if (!locality && part.toLowerCase() !== city.toLowerCase()) {
      locality = part;
      break;
    }
  }

  return {
    locality: locality || '',
    city: city || fallbackCity || 'India'
  };
}

/**
 * Deduplicate keyword suggestions case-insensitively
 */
export function deduplicateKeywordSuggestions(
  suggestions: LocalSeoKeywordSuggestion[]
): LocalSeoKeywordSuggestion[] {
  const seen = new Set<string>();
  const result: LocalSeoKeywordSuggestion[] = [];

  for (const s of suggestions) {
    if (!s || !s.keyword || typeof s.keyword !== 'string') continue;
    const norm = s.keyword.toLowerCase().trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push({
      ...s,
      keyword: s.keyword.trim()
    });
  }

  return result;
}

/**
 * Deterministic local SEO keyword fallback generator tailored to verified business signals
 */
export function buildDeterministicLocalSeoFallback(
  input: LocalSeoAnalysisInput
): LocalSeoAnalysisOutput {
  const { businessName, category, types, address, summary, reviews } = input;
  const { locality, city } = extractLocalityAndCity(address, input.city);

  const locString = locality && city && locality !== city
    ? `${locality}, ${city}`
    : locality || city || 'Local Area';

  const contextStr = `${businessName} ${category || ''} ${(types || []).join(' ')} ${summary || ''} ${address || ''}`.toLowerCase();

  const suggestions: LocalSeoKeywordSuggestion[] = [];

  // Determine detected category display name (prioritizing user-inputted category)
  const catLower = (category || '').toLowerCase().trim();
  let detectedCategory = category || 'Local Business';

  if (catLower.includes('electronic') || catLower.includes('gadget') || catLower.includes('mobile') || contextStr.includes('croma')) {
    detectedCategory = 'Electronics Store';
  } else if (catLower.includes('dental') || catLower.includes('clinic') || catLower.includes('dentist')) {
    detectedCategory = 'Dental Clinic';
  } else if (catLower.includes('sweet') || catLower.includes('bakery') || catLower.includes('cake') || catLower.includes('mithai')) {
    detectedCategory = 'Sweets & Bakery';
  } else if (catLower.includes('restaurant') || catLower.includes('cafe') || catLower.includes('food') || catLower.includes('dining')) {
    detectedCategory = 'Restaurant & Cafe';
  } else if (catLower.includes('salon') || catLower.includes('spa') || catLower.includes('beauty') || catLower.includes('parlour')) {
    detectedCategory = 'Salon & Spa';
  } else if (catLower.includes('marketing') || catLower.includes('agency') || catLower.includes('seo') || catLower.includes('digital') || contextStr.includes('upmark')) {
    detectedCategory = 'Digital Marketing Agency';
  } else if (catLower.includes('garage') || catLower.includes('car') || catLower.includes('auto') || catLower.includes('repair')) {
    detectedCategory = 'Automobile Service';
  } else if (catLower.includes('coaching') || catLower.includes('classes') || catLower.includes('education') || catLower.includes('tuition')) {
    detectedCategory = 'Education & Coaching';
  } else if (catLower.includes('jewel') || catLower.includes('gold') || catLower.includes('diamond')) {
    detectedCategory = 'Jewellery Showroom';
  } else if (catLower.includes('gym') || catLower.includes('fitness')) {
    detectedCategory = 'Gym & Fitness Center';
  } else if (catLower.includes('tax') || catLower.includes('legal') || catLower.includes('accountant') || catLower.includes('ca')) {
    detectedCategory = 'CA & Legal Services';
  } else if (catLower.includes('hospital') || catLower.includes('healthcare') || catLower.includes('doctor')) {
    detectedCategory = 'Healthcare & Hospital';
  } else if (category && category !== 'services' && category !== 'Local Business') {
    detectedCategory = category;
  } else if (contextStr.includes('dental') || contextStr.includes('clinic')) {
    detectedCategory = 'Dental Clinic';
  } else if (contextStr.includes('sweet') || contextStr.includes('bakery')) {
    detectedCategory = 'Sweets & Bakery';
  } else if (contextStr.includes('restaurant') || contextStr.includes('cafe')) {
    detectedCategory = 'Restaurant & Cafe';
  } else if (contextStr.includes('salon') || contextStr.includes('spa')) {
    detectedCategory = 'Salon & Spa';
  } else if (contextStr.includes('marketing') || contextStr.includes('agency') || contextStr.includes('seo')) {
    detectedCategory = 'Digital Marketing Agency';
  }

  const categoryLower = detectedCategory.toLowerCase();

  // 1. LOCAL SEO SEARCHES (Location-based high-intent queries)
  if (locality && city && locality.toLowerCase() !== city.toLowerCase()) {
    suggestions.push({
      keyword: `${categoryLower} in ${locality}`,
      type: 'local_seo',
      reason: `Primary local pack query for nearby customers searching in ${locality}.`,
      source: 'place_data',
      confidence: 'high'
    });
    suggestions.push({
      keyword: `${categoryLower} in ${locality} ${city}`,
      type: 'local_seo',
      reason: `High intent geo-qualified discovery query for ${city} residents.`,
      source: 'place_data',
      confidence: 'high'
    });
    suggestions.push({
      keyword: `${businessName} ${locality} ${city}`,
      type: 'local_seo',
      reason: `Brand + location exact match query for directions and store hours.`,
      source: 'verified_business_data',
      confidence: 'high'
    });
  } else {
    suggestions.push({
      keyword: `${categoryLower} in ${city || 'my area'}`,
      type: 'local_seo',
      reason: `Primary city-wide local discovery phrase for ${city}.`,
      source: 'place_data',
      confidence: 'high'
    });
    suggestions.push({
      keyword: `best ${categoryLower} near me`,
      type: 'local_seo',
      reason: `High-frequency "near me" mobile search query with immediate buyer intent.`,
      source: 'inference',
      confidence: 'high'
    });
    suggestions.push({
      keyword: `${businessName} ${city}`,
      type: 'local_seo',
      reason: `Direct brand navigational query for customers searching for this specific business.`,
      source: 'verified_business_data',
      confidence: 'high'
    });
  }

  // 2. PRODUCTS & SERVICES (Verified or inferred from industry category)
  if (detectedCategory === 'Electronics Store') {
    suggestions.push(
      { keyword: 'mobile phones', type: 'product_service', reason: 'High-volume consumer category for electronics retailers.', source: 'place_data', confidence: 'high' },
      { keyword: 'laptops', type: 'product_service', reason: 'Core product category with frequent in-store inquiries.', source: 'inference', confidence: 'medium' },
      { keyword: 'televisions', type: 'product_service', reason: 'Major home entertainment department.', source: 'inference', confidence: 'medium' },
      { keyword: 'home appliances', type: 'product_service', reason: 'Essential large appliance category.', source: 'inference', confidence: 'medium' },
      { keyword: 'smart watches & accessories', type: 'product_service', reason: 'High-attachment gadget category.', source: 'inference', confidence: 'medium' }
    );
  } else if (detectedCategory === 'Dental Clinic') {
    suggestions.push(
      { keyword: 'root canal treatment', type: 'product_service', reason: 'High-search clinical dental procedure.', source: 'inference', confidence: 'high' },
      { keyword: 'teeth whitening', type: 'product_service', reason: 'Popular cosmetic dental service.', source: 'inference', confidence: 'medium' },
      { keyword: 'dental implants', type: 'product_service', reason: 'High-value restorative treatment.', source: 'inference', confidence: 'medium' },
      { keyword: 'routine dental checkup', type: 'product_service', reason: 'Standard recurring preventive service.', source: 'place_data', confidence: 'high' }
    );
  } else if (detectedCategory === 'Sweets & Bakery') {
    suggestions.push(
      { keyword: 'pure desi ghee sweets', type: 'product_service', reason: 'Top quality signal for Indian sweet customers.', source: 'inference', confidence: 'high' },
      { keyword: 'kaju katli', type: 'product_service', reason: 'Highest-demand traditional delicacy.', source: 'inference', confidence: 'high' },
      { keyword: 'custom birthday cakes', type: 'product_service', reason: 'Frequent celebration order inquiry.', source: 'inference', confidence: 'medium' },
      { keyword: 'fresh traditional farsan', type: 'product_service', reason: 'Daily high-velocity snack item.', source: 'place_data', confidence: 'high' }
    );
  } else if (detectedCategory === 'Restaurant & Cafe') {
    suggestions.push(
      { keyword: 'delicious multicuisine dining', type: 'product_service', reason: 'Primary food experience offering.', source: 'place_data', confidence: 'high' },
      { keyword: 'special lunch thali', type: 'product_service', reason: 'Popular daytime meal choice.', source: 'inference', confidence: 'medium' },
      { keyword: 'fresh brewed coffee', type: 'product_service', reason: 'Core cafe beverage draw.', source: 'inference', confidence: 'medium' },
      { keyword: 'takeaway & fast delivery', type: 'product_service', reason: 'Essential modern dining convenience.', source: 'inference', confidence: 'medium' }
    );
  } else if (detectedCategory === 'Salon & Spa') {
    suggestions.push(
      { keyword: 'hair styling & haircut', type: 'product_service', reason: 'Core grooming service.', source: 'place_data', confidence: 'high' },
      { keyword: 'keratin hair treatment', type: 'product_service', reason: 'High-ticket salon treatment.', source: 'inference', confidence: 'medium' },
      { keyword: 'bridal makeup', type: 'product_service', reason: 'Peak festival and wedding demand service.', source: 'inference', confidence: 'medium' },
      { keyword: 'skin facial & spa', type: 'product_service', reason: 'Standard wellness offering.', source: 'inference', confidence: 'medium' }
    );
  } else if (detectedCategory === 'Digital Marketing Agency') {
    suggestions.push(
      { keyword: 'creative marketing strategy', type: 'product_service', reason: 'Core strategic business offering.', source: 'verified_business_data', confidence: 'high' },
      { keyword: 'SEO ranking growth', type: 'product_service', reason: 'High-intent client search objective.', source: 'verified_business_data', confidence: 'high' },
      { keyword: 'social media management', type: 'product_service', reason: 'Continuous retainer service.', source: 'inference', confidence: 'medium' },
      { keyword: 'Google ads & paid campaigns', type: 'product_service', reason: 'Direct performance marketing service.', source: 'inference', confidence: 'medium' }
    );
  } else if (detectedCategory === 'Automobile Service') {
    suggestions.push(
      { keyword: 'periodic car service', type: 'product_service', reason: 'Core vehicle scheduled maintenance.', source: 'place_data', confidence: 'high' },
      { keyword: 'wheel alignment & balancing', type: 'product_service', reason: 'High-frequency garage service.', source: 'inference', confidence: 'high' },
      { keyword: 'engine diagnosis & tune-up', type: 'product_service', reason: 'Essential mechanical health check.', source: 'inference', confidence: 'medium' },
      { keyword: 'genuine spare parts', type: 'product_service', reason: 'Major customer trust factor.', source: 'inference', confidence: 'high' }
    );
  } else if (detectedCategory === 'Education & Coaching') {
    suggestions.push(
      { keyword: 'concept clarity & doubts', type: 'product_service', reason: 'Core academic coaching outcome.', source: 'place_data', confidence: 'high' },
      { keyword: 'exam-oriented preparation', type: 'product_service', reason: 'Key differentiator for competitive tests.', source: 'inference', confidence: 'high' },
      { keyword: 'quality study material', type: 'product_service', reason: 'Valuable student learning resource.', source: 'inference', confidence: 'medium' },
      { keyword: 'experienced faculty guidance', type: 'product_service', reason: 'Primary trust driver for parents and students.', source: 'inference', confidence: 'high' }
    );
  } else if (detectedCategory === 'Jewellery Showroom') {
    suggestions.push(
      { keyword: 'hallmarked gold jewellery', type: 'product_service', reason: 'Essential purity benchmark for gold buyers.', source: 'place_data', confidence: 'high' },
      { keyword: 'certified diamond jewellery', type: 'product_service', reason: 'High-intent fine jewellery offering.', source: 'inference', confidence: 'high' },
      { keyword: 'custom bridal jewellery designs', type: 'product_service', reason: 'Major wedding season demand category.', source: 'inference', confidence: 'medium' },
      { keyword: 'transparent gold rate & making charges', type: 'product_service', reason: 'Key purchase consideration for buyers.', source: 'inference', confidence: 'high' }
    );
  } else if (detectedCategory === 'Gym & Fitness Center') {
    suggestions.push(
      { keyword: 'personal fitness training', type: 'product_service', reason: 'High-value fitness membership service.', source: 'place_data', confidence: 'high' },
      { keyword: 'modern gym equipment & weights', type: 'product_service', reason: 'Primary facility attraction.', source: 'inference', confidence: 'high' },
      { keyword: 'weight loss & muscle building programs', type: 'product_service', reason: 'Most common workout goals.', source: 'inference', confidence: 'medium' },
      { keyword: 'certified trainers & workout plans', type: 'product_service', reason: 'Crucial guidance factor for gym-goers.', source: 'inference', confidence: 'high' }
    );
  } else if (detectedCategory === 'CA & Legal Services') {
    suggestions.push(
      { keyword: 'income tax return (ITR) filing', type: 'product_service', reason: 'Annual recurring financial compliance service.', source: 'place_data', confidence: 'high' },
      { keyword: 'GST registration & monthly returns', type: 'product_service', reason: 'Essential ongoing business service.', source: 'inference', confidence: 'high' },
      { keyword: 'company incorporation & compliance', type: 'product_service', reason: 'High-intent startup and corporate advisory.', source: 'inference', confidence: 'medium' },
      { keyword: 'auditing & tax planning', type: 'product_service', reason: 'Core professional accounting service.', source: 'inference', confidence: 'high' }
    );
  } else if (detectedCategory === 'Healthcare & Hospital') {
    suggestions.push(
      { keyword: 'specialist doctor consultation', type: 'product_service', reason: 'Primary patient care offering.', source: 'place_data', confidence: 'high' },
      { keyword: 'pathology lab & diagnostics', type: 'product_service', reason: 'Essential clinical testing service.', source: 'inference', confidence: 'high' },
      { keyword: 'emergency medical care', type: 'product_service', reason: '24/7 urgent healthcare reassurance.', source: 'inference', confidence: 'medium' },
      { keyword: 'caring nursing & patient support', type: 'product_service', reason: 'Key customer satisfaction driver.', source: 'inference', confidence: 'high' }
    );
  } else {
    suggestions.push(
      { keyword: `${categoryLower} services`, type: 'product_service', reason: `Core professional offering for ${detectedCategory}.`, source: 'place_data', confidence: 'high' },
      { keyword: 'custom solutions', type: 'product_service', reason: 'Tailored client requests.', source: 'inference', confidence: 'medium' },
      { keyword: 'quality consultation', type: 'product_service', reason: 'Professional advisory offering.', source: 'inference', confidence: 'medium' }
    );
  }

  // 3. CUSTOMER EXPERIENCE TOPICS (Verified from reviews or proven sentiment signals)
  let reviewThemesFound = false;
  if (reviews && Array.isArray(reviews) && reviews.length > 0) {
    const combinedReviewText = reviews.map((r) => r.text || '').join(' ').toLowerCase();

    if (combinedReviewText.includes('staff') || combinedReviewText.includes('helpful') || combinedReviewText.includes('polite')) {
      suggestions.push({
        keyword: 'staff helpfulness',
        type: 'experience_topic',
        reason: 'Repeatedly praised by customers in Google Maps reviews.',
        source: 'available_review_themes',
        confidence: 'high'
      });
      reviewThemesFound = true;
    }
    if (combinedReviewText.includes('clean') || combinedReviewText.includes('hygien')) {
      suggestions.push({
        keyword: 'store cleanliness & hygiene',
        type: 'experience_topic',
        reason: 'Highlighted by visitors as an important comfort factor.',
        source: 'available_review_themes',
        confidence: 'high'
      });
      reviewThemesFound = true;
    }
    if (combinedReviewText.includes('price') || combinedReviewText.includes('worth') || combinedReviewText.includes('rate')) {
      suggestions.push({
        keyword: 'value for money',
        type: 'experience_topic',
        reason: 'Verified theme in customer sentiment regarding pricing fairness.',
        source: 'available_review_themes',
        confidence: 'high'
      });
      reviewThemesFound = true;
    }
    if (combinedReviewText.includes('demo') || combinedReviewText.includes('explain') || combinedReviewText.includes('guid')) {
      suggestions.push({
        keyword: 'product demonstration & guidance',
        type: 'experience_topic',
        reason: 'Validated in customer reviews for attentive in-store walkthroughs.',
        source: 'available_review_themes',
        confidence: 'high'
      });
      reviewThemesFound = true;
    }
  }

  // Fallback experience topics if review snippets are sparse or not permitted
  if (!reviewThemesFound) {
    suggestions.push(
      { keyword: 'staff helpfulness', type: 'experience_topic', reason: 'Critical sentiment factor directly driving 5-star ratings.', source: 'inference', confidence: 'high' },
      { keyword: 'product demonstration', type: 'experience_topic', reason: 'Builds customer confidence and post-purchase satisfaction.', source: 'inference', confidence: 'medium' },
      { keyword: 'billing experience', type: 'experience_topic', reason: 'Smooth, swift checkout creates positive lasting impression.', source: 'inference', confidence: 'medium' },
      { keyword: 'shopping experience', type: 'experience_topic', reason: 'Comprehensive measure of visitor satisfaction.', source: 'inference', confidence: 'high' }
    );
  }

  const deduplicated = deduplicateKeywordSuggestions(suggestions);

  return {
    businessName,
    businessCategory: detectedCategory,
    location: locString,
    keywordSuggestions: deduplicated.slice(0, 15),
    customerQuestions: [
      'What product or service did you use or explore today?',
      'How was your in-person experience with our staff, service, and guidance?'
    ]
  };
}

/**
 * Main AI-Powered Local SEO Keyword Suggestion Engine
 */
export async function generateLocalSeoKeywords(
  aiBinding: any,
  input: LocalSeoAnalysisInput
): Promise<LocalSeoAnalysisOutput> {
  const fallback = buildDeterministicLocalSeoFallback(input);

  if (!aiBinding) {
    return fallback;
  }

  const { locality, city } = extractLocalityAndCity(input.address, input.city);
  const locationDesc = locality && city && locality !== city
    ? `${locality}, ${city}`
    : locality || city || 'India';

  const reviewSnippets = (input.reviews || [])
    .slice(0, 5)
    .map((r, i) => `Review ${i + 1} (${r.rating || 5}★): "${r.text.substring(0, 200)}"`)
    .join('\n');

  const systemPrompt = `You are a Senior Digital Marketer, Local SEO Expert, Google Business Profile Specialist, and AI Engineer.
Your task is to analyze real business data retrieved from Google Places API (New) and generate an explainable, category-specific, location-specific Local SEO keyword report.

RULES:
1. Generate strictly between 8 and 15 tailored suggestions.
2. Every suggestion MUST have:
   - "keyword": 2 to 4 words search phrase.
   - "type": strictly "local_seo" | "product_service" | "experience_topic".
     * "local_seo": Location-based local search phrases (e.g. "[category] in [locality]", "[businessName] [locality] [city]").
     * "product_service": Verified or strongly inferred offerings of this business. Never invent products not sold by this business.
     * "experience_topic": Customer experience themes (e.g. staff helpfulness, product demonstration, billing speed, cleanliness).
   - "reason": A 1-sentence digital marketing rationale explaining why this keyword matters for local discovery or customer sentiment.
   - "source": strictly "place_data" | "verified_business_data" | "available_review_themes" | "inference".
   - "confidence": strictly "high" | "medium" | "low".
3. Formulate 2 open-ended, policy-safe "customerQuestions" (e.g. "What product or service did you use?", "How was your overall experience?"). Never tell customers what words to include.
4. Output strictly valid JSON with this exact structure:
{
  "businessName": "${input.businessName}",
  "businessCategory": "${fallback.businessCategory}",
  "location": "${locationDesc}",
  "keywordSuggestions": [
    {
      "keyword": "string",
      "type": "local_seo",
      "reason": "string",
      "source": "place_data",
      "confidence": "high"
    }
  ],
  "customerQuestions": [
    "string",
    "string"
  ]
}
5. Do NOT include markdown blocks or any other text outside the JSON object.`;

  const userPrompt = `Analyze Google Place:
Business Name: "${input.businessName}"
Category: "${fallback.businessCategory}"
Google Types: [${(input.types || []).join(', ')}]
Address: "${input.address || ''}"
Locality: "${locality}"
City: "${city}"
${input.summary ? `Editorial Summary: "${input.summary}"` : ''}
${input.rating ? `Rating: ${input.rating}★ (${input.userRatingCount || 0} reviews)` : ''}
${reviewSnippets ? `Recent Review Snippets:\n${reviewSnippets}` : ''}

Generate the JSON report.`;

  try {
    const response = await aiBinding.run('@cf/meta/llama-3.2-3b-instruct', {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 1200,
      temperature: 0.2
    });

    let raw = '';
    if (typeof response === 'string') {
      raw = response;
    } else if (typeof response?.response === 'string') {
      raw = response.response;
    } else {
      raw = JSON.stringify(response || {});
    }

    raw = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);

      if (Array.isArray(parsed?.keywordSuggestions) && parsed.keywordSuggestions.length >= 4) {
        const validTypes = new Set(['local_seo', 'product_service', 'experience_topic']);
        const validSources = new Set(['place_data', 'verified_business_data', 'available_review_themes', 'inference']);
        const validConf = new Set(['high', 'medium', 'low']);

        const sanitizedSuggestions: LocalSeoKeywordSuggestion[] = [];

        for (const item of parsed.keywordSuggestions) {
          if (!item?.keyword || typeof item.keyword !== 'string') continue;
          const cleanKw = item.keyword.replace(/^[-*•\d.]+\s*/, '').trim();
          if (!cleanKw || cleanKw.length < 2 || cleanKw.length > 50) continue;

          sanitizedSuggestions.push({
            keyword: cleanKw,
            type: validTypes.has(item.type) ? item.type : 'local_seo',
            reason: typeof item.reason === 'string' && item.reason.length > 5 ? item.reason : `Relevant keyword for ${cleanKw}`,
            source: validSources.has(item.source) ? item.source : 'inference',
            confidence: validConf.has(item.confidence) ? item.confidence : 'medium'
          });
        }

        const deduplicated = deduplicateKeywordSuggestions(sanitizedSuggestions);

        if (deduplicated.length >= 6) {
          return {
            businessName: parsed.businessName || input.businessName,
            businessCategory: parsed.businessCategory || fallback.businessCategory,
            location: parsed.location || locationDesc,
            keywordSuggestions: deduplicated.slice(0, 15),
            customerQuestions: Array.isArray(parsed.customerQuestions) && parsed.customerQuestions.length >= 2
              ? parsed.customerQuestions
              : fallback.customerQuestions
          };
        }
      }
    }
  } catch (err) {
    console.warn('AI local SEO keyword generation failed, using tailored deterministic fallback:', err);
  }

  return fallback;
}

// ---------------------------------------------------------------------------
// AI Google Business Profile (GBP) Posts & Updates Generator
// ---------------------------------------------------------------------------

export interface GooglePostDraft {
  id: string;
  topicType: 'STANDARD' | 'EVENT' | 'OFFER';
  headline: string;
  summary: string;
  callToAction: {
    type: 'CALL' | 'BOOK' | 'ORDER' | 'LEARN_MORE' | 'SIGN_UP';
    url: string;
    label: string;
  };
  couponCode?: string | null;
  suggestedPhoto: string;
  hashtags: string[];
}

export interface GenerateGooglePostParams {
  businessName: string;
  category?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  website?: string | null;
  postType?: 'offer' | 'update' | 'festive' | 'seasonal' | string;
  customTopic?: string | null;
  tone?: 'persuasive' | 'friendly' | 'professional' | string;
  seed?: number;
  services?: string[];
  keywords?: string[];
}

function getDeterministicPostFallbacks(params: GenerateGooglePostParams): GooglePostDraft[] {
  const { businessName, category, city, address, phone, website, customTopic, keywords, services } = params;
  const loc = city || (address ? address.split(',').pop()?.trim() || 'Ahmedabad' : 'Ahmedabad');
  const cat = category || 'Digital Agency & IT Services';
  const ctaPhone = phone ? `tel:${phone.replace(/[^0-9+]/g, '')}` : (website || 'tel:+918320699679');
  const ctaWeb = website || (phone ? `tel:${phone.replace(/[^0-9+]/g, '')}` : 'https://loctimize.in');

  const now = new Date();
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = days[now.getDay()];
  const isWeekend = now.getDay() === 0 || now.getDay() === 6 || now.getDay() === 5;

  const neighborhoods = ['Navrangpura', 'SG Highway', 'Prahlad Nagar', 'Bodakdev', 'Sindhu Bhavan Road', 'C.G. Road', 'Satellite'];
  const randomSeed = Math.abs((params.seed || Date.now()) + Math.floor(Math.random() * 100000));
  const nhIndex = randomSeed % neighborhoods.length;
  
  // Extract specific landmark or micro-location from address if available
  let targetArea = neighborhoods[nhIndex];
  if (address) {
    const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 3) {
      targetArea = parts.slice(1, 3).join(', ');
    } else if (parts.length >= 2) {
      targetArea = parts[1];
    }
  }

  // Active Managed Keywords from Keyword Management
  const activeKeywords = (keywords && keywords.length > 0 ? keywords : services) || [
    'Digital Marketing Agency Ahmedabad',
    'Local SEO & Google Maps Ranking',
    'Performance Google Ads'
  ];
  const kw1 = activeKeywords[0] || cat;
  const kw2 = activeKeywords[1] || `${cat} Solutions`;
  const kw3 = activeKeywords[2] || `${loc} Services`;

  const coupons = ['UPMARK25', 'GROWTH20', 'AHMEDABAD10', 'MAPS15', 'VIP2026', 'SCALE30', 'SAVE20NOW'];
  const couponCode = coupons[randomSeed % coupons.length];

  const customNote = customTopic ? `✨ Highlight: ${customTopic}` : '';

  // 12 High-Converting Dynamic Google Maps Post Archetypes with Managed Keywords & Maps Pin
  const allTemplates = [
    // 1. Limited Flash Special
    {
      topicType: 'STANDARD' as const,
      headline: `⚡ Exclusive Feature: ${kw1} at ${businessName}! 🌟`,
      summary: `Looking to scale with top-tier ${kw1} in ${loc}? 🌟\n\nGet premium privileges, priority consulting, and verified ROI-focused solutions right here at our ${targetArea} office.\n\n${customNote ? `${customNote}\n\n` : ''}📍 Google Maps Pin: ${address || `${targetArea}, ${loc}`}\n📞 Call now or tap below to connect with our senior specialists today!`,
      callToAction: { type: 'CALL' as const, url: ctaPhone, label: 'Call Now' },
      couponCode: null,
      suggestedPhoto: 'Front office reception, team in meeting, or certified work desk',
      hashtags: [`#${kw1.replace(/[^a-zA-Z0-9]/g, '')}`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}Deals`, `#GoogleMapsSEO`]
    },
    // 2. Local Business Growth Case Study
    {
      topicType: 'STANDARD' as const,
      headline: `📈 Proven Results: ${kw2} by ${businessName} in ${loc} 🚀`,
      summary: `Real results speak louder than promises! 🚀\n\nWe recently helped businesses across ${loc} and ${targetArea} multiply their local reach and high-intent inquiries with tailored ${kw1} frameworks. When your local search strategy is dialed in, consistent growth follows.\n\n⭐ Rated 5 Stars on Google Maps by leading local founders.\n👉 Tap Learn More below to check out our proven client frameworks!`,
      callToAction: { type: 'LEARN_MORE' as const, url: ctaWeb, label: 'Learn More' },
      couponCode: null,
      suggestedPhoto: 'Performance analytics charts, growth metrics, or client handshake',
      hashtags: [`#${kw2.replace(/[^a-zA-Z0-9]/g, '')}`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}Business`, `#TopRatedLocal`]
    },
    // 3. Free Growth Strategy Audit
    {
      topicType: 'STANDARD' as const,
      headline: `🔍 Free 1-on-1 ${kw1} Strategy & Audit at ${businessName}`,
      summary: `Want to find out where your brand is losing potential customers in ${loc}? 🔍\n\nClaim our complimentary, zero-obligation growth audit this ${dayName}. Our senior ${cat} specialists will examine your online presence and provide 3 immediate high-impact fixes.\n\n📍 Office Location: ${address || `${targetArea}, ${loc}`}\n📲 Tap Book Online to reserve your slot now!`,
      callToAction: { type: 'BOOK' as const, url: ctaWeb, label: 'Book Online' },
      couponCode: null,
      suggestedPhoto: 'Expert consultant reviewing digital reports on laptop screen',
      hashtags: [`#FreeAudit`, `#${kw1.replace(/[^a-zA-Z0-9]/g, '')}`, `#${targetArea.replace(/[^a-zA-Z0-9]/g, '')}`]
    },
    // 4. Weekend / Midweek Spotlight
    {
      topicType: 'STANDARD' as const,
      headline: `${isWeekend ? '✨ Weekend Spotlight' : '💫 Midweek Focus'}: Experience ${businessName}`,
      summary: `Take your business to the next level with ${businessName}! 💫\n\nWhether you are an established brand or an upcoming venture in ${loc}, our doors in ${targetArea} are open to provide bespoke ${cat} with absolute transparency and dedicated attention.\n\n📍 Conveniently located: ${address || `${targetArea}, ${loc}`}\n💬 Tap below to schedule a quick consultation today!`,
      callToAction: { type: 'LEARN_MORE' as const, url: ctaWeb, label: 'Learn More' },
      couponCode: null,
      suggestedPhoto: 'Welcoming modern office setup or executive team greeting',
      hashtags: [`#${loc.replace(/[^a-zA-Z0-9]/g, '')}`, `#BestIn${targetArea.replace(/[^a-zA-Z0-9]/g, '')}`, `#ClientFirst`]
    },
    // 5. Customer Trust & 5-Star Milestone
    {
      topicType: 'STANDARD' as const,
      headline: `❤️ Thank You ${loc}! Proudly Trusted Across Gujarat ⭐`,
      summary: `A massive thank you to our incredible clients in ${loc}! 🙏\n\nEvery positive Google review fuels our dedication to deliver world-class ${cat}. From honest timelines to measurable outcomes, we treat your business goals like our own.\n\n✨ Certified experts • Data-backed results • Dedicated support\n👉 Reach out today to see what a true partnership looks like!`,
      callToAction: { type: 'CALL' as const, url: ctaPhone, label: 'Call Now' },
      couponCode: null,
      suggestedPhoto: '5-star Google review celebration banner or smiling team',
      hashtags: [`#5StarsOnGoogle`, `#TrustedIn${loc.replace(/[^a-zA-Z0-9]/g, '')}`, `#CustomerLove`]
    },
    // 6. Signature Service Spotlight
    {
      topicType: 'STANDARD' as const,
      headline: `✨ Master Your Digital Reach with ${businessName} 🎯`,
      summary: `In a fast-growing market like ${loc}, being visible isn't optional—it's essential. 🎯\n\nAt ${businessName}, our cutting-edge ${cat} solutions are built to capture high-intent buyers searching right in ${targetArea} and across Gujarat. Stop letting competitors take your market share!\n\n📍 Located at ${address || `${loc}`}\n👉 Tap below to view our full service roadmap!`,
      callToAction: { type: 'LEARN_MORE' as const, url: ctaWeb, label: 'Learn More' },
      couponCode: null,
      suggestedPhoto: 'High-tech workspace, modern strategy whiteboard, or design sprint',
      hashtags: [`#${cat.replace(/[^a-zA-Z0-9]/g, '')}`, `#DigitalAhmedabad`, `#MarketLeader`]
    },
    // 7. Problem Solver / Urgent Fix
    {
      topicType: 'STANDARD' as const,
      headline: `Struggling with Inconsistent Leads in ${loc}? Here is the Fix 💡`,
      summary: `Tired of generic marketing promises with zero tangible return? 💡\n\nAt ${businessName}, we engineer transparent, measurable ${cat} pipelines tailored for ambitious enterprises in ${loc}. No fluff—just clean execution and real customer inquiries.\n\n📞 Call our direct line for a straightforward 10-minute briefing\n📍 Serving ${targetArea} and all Ahmedabad regions.`,
      callToAction: { type: 'CALL' as const, url: ctaPhone, label: 'Call Now' },
      couponCode: null,
      suggestedPhoto: 'Strategy execution roadmap or focused strategist at workstation',
      hashtags: [`#LeadGeneration`, `#NoFluffMarketing`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}Founders`]
    },
    // 8. Festive & Seasonal Special
    {
      topicType: 'STANDARD' as const,
      headline: `🎉 Special Seasonal Package at ${businessName} (${loc})!`,
      summary: `Celebrate new growth milestones with ${businessName}! 🎉\n\nWe have rolled out comprehensive ${cat} upgrade packages with complimentary onboarding and priority technical support. Perfect timing to position your brand as the #1 choice in ${loc}.\n\n📍 Visit us at ${address || loc}\n👉 Tap below to claim your seasonal package today!`,
      callToAction: { type: 'BOOK' as const, url: ctaWeb, label: 'Book Online' },
      couponCode: null,
      suggestedPhoto: 'Festive branding display, gift hamper, or team celebration',
      hashtags: [`#SeasonalSpecial`, `#FestiveGrowth`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}`]
    },
    // 9. Insider Pro Tip of the Week
    {
      topicType: 'STANDARD' as const,
      headline: `💡 Local Growth Tip of the Week from ${businessName} 📌`,
      summary: `Did you know that 84% of local customers check Google Maps before contacting a business? 📌\n\nIf your Google Business Profile isn't posting fresh updates or managing customer sentiment weekly, you are handing warm leads to your competitors in ${targetArea}.\n\n✨ Partner with ${businessName} for end-to-end local dominance.\n📲 Tap Learn More to explore our turnkey management services!`,
      callToAction: { type: 'LEARN_MORE' as const, url: ctaWeb, label: 'Learn More' },
      couponCode: null,
      suggestedPhoto: 'Infographic card or mobile screen showcasing Google Maps ranking',
      hashtags: [`#LocalSEOTips`, `#GoogleMapsOptimization`, `#AhmedabadBusiness`]
    },
    // 10. Direct Desk Consultation
    {
      topicType: 'STANDARD' as const,
      headline: `🤝 Direct Desk Access: Talk to Senior Strategists at ${businessName}`,
      summary: `Skip the automated ticket queues. When you partner with ${businessName}, you get direct line access to seasoned ${cat} practitioners based in ${loc}.\n\nWe review your unit economics, refine your messaging, and execute with precision.\n\n📍 Office: ${address || `${loc}`}\n📞 Tap Call Now to speak directly with an advisor today!`,
      callToAction: { type: 'CALL' as const, url: ctaPhone, label: 'Call Now' },
      couponCode: null,
      suggestedPhoto: 'Direct 1-on-1 consultation or executive discussion room',
      hashtags: [`#DirectConsulting`, `#${businessName.replace(/[^a-zA-Z0-9]/g, '')}`, `#TrustedAdvisor`]
    },
    // 11. Midweek VIP Fast-Track
    {
      topicType: 'STANDARD' as const,
      headline: `⚡ Midweek Fast-Track: Accelerate with ${businessName}!`,
      summary: `Give your business the boost it deserves this ${dayName}! ⚡\n\nLock in our top-tier ${cat} package before this weekend and enjoy priority onboarding plus an in-depth competitor gap analysis free of charge.\n\n📍 Serving ${loc} (${targetArea})\n👉 Tap Book Online to claim your priority slot before slots are gone!`,
      callToAction: { type: 'BOOK' as const, url: ctaWeb, label: 'Book Online' },
      couponCode: null,
      suggestedPhoto: 'High-contrast VIP badge or modern laptop showing analytics',
      hashtags: [`#MidweekSpecial`, `#VIPGrowth`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}`]
    },
    // 12. Local Dominance Showcase
    {
      topicType: 'STANDARD' as const,
      headline: `📍 Why ${targetArea} Businesses Choose ${businessName}`,
      summary: `Looking for top-tier ${cat} in ${targetArea}? 🌟\n\n${businessName} is built on one simple principle: real business outcomes. From modern technology to relentless search optimization, we help ${loc} enterprises win everyday.\n\n📍 Visit our office: ${address || `${loc}`}\n📞 Tap Call Now for a friendly, no-pressure discovery chat!`,
      callToAction: { type: 'CALL' as const, url: ctaPhone, label: 'Call Now' },
      couponCode: null,
      suggestedPhoto: 'Ahmedabad city skyline or sleek modern office interior',
      hashtags: [`#${targetArea.replace(/[^a-zA-Z0-9]/g, '')}`, `#${loc.replace(/[^a-zA-Z0-9]/g, '')}`, `#MarketDominance`]
    }
  ];

  // Rotate distinct angles so options are never identical
  const idx1 = randomSeed % 3; // Guaranteed high-converting offer/promo
  const idx2 = 3 + ((randomSeed + 2) % 4); // Growth / audit / service
  const idx3 = 7 + ((randomSeed + 5) % 5); // Trust / tip / consultation

  const picks = [allTemplates[idx1], allTemplates[idx2], allTemplates[idx3]];

  return picks.map((p, i) => ({
    id: `post_${randomSeed}_${i + 1}`,
    topicType: p.topicType,
    headline: p.headline,
    summary: p.summary,
    callToAction: p.callToAction,
    couponCode: p.couponCode,
    suggestedPhoto: p.suggestedPhoto,
    hashtags: p.hashtags
  }));
}

export async function generateGooglePostDrafts(
  aiBinding: any,
  params: GenerateGooglePostParams
): Promise<{ success: boolean; drafts: GooglePostDraft[]; usedFallback: boolean }> {
  const fallbacks = getDeterministicPostFallbacks(params);
  if (!aiBinding) {
    return { success: true, drafts: fallbacks, usedFallback: true };
  }

  const { businessName, category, city, address, phone, website, postType, customTopic, tone, services, keywords } = params;
  const loc = city || (address ? address.split(',').pop()?.trim() || 'Ahmedabad' : 'Ahmedabad');
  const cat = category || 'Digital Agency & IT Services';
  const ctaPhone = phone ? `tel:${phone.replace(/[^0-9+]/g, '')}` : (website || 'tel:+918320699679');
  const ctaWeb = website || (phone ? `tel:${phone.replace(/[^0-9+]/g, '')}` : 'https://loctimize.in');

  const randomSeed = Math.abs((params.seed || Date.now()) + Math.floor(Math.random() * 100000));
  const neighborhoods = ['Navrangpura', 'SG Highway', 'Prahlad Nagar', 'Bodakdev', 'Sindhu Bhavan Road', 'C.G. Road', 'Satellite'];
  const neighborhood = neighborhoods[randomSeed % neighborhoods.length];

  // Micro-location & Landmark extraction from verified address
  let microLocation = neighborhood;
  if (address) {
    const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 3) {
      microLocation = parts.slice(1, 3).join(', ');
    } else if (parts.length >= 2) {
      microLocation = parts[1];
    }
  }

  // Active Managed Keywords from Keyword Management
  const activeKeywords = (keywords && keywords.length > 0 ? keywords : services) || [];
  const keywordsText = activeKeywords.length > 0 ? activeKeywords.join(', ') : 'Local SEO, Google Ads, Meta Ads, Web Design';

  const angleThemes = [
    'Exclusive Limited-Time VIP Offer with discount code & urgent call-to-action',
    'Local Ahmedabad Client Success / Real Measurable ROI & Leads',
    'Complimentary Strategy Audit / Zero-cost Growth Assessment',
    'Signature Service Excellence & Modern Transparent Solutions',
    'Weekend Walk-In Spotlight & Friendly Face-to-Face Meeting',
    'Customer Appreciation, Local Community Trust & 5-Star Reputation',
    'Actionable Local Growth Tip & Myth Buster for Business Owners',
    'Behind-The-Scenes: Certified Specialists & Dedicated Craftsmanship',
    'Direct Consultation Hotline / Fast-track VIP Booking'
  ];

  const angle1 = angleThemes[randomSeed % 3];
  const angle2 = angleThemes[3 + (randomSeed % 3)];
  const angle3 = angleThemes[6 + (randomSeed % 3)];

  const systemPrompt = `You are an elite Google Business Profile (GBP) Local SEO content strategist and copywriting master.
TASK: Write 3 DISTINCT, HIGH-CONVERTING, FRESH GOOGLE MAPS UPDATE POSTS for "${businessName}" located in ${loc}.

CRITICAL COPYWRITING & FORMATTING RULES:
1. PUNCHY LENGTH: Each post summary MUST be strictly between 50 and 85 words. NEVER write rambling or cut-off sentences. Google Maps users read on mobile!
2. DISTINCT TONE & ANGLES: Never use the same phrases or templates twice. Every option must have a fresh, unique opening hook and clear value proposition.
3. MANDATORY KEYWORD INCLUSION IN SUMMARY TEXT:
You MUST explicitly write at least 2 of the business's target keywords directly INSIDE THE BODY SENTENCES of each post summary.
The target keywords are: [${keywordsText}].
DO NOT just leave keywords in hashtags! Searchers and Google must read the exact keywords (e.g. "${activeKeywords[0] || 'service'}", "${activeKeywords[1] || 'training'}") inside the readable sentences of the post.
4. GOOGLE MAPS MICRO-LOCATION: The business is verified at: "${address || loc}". Prominently reference the micro-area or street landmark ("${microLocation}" or "${loc}") so local customers recognize the exact spot and Google Maps ranks this post for "near me" searches.
5. HASHTAGS: Derive 1-2 hashtags directly from the target keywords (e.g. #${activeKeywords[0]?.replace(/[^a-zA-Z0-9]/g, '') || 'LocalSEO'}).
6. EMOJIS: Use 2 to 4 tasteful emojis per post to command attention in the Google Maps feed.
7. ALL 3 OPTIONS MUST BE topicType "STANDARD": Never generate "OFFER" topicType or redemption coupon codes (so Google Maps never shows the "Show this code at the shop" voucher box). All posts must be clean, high-converting Google updates with direct Call/Book/Learn More buttons!
- Option 1: High-impact promotion, VIP perks, or featured service (topicType: "STANDARD", couponCode: null, CTA "CALL" or "LEARN_MORE").
- Option 2: Local case study, free strategy audit, or new framework (topicType: "STANDARD", couponCode: null, CTA "BOOK" or "LEARN_MORE").
- Option 3: Local community trust, team expertise, or walk-in consultation (topicType: "STANDARD", couponCode: null, CTA "LEARN_MORE" or "CALL").
8. Tone: ${tone || 'persuasive, high-energy, and professional'}.

RETURN STRICTLY A SINGLE VALID JSON OBJECT matching this structure, with no markdown backticks, no commentary:
{
  "drafts": [
    {
      "topicType": "STANDARD",
      "headline": "Catchy headline with emoji",
      "summary": "Punchy 50-85 word post body with local call to action",
      "callToActionType": "CALL",
      "couponCode": null,
      "suggestedPhoto": "Short photo recommendation",
      "hashtags": ["#Tag1", "#Tag2", "#Tag3"]
    },
    {
      "topicType": "STANDARD",
      "headline": "Catchy headline with emoji",
      "summary": "Punchy 50-85 word post body",
      "callToActionType": "BOOK",
      "couponCode": null,
      "suggestedPhoto": "Short photo recommendation",
      "hashtags": ["#Tag1", "#Tag2", "#Tag3"]
    },
    {
      "topicType": "STANDARD",
      "headline": "Catchy headline with emoji",
      "summary": "Punchy 50-85 word post body",
      "callToActionType": "LEARN_MORE",
      "couponCode": null,
      "suggestedPhoto": "Short photo recommendation",
      "hashtags": ["#Tag1", "#Tag2", "#Tag3"]
    }
  ]
}`;

  const kwPrompt1 = activeKeywords[0] || 'Top Services';
  const kwPrompt2 = activeKeywords[1] || 'Expert Training';
  const kwPrompt3 = activeKeywords[2] || 'Practical Solutions';
  const kwPrompt4 = activeKeywords[3] || activeKeywords[0] || 'Certified Guidance';

  const userPrompt = `Business Name: ${businessName}
Category: ${cat}
Verified Google Maps Address: ${address || loc}
Local Landmark / Micro-Area: ${microLocation}

MANDATORY KEYWORDS TO INCLUDE DIRECTLY IN BODY SENTENCES:
1. "${kwPrompt1}"
2. "${kwPrompt2}"
3. "${kwPrompt3}"
4. "${kwPrompt4}"

Draft-Specific Keyword Instructions:
- Option 1 Summary MUST include "${kwPrompt1}" and "${kwPrompt2}" directly inside the sentences.
- Option 2 Summary MUST include "${kwPrompt2}" and "${kwPrompt3}" directly inside the sentences.
- Option 3 Summary MUST include "${kwPrompt1}" and "${kwPrompt4}" directly inside the sentences.

Custom Note / Offer: ${customTopic || 'Showcase top-tier services, exceptional customer care, and limited booking advantages'}
Unique Batch Hash: #${randomSeed}

Creative Angle Directives for this generation:
- Option 1 (FEATURE/PROMO): ${angle1}
- Option 2 (CASE STUDY/AUDIT): ${angle2}
- Option 3 (COMMUNITY/TRUST): ${angle3}

Write 3 brand-new, uniquely worded Google Maps posts now. Strictly 50-85 words per summary, with the assigned keywords woven right inside the sentences!`;

  try {
    const response = await aiBinding.run('@cf/meta/llama-3.2-3b-instruct', {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 1600,
      temperature: 0.92
    });

    const buildValidatedDrafts = (rawDrafts: any[]): GooglePostDraft[] => {
      return rawDrafts.slice(0, 3).map((d: any, idx: number) => {
        const ctaType = d.callToActionType === 'CALL' ? 'CALL' : d.callToActionType === 'BOOK' ? 'BOOK' : 'LEARN_MORE';
        const ctaUrl = ctaType === 'CALL' ? ctaPhone : ctaWeb;
        const ctaLabel = ctaType === 'CALL' ? 'Call Now' : ctaType === 'BOOK' ? 'Book Online' : 'Learn More';
        const fallback = fallbacks[idx] || fallbacks[0];

        return {
          id: `ai_post_${Date.now()}_${idx + 1}_${Math.random().toString(36).substring(2, 6)}`,
          topicType: 'STANDARD',
          headline: String(d.headline || fallback.headline).trim(),
          summary: String(d.summary || fallback.summary).trim(),
          callToAction: {
            type: ctaType,
            url: ctaUrl,
            label: ctaLabel
          },
          couponCode: null,
          suggestedPhoto: String(d.suggestedPhoto || fallback.suggestedPhoto).trim(),
          hashtags: Array.isArray(d.hashtags) && d.hashtags.length > 0 ? d.hashtags.map((t: any) => String(t).trim()) : fallback.hashtags
        };
      });
    };

    // Case 1: Direct object response
    if (response && typeof response === 'object') {
      if (Array.isArray((response as any).drafts) && (response as any).drafts.length >= 2) {
        return { success: true, drafts: buildValidatedDrafts((response as any).drafts), usedFallback: false };
      }
      if ((response as any).response && typeof (response as any).response === 'object' && Array.isArray((response as any).response.drafts)) {
        return { success: true, drafts: buildValidatedDrafts((response as any).response.drafts), usedFallback: false };
      }
    }

    // Case 2: String response or serialized JSON
    let raw = '';
    if (typeof response === 'string') {
      raw = response;
    } else if (response && typeof response === 'object') {
      if (typeof (response as any).response === 'string') {
        raw = (response as any).response;
      } else {
        raw = JSON.stringify(response);
      }
    }

    // Clean markdown and surrounding text
    raw = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const firstBrace = raw.indexOf('{');
    if (firstBrace !== -1) {
      raw = raw.substring(firstBrace);
    }
    const lastBrace = raw.lastIndexOf('}');
    if (lastBrace !== -1 && lastBrace > firstBrace) {
      raw = raw.substring(0, lastBrace + 1);
    }

    // Clean trailing commas (e.g. ", ]" or ", }")
    raw = raw.replace(/,\s*([}\]])/g, '$1');

    // Attempt direct parse
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.drafts) && parsed.drafts.length >= 2) {
        return { success: true, drafts: buildValidatedDrafts(parsed.drafts), usedFallback: false };
      }
    } catch {
      // If parse failed, try repairing truncated JSON array
      if (raw.includes('"drafts"')) {
        const lastValidObj = raw.lastIndexOf('}');
        if (lastValidObj !== -1) {
          const repaired = raw.substring(0, lastValidObj + 1) + ']}';
          try {
            const parsedRepaired = JSON.parse(repaired);
            if (Array.isArray(parsedRepaired?.drafts) && parsedRepaired.drafts.length >= 2) {
              return { success: true, drafts: buildValidatedDrafts(parsedRepaired.drafts), usedFallback: false };
            }
          } catch {}
        }
      }

      // Regex fallback to extract individual drafts
      const draftMatches = raw.match(/\{[^{}]*"topicType"[\s\S]*?"headline"[\s\S]*?"summary"[\s\S]*?\}/g);
      if (draftMatches && draftMatches.length >= 2) {
        const extractedDrafts: any[] = [];
        for (const dm of draftMatches) {
          try {
            const dObj = JSON.parse(dm);
            if (dObj.headline && dObj.summary) extractedDrafts.push(dObj);
          } catch {}
        }
        if (extractedDrafts.length >= 2) {
          return { success: true, drafts: buildValidatedDrafts(extractedDrafts), usedFallback: false };
        }
      }
    }
  } catch (err) {
    console.warn('AI Google Post generation failed, using rich dynamic fallbacks:', err);
  }

  return { success: true, drafts: fallbacks, usedFallback: true };
}


