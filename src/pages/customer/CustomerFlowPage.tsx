import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Check, CheckCircle2, Copy, ExternalLink, ShieldCheck, ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { copyToClipboard } from '@/lib/utils';
import { buildMoodDrafts } from '@server/ai/moodDrafts';
import { HeroHeader } from './components/HeroHeader';
import {
  SectionHeading,
  MoodSelector,
  ChipGrid,
  ReviewEditor,
  GenerateButton,
  GoogleCTA
} from './components/FlowSections';
import { safeColor, withAlpha, type Mood, type FlowLang } from './components/theme';

export interface ReviewOption {
  id: string;
  title: string;
  text: string;
  wordCount: number;
}

interface BizData {
  businessId?: string;
  businessName: string;
  googleReviewUrl: string;
  brandColor: string;
  brandColorSecondary: string;
  label?: string;
  category?: string | null;
  address?: string | null;
  city?: string | null;
  googlePlaceId?: string | null;
  logoUrl?: string | null;
  phone?: string | null;
  coverImageUrl?: string | null;
  tagline?: string | null;
  whatsapp?: string | null;
  instagramUrl?: string | null;
}

function toBizData(d: any): BizData {
  return {
    businessId: d.businessId,
    businessName: d.businessName || d.name || 'Business Review',
    googleReviewUrl: d.googleReviewUrl || '',
    brandColor: d.brandColor || '#4338CA',
    brandColorSecondary: d.brandColorSecondary || '#D97706',
    label: d.label || '',
    category: d.category,
    address: d.address,
    city: d.city,
    googlePlaceId: d.googlePlaceId,
    logoUrl: d.logoUrl || null,
    phone: d.phone || null,
    coverImageUrl: d.coverImageUrl || null,
    tagline: d.tagline || null,
    whatsapp: d.whatsapp || null,
    instagramUrl: d.instagramUrl || null
  };
}

function parseChips(d: any): string[] {
  if (Array.isArray(d?.chips) && d.chips.length > 0) return d.chips;
  if (d?.chipsJson) {
    try {
      const parsed = typeof d.chipsJson === 'string' ? JSON.parse(d.chipsJson) : d.chipsJson;
      if (Array.isArray(parsed)) return parsed.filter((c) => typeof c === 'string' && c.trim());
    } catch {}
  }
  return [];
}

