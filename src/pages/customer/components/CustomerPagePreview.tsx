import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import { buildMoodDrafts } from '@server/ai/moodDrafts';
import { HeroHeader } from './HeroHeader';
import { ReviewComposeCard } from './ReviewComposeCard';
import { safeColor, withAlpha, type FlowLang, type Mood } from './theme';

export interface CustomerPagePreviewData {
  businessName: string;
  tagline?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  instagramUrl?: string | null;
  brandColor?: string | null;
  brandColorSecondary?: string | null;
}

interface CustomerPagePreviewProps {
  data: CustomerPagePreviewData;
  chips: string[];
  className?: string;
}

const SCREEN_W = 360;
const SCREEN_H = 700;
const BEZEL = 10;

/**
 * Live, scaled phone preview of the real customer review page (/r/:code) for the dashboard.
 * Uses the same components as the customer page. Nothing leaves the browser: no AI calls,
 * no scan/analytics events, and links/Google button do not navigate.
 */
export function CustomerPagePreview(props: CustomerPagePreviewProps) {
  const { i18n } = useTranslation();
  // Own i18n instance so switching language inside the preview doesn't switch the dashboard.
  const previewI18n = useMemo(() => {
    const clone = i18n.cloneInstance({ lng: 'en' });
    return clone;
  }, [i18n]);

  return (
    <I18nextProvider i18n={previewI18n}>
      <PreviewFrame {...props} />
    </I18nextProvider>
  );
}

function PreviewFrame({ data, chips, className }: CustomerPagePreviewProps) {
  const { i18n } = useTranslation();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const [language, setLanguage] = useState<FlowLang>('en');
  const [mood, setMood] = useState<Mood | null>(null);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [reviewText, setReviewText] = useState('');
  const [lastDraft, setLastDraft] = useState('');
  const [seed, setSeed] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  const accent = safeColor(data.brandColorSecondary);
  const brand = safeColor(data.brandColor, '#4338CA');
  const showingDraft = reviewText.trim().length > 0 && reviewText === lastDraft;

  // Fit the 360px phone into whatever width the dashboard column has
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / (SCREEN_W + BEZEL * 2)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    i18n.changeLanguage(language);
  }, [language, i18n]);

  // Drop selections for chips the owner just removed
  useEffect(() => {
    setSelectedChips((prev) => prev.filter((c) => chips.includes(c)));
  }, [chips]);

  // Same rule as the live page: a generated draft is cleared when its inputs change
  useEffect(() => {
    if (reviewText && reviewText === lastDraft) {
      setReviewText('');
      setLastDraft('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, selectedChips, language]);

  const flash = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote(null), 2600);
  };

  const handleGenerate = () => {
    if (!mood) return;
    const ownWords = reviewText && reviewText !== lastDraft ? reviewText.trim() : '';
    const next = seed + 1;
    const [draft] = buildMoodDrafts({
      businessName: data.businessName || 'Your Business',
      mood,
      chips: selectedChips,
      ownWords,
      lang: language,
      seed: next
    });
    setSeed(next);
    setLastDraft(draft.text);
    setReviewText(draft.text);
    flash('Preview uses a sample draft. Customers get AI-written reviews.');
  };

  const frameW = SCREEN_W + BEZEL * 2;
  const frameH = SCREEN_H + BEZEL * 2;

  return (
    <div ref={wrapRef} className={`w-full ${className || ''}`}>
      <div className="mx-auto" style={{ width: frameW * scale, height: frameH * scale }}>
        <div
          className="origin-top-left rounded-[42px] bg-slate-900 shadow-2xl ring-1 ring-slate-700"
          style={{ width: frameW, height: frameH, padding: BEZEL, transform: `scale(${scale})` }}
        >
          <div
            className="relative h-full w-full overflow-y-auto overflow-x-hidden rounded-[32px] font-sans text-slate-900 [scrollbar-width:none]"
            // The live page tints over a white body; the bezel here is dark, so
            // lay the same tint over white explicitly.
            style={{
              backgroundColor: '#fff',
              backgroundImage: `linear-gradient(${withAlpha(accent, 0.06)}, ${withAlpha(accent, 0.06)})`,
            }}
          >
            <HeroHeader
              businessName={data.businessName || 'Your Business'}
              tagline={data.tagline}
              logoUrl={data.logoUrl}
              coverImageUrl={data.coverImageUrl}
              address={data.address}
              city={data.city}
              phone={data.phone}
              whatsapp={data.whatsapp}
              instagramUrl={data.instagramUrl}
              brandColor={brand}
              brandColorSecondary={accent}
              language={language}
              onLanguageChange={setLanguage}
              previewMode
            />
            <main className="relative z-10 -mt-5 w-full px-2.5 pb-3">
              <div className="rounded-3xl bg-white p-3 shadow-xl shadow-slate-900/5 ring-1 ring-slate-900/5">
                <ReviewComposeCard
                  accent={accent}
                  mood={mood}
                  onMoodChange={setMood}
                  chips={chips}
                  selectedChips={selectedChips}
                  onToggleChip={(chip) =>
                    setSelectedChips((prev) => (prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]))
                  }
                  reviewText={reviewText}
                  onReviewChange={setReviewText}
                  isListening={false}
                  onToggleVoice={() => flash('Voice input works on the live customer page.')}
                  isGenerating={false}
                  canGenerate={mood !== null}
                  showingDraft={showingDraft}
                  onGenerate={handleGenerate}
                  onGoToGoogle={() => flash('Customers are sent to your Google review page here.')}
                />
              </div>
            </main>

            {note && (
              <div className="pointer-events-none absolute inset-x-3 top-3 z-50 flex items-start gap-2 rounded-xl bg-slate-900/95 px-3 py-2 text-[11px] font-semibold text-white shadow-xl">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span>{note}</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[10.5px] text-slate-400">Tap around — this is exactly what customers see.</p>
    </div>
  );
}