export function CustomerFlowSkeleton() {
  return (
    <div className="min-h-[100dvh] bg-[#FAF7EF] font-sans select-none">
      <div className="relative h-[170px] bg-slate-300 animate-pulse">
        <div className="absolute inset-x-0 top-4 flex flex-col items-center gap-1.5">
          <div className="h-14 w-14 rounded-full bg-white/70" />
          <div className="h-4 w-44 rounded-md bg-white/60" />
          <div className="h-3 w-52 rounded-md bg-white/50" />
          <div className="h-8 w-60 rounded-full bg-white/40" />
        </div>
      </div>
      <div className="relative -mt-5 mx-auto w-full max-w-md px-2.5 sm:px-0">
        <div className="rounded-3xl bg-white shadow-xl p-3 space-y-3">
          <div className="h-4 w-48 rounded-md bg-slate-200 animate-pulse" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[68px] rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
          <div className="h-4 w-36 rounded-md bg-slate-200 animate-pulse" />
          <div className="flex flex-wrap justify-center gap-1.5">
            {[20, 16, 14, 24, 28].map((w, i) => (
              <div key={i} className="h-8 rounded-lg bg-slate-100 animate-pulse" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
          <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-11 rounded-xl bg-amber-200/80 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export function CustomerFlowPage() {
  const { code } = useParams<{ code: string }>();
  const { t, i18n } = useTranslation();

  // Read preloaded data injected directly in HTML by Cloudflare Worker for frame-0 zero latency render
  const initialPreload = useRef(
    typeof window !== 'undefined' && (window as any).__PRELOADED_QR_DATA__?.data
      ? (window as any).__PRELOADED_QR_DATA__.data
      : null
  ).current;

  const [isLoading, setIsLoading] = useState(!initialPreload);
  const [bizData, setBizData] = useState<BizData>(() =>
    initialPreload
      ? toBizData(initialPreload)
      : { businessName: '', googleReviewUrl: '', brandColor: '#4338CA', brandColorSecondary: '#D97706' }
  );
  // Shopkeeper's custom chips only — no default/dummy chips
  const [chipsCatalog, setChipsCatalog] = useState<string[]>(() => (initialPreload ? parseChips(initialPreload) : []));

  // Customer input. Nothing is pre-selected: no default mood, no default chips (no steering).
  const [mood, setMood] = useState<Mood | null>(null);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [chipsExpanded, setChipsExpanded] = useState(false);
  const [hiddenChipCount, setHiddenChipCount] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [language, setLanguage] = useState<FlowLang>('en');

  // Draft generation
  const [isGenerating, setIsGenerating] = useState(false);
  const lastDraftRef = useRef(''); // last text we generated (to tell it apart from customer's own words)
  const notesRef = useRef(''); // customer's own words used as input for drafts
  const optionsCacheRef = useRef<{ key: string; options: ReviewOption[]; next: number } | null>(null);
  const templateSeedRef = useRef(0);
  const aiCallsRef = useRef(0); // AI calls this page session (capped to protect the daily quota)

  const [view, setView] = useState<'compose' | 'done'>('compose');
  const [toast, setToast] = useState<string | null>(null);
  const [copiedAgain, setCopiedAgain] = useState(false);

  useEffect(() => {
    // If data was already injected into HTML, skip unnecessary fetch waterfall
    if (initialPreload && parseChips(initialPreload).length > 0) {
      setIsLoading(false);
      return;
    }
    if (!code) return;

    setIsLoading(true);
    const cleanCode = (code || '').trim().replace(/\/+$/, '');
    const search = window.location.search || '';
    const sep = search ? '&' : '?';
    const fetchUrl = `/api/public/r/${encodeURIComponent(cleanCode)}${search}${sep}_t=${Date.now()}`;

    fetch(fetchUrl, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<any>) : null))
      .then((payload) => {
        if (payload?.data) {
          setBizData(toBizData(payload.data));
          const chips = parseChips(payload.data);
          if (chips.length > 0) setChipsCatalog(chips);
          return;
        }
        // Fallback: locally stored businesses (guest / demo owner previewing their own page)
        try {
          const raw = localStorage.getItem('reviewqr_businesses');
          const list = raw ? JSON.parse(raw) : null;
          if (Array.isArray(list) && list.length > 0) {
            setBizData(toBizData({ ...list[0], businessName: list[0].name, label: 'Main Billing Counter' }));
            const chips = parseChips(list[0]);
            if (chips.length > 0) setChipsCatalog(chips);
          }
        } catch {}
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [code, initialPreload]);

  // Sync language with i18n
  useEffect(() => {
    i18n.changeLanguage(language);
  }, [language, i18n]);

  const accent = safeColor(bizData.brandColorSecondary);
  const hasText = reviewText.trim().length > 0;
  const canGenerate = mood !== null && !isGenerating;
  const isOwnWords = hasText && reviewText !== lastDraftRef.current;
  const showingDraft = hasText && reviewText === lastDraftRef.current;

  const showToast = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 3500);
  };

  const draftKey = (ownWords: string) => JSON.stringify([mood, [...selectedChips].sort(), ownWords, language]);

  const applyDraft = (text: string) => {
    lastDraftRef.current = text;
    setReviewText(text);
  };

  // A generated draft must always match the current mood/chips/language: if the customer changes
  // any of them, clear the old draft (never their own typed words) so they generate a fresh one.
  useEffect(() => {
    if (reviewText && reviewText === lastDraftRef.current) {
      lastDraftRef.current = '';
      setReviewText(notesRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, selectedChips, language]);

  const handleMoodChange = (next: Mood) => {
    setMood(next);
  };

  const toggleChip = (chip: string) => {
    setSelectedChips((prev) => (prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]));
  };

  const handleReviewChange = (text: string) => {
    setReviewText(text);
  };

  // Web Speech API voice input (EN / HI / GU)
  const recognitionRef = useRef<any>(null);
  const handleToggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast(t('flow.voiceUnsupported'));
      return;
    }
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = language === 'hi' ? 'hi-IN' : language === 'gu' ? 'gu-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setReviewText((prev) => {
        // Speaking over a generated draft replaces it with the customer's own words.
        const base = prev && prev !== lastDraftRef.current ? prev : '';
        return `${base ? `${base} ` : ''}${transcript}`.slice(0, 500);
      });
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    setIsListening(true);
    recognition.start();
  };

  const MAX_AI_CALLS_PER_VISIT = 3;

  // ✨ Generate / 🔄 another:
  //  1. show the next unseen AI draft we already have for these inputs (free),
  //  2. otherwise ask the AI for 3 new drafts (any mood), capped per visit,
  //  3. cap reached: cycle the drafts we have; nothing for these inputs → local template (fail-open).
  const handleGenerateDraft = async () => {
    if (!canGenerate || !mood) return;

    const ownWords = isOwnWords ? reviewText.trim() : notesRef.current;
    notesRef.current = ownWords;
    const key = draftKey(ownWords);
    const cached = optionsCacheRef.current && optionsCacheRef.current.key === key ? optionsCacheRef.current : null;

    if (cached && cached.next < cached.options.length) {
      applyDraft(cached.options[cached.next].text);
      cached.next += 1;
      return;
    }

    if (aiCallsRef.current >= MAX_AI_CALLS_PER_VISIT) {
      if (cached && cached.options.length > 0) {
        cached.next = 1;
        applyDraft(cached.options[0].text);
        return;
      }
      templateSeedRef.current += 1;
      const options = buildMoodDrafts({
        businessName: bizData.businessName,
        mood,
        chips: selectedChips,
        ownWords,
        lang: language,
        seed: templateSeedRef.current
      });
      optionsCacheRef.current = { key, options, next: 1 };
      applyDraft(options[0].text);
      return;
    }

    setIsGenerating(true);
    aiCallsRef.current += 1;
    if (code) {
      fetch(`/api/public/r/${code}/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'help_me_write' })
      }).catch(() => {});
    }

    let fresh: ReviewOption[] = [];
    try {
      const res = await fetch('/api/ai/review-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessId: bizData.businessId,
          businessName: bizData.businessName,
          category: bizData.category,
          chips: selectedChips,
          freeText: ownWords,
          mood,
          language,
          tone: 'warm',
          seed: Date.now() + Math.floor(Math.random() * 10000)
        })
      });
      const data = (await res.json()) as any;
      if (Array.isArray(data?.drafts)) {
        fresh = data.drafts.filter((d: any) => typeof d?.text === 'string' && d.text.trim());
      }
    } catch (err) {
      console.warn('Draft API failed, using local template:', err);
    }

    // Fail-open: local template if AI/quota/network fails
    if (fresh.length === 0) {
      templateSeedRef.current += 1;
      fresh = buildMoodDrafts({
        businessName: bizData.businessName,
        mood,
        chips: selectedChips,
        ownWords,
        lang: language,
        seed: templateSeedRef.current
      });
    }

    // Keep earlier drafts for these inputs so they can be cycled after the cap
    const seen = new Set((cached?.options || []).map((o) => o.text));
    const unique = fresh.filter((o) => !seen.has(o.text));
    const pool = [...(cached?.options || []), ...unique];
    const start = (cached?.options.length || 0);
    const first = pool[start] || pool[0];
    optionsCacheRef.current = { key, options: pool, next: pool.indexOf(first) + 1 };
    applyDraft(first.text);
    setIsGenerating(false);
  };

  function formatReviewUrl(url?: string): string {
    if (url && url.trim()) {
      const clean = url.trim();
      return clean.startsWith('http://') || clean.startsWith('https://') ? clean : `https://${clean}`;
    }
    if (bizData.businessName && bizData.businessName !== 'Business Review') {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(bizData.businessName)}`;
    }
    return 'https://maps.google.com';
  }

  // Copy review (if any) and always open the real Google review page — regardless of mood (zero gating).
  const handleGoToGoogle = async () => {
    const text = reviewText.trim();
    const targetUrl = formatReviewUrl(bizData.googleReviewUrl);

    if (text) await copyToClipboard(text);

    if (code) {
      fetch(`/api/public/r/${code}/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'google_click',
          reviewText: text || undefined,
          chips: selectedChips,
          language,
          mood: mood || undefined
        })
      }).catch(() => {});
    }

    if (text) {
      setView('done');
      showToast(t('flow.copiedToast'));
    }

    // Short delay so the clipboard write settles before we navigate away
    setTimeout(
      () => {
        try {
          const win = window.open(targetUrl, '_blank');
          if (!win || win.closed || typeof win.closed === 'undefined') window.location.href = targetUrl;
        } catch {
          window.location.href = targetUrl;
        }
      },
      text ? 500 : 0
    );
  };

  const handleCopyAgain = async () => {
    await copyToClipboard(reviewText.trim());
    setCopiedAgain(true);
    setTimeout(() => setCopiedAgain(false), 2500);
  };

  const isSkeletonPreview = typeof window !== 'undefined' && window.location.search.includes('skeleton=true');
  if ((isLoading && !bizData.businessName) || isSkeletonPreview) {
    return <CustomerFlowSkeleton />;
  }

  const sectionIndex = { mood: 1, chips: 2, review: chipsCatalog.length > 0 ? 3 : 2 };

  return (
    <div className="min-h-[100dvh] font-sans text-slate-900" style={{ backgroundColor: withAlpha(accent, 0.06) }}>
      {toast && (
        <div className="fixed top-3 inset-x-4 z-50 mx-auto max-w-sm pointer-events-none animate-in slide-in-from-top-3 duration-300">
          <div className="flex items-center gap-2.5 rounded-2xl bg-slate-900/95 px-4 py-3 text-xs font-bold text-white shadow-2xl backdrop-blur-md">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="leading-snug">{toast}</span>
          </div>
        </div>
      )}

      <HeroHeader
        businessName={bizData.businessName}
        tagline={bizData.tagline}
        logoUrl={bizData.logoUrl}
        coverImageUrl={bizData.coverImageUrl}
        address={bizData.address}
        city={bizData.city}
        googlePlaceId={bizData.googlePlaceId}
        phone={bizData.phone}
        whatsapp={bizData.whatsapp}
        instagramUrl={bizData.instagramUrl}
        brandColor={safeColor(bizData.brandColor, '#4338CA')}
        brandColorSecondary={accent}
        language={language}
        onLanguageChange={setLanguage}
      />

      <main className="relative z-10 -mt-5 mx-auto w-full max-w-md px-2.5 pb-3 sm:px-0">
        <div className="rounded-3xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-900/5 p-3 sm:p-4">
          {view === 'compose' ? (
            <div className="space-y-3 animate-in fade-in duration-200">
              {/* 1. Mood */}
              <section className="space-y-2">
                <SectionHeading index={sectionIndex.mood} title={t('flow.moodTitle')} accent={accent} />
                <MoodSelector value={mood} onChange={handleMoodChange} accent={accent} />
              </section>

              {/* 2. Chips (only when the owner configured some) — clamped to 2 rows */}
              {chipsCatalog.length > 0 && (
                <section className="space-y-2">
                  <SectionHeading
                    index={sectionIndex.chips}
                    title={t('flow.chipsTitle')}
                    accent={accent}
                    action={
                      hiddenChipCount > 0 || chipsExpanded ? (
                        <button
                          type="button"
                          onClick={() => setChipsExpanded((v) => !v)}
                          className="shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold cursor-pointer"
                          style={{ color: accent, backgroundColor: withAlpha(accent, 0.08) }}
                        >
                          {chipsExpanded ? t('flow.showLess') : `+${hiddenChipCount} ${t('flow.more')}`}
                        </button>
                      ) : undefined
                    }
                  />
                  <ChipGrid
                    chips={chipsCatalog}
                    selected={selectedChips}
                    onToggle={toggleChip}
                    accent={accent}
                    expanded={chipsExpanded}
                    onHiddenCountChange={setHiddenChipCount}
                  />
                </section>
              )}

              {/* 3. Review */}
              <section className="space-y-2">
                <SectionHeading
                  index={sectionIndex.review}
                  title={t('flow.reviewTitle')}
                  accent={accent}
                  action={
                    <GenerateButton
                      onClick={handleGenerateDraft}
                      disabled={!canGenerate}
                      loading={isGenerating}
                      isAnother={showingDraft}
                      label={isGenerating ? t('flow.writing') : showingDraft ? t('flow.another') : t('flow.generate')}
                      title={mood ? (showingDraft ? t('flow.anotherDraft') : t('flow.generate')) : t('flow.pickMoodFirst')}
                      accent={accent}
                    />
                  }
                />
                <ReviewEditor
                  value={reviewText}
                  onChange={handleReviewChange}
                  placeholder={mood === 'bad' ? t('flow.reviewPlaceholderBad') : t('flow.reviewPlaceholder')}
                  isListening={isListening}
                  onToggleVoice={handleToggleVoice}
                  isGenerating={isGenerating}
                  accent={accent}
                />
              </section>

              <GoogleCTA onClick={handleGoToGoogle} hasText={hasText} accent={accent} />
            </div>
          ) : (
            <div className="space-y-3 py-1 text-center animate-in zoom-in-95 duration-200">
              <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <Check className="h-7 w-7 stroke-[3]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-tight">{t('flow.doneTitle')}</h2>
                <p className="mx-auto max-w-xs text-[12.5px] leading-relaxed text-slate-500">{t('flow.doneDesc')}</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 text-left">
                <p className="text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap">{reviewText}</p>
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={handleCopyAgain}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-bold transition-colors cursor-pointer ${
                      copiedAgain ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {copiedAgain ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedAgain ? t('flow.copied') : t('flow.copyAgain')}</span>
                  </button>
                </div>
              </div>

              <ol className="space-y-2 text-left text-[12.5px] font-medium text-slate-700">
                {[t('flow.doneStep1'), t('flow.doneStep2')].map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className="h-5 w-5 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
                      style={{ backgroundColor: accent }}
                    >
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              <a
                href={formatReviewUrl(bizData.googleReviewUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-bold text-white shadow-md hover:brightness-105 transition-all"
                style={{ backgroundColor: accent }}
              >
                <span>{t('flow.openGoogle')}</span>
                <ExternalLink className="h-4 w-4" />
              </a>
              <p className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>{t('flow.honestyNote')}</span>
              </p>
              <button
                type="button"
                onClick={() => setView('compose')}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{t('flow.editAgain')}</span>
              </button>
            </div>
          )}
        </div>

      </main>
    </div>
  );
}
