import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Mic, MicOff, RefreshCw, Sparkles, Copy, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { withAlpha, type Mood } from './theme';

/* ------------------------------------------------------------------ */
/* Section heading with numbered badge                                 */
/* ------------------------------------------------------------------ */

export function SectionHeading({
  index,
  title,
  description,
  accent,
  action,
  done = false
}: {
  index: number;
  title: string;
  description?: string;
  accent: string;
  action?: ReactNode;
  /** Step completed: the number becomes a check so progress is visible at a glance. */
  done?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 @2xl:gap-3">
      <span
        className="h-5 w-5 @2xl:h-7 @2xl:w-7 shrink-0 rounded-full flex items-center justify-center text-[10.5px] @2xl:text-[13px] font-bold"
        style={done ? { backgroundColor: accent, color: '#fff' } : { backgroundColor: withAlpha(accent, 0.12), color: accent }}
      >
        {done ? <Check className="h-3 w-3 @2xl:h-4 @2xl:w-4 stroke-[3.5]" aria-label="done" /> : index}
      </span>
      <h2 className="min-w-0 flex-1 truncate text-[14px] @2xl:text-[18px] font-bold text-slate-900 leading-tight">
        {title}
        {description && <span className="ml-1.5 text-[11px] font-medium text-slate-400">{description}</span>}
      </h2>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: mood                                                        */
/* ------------------------------------------------------------------ */

const MOODS: Array<{ key: Mood; emoji: string; label: string; desc: string }> = [
  { key: 'bad', emoji: '😞', label: 'flow.moodBad', desc: 'flow.moodBadDesc' },
  { key: 'good', emoji: '🙂', label: 'flow.moodGood', desc: 'flow.moodGoodDesc' },
  { key: 'excellent', emoji: '😍', label: 'flow.moodExcellent', desc: 'flow.moodExcellentDesc' }
];

export function MoodSelector({
  value,
  onChange,
  accent
}: {
  value: Mood | null;
  onChange: (mood: Mood) => void;
  accent: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={t('flow.moodTitle')} className="grid grid-cols-3 gap-2 @2xl:gap-3">
      {MOODS.map((m) => {
        const selected = value === m.key;
        const dimmed = value !== null && !selected;
        return (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(m.key)}
            className={`relative rounded-xl @2xl:rounded-2xl border-2 px-1 py-[clamp(0.5rem,calc(var(--vh,1dvh)*3_-_0.7rem),1.25rem)] @2xl:py-3.5 flex flex-col items-center text-center transition-all cursor-pointer active:scale-[0.97] ${
              selected ? 'shadow-md' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
            } ${dimmed ? 'opacity-55 hover:opacity-100' : ''}`}
            style={selected ? { borderColor: accent, backgroundColor: withAlpha(accent, 0.08) } : undefined}
          >
            {selected && (
              <span
                className="absolute top-1.5 right-1.5 @2xl:top-2 @2xl:right-2 h-4 w-4 @2xl:h-5 @2xl:w-5 rounded-full flex items-center justify-center text-white"
                style={{ backgroundColor: accent }}
              >
                <Check className="h-2.5 w-2.5 stroke-[3.5]" />
              </span>
            )}
            <span className={`text-[24px] @2xl:text-[36px] leading-none transition-transform duration-200 ${selected ? 'scale-115' : ''}`} aria-hidden="true">
              {m.emoji}
            </span>
            <span
              className="mt-1 @2xl:mt-2 text-[12.5px] @2xl:text-[15px] font-bold leading-tight [text-wrap:balance]"
              style={{ color: selected ? accent : '#1E293B' }}
            >
              {t(m.label)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: chips                                                       */
/* ------------------------------------------------------------------ */

const CHIP_ROWS_COLLAPSED = 2;

export function ChipGrid({
  chips,
  selected,
  onToggle,
  accent,
  expanded,
  onHiddenCountChange
}: {
  chips: string[];
  selected: string[];
  onToggle: (chip: string) => void;
  accent: string;
  expanded: boolean;
  /** How many chips are cut off by the 2-row clamp (for the "+N more" button). */
  onHiddenCountChange: (count: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const items = Array.from(el.children) as HTMLElement[];
      const rowTops = [...new Set(items.map((c) => c.offsetTop))].sort((x, y) => x - y);
      if (rowTops.length <= CHIP_ROWS_COLLAPSED) {
        setMaxHeight(undefined);
        onHiddenCountChange(0);
        return;
      }
      const cutoff = rowTops[CHIP_ROWS_COLLAPSED];
      setMaxHeight(cutoff - rowTops[0] - 6);
      onHiddenCountChange(items.filter((c) => c.offsetTop >= cutoff).length);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chips, onHiddenCountChange]);

  return (
    <div
      ref={wrapRef}
      className="flex flex-wrap justify-center gap-1.5 @2xl:gap-2 overflow-hidden"
      style={{ maxHeight: expanded ? undefined : maxHeight }}
    >
      {chips.map((chip) => {
        const isOn = selected.includes(chip);
        return (
          <button
            key={chip}
            type="button"
            aria-pressed={isOn}
            onClick={() => onToggle(chip)}
            className={`h-8 @2xl:h-10 px-3 @2xl:px-4 rounded-lg @2xl:rounded-xl border text-[12px] @2xl:text-[14px] font-medium transition-all cursor-pointer active:scale-[0.97] ${
              isOn ? 'font-semibold shadow-sm' : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
            }`}
            style={isOn ? { borderColor: accent, color: accent, backgroundColor: withAlpha(accent, 0.08) } : undefined}
          >
            {chip}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: review editor                                               */
/* ------------------------------------------------------------------ */

export const REVIEW_MAX_CHARS = 500;

export function ReviewEditor({
  value,
  onChange,
  placeholder,
  isListening,
  onToggleVoice,
  isGenerating,
  accent,
  emptyState,
  footerTag
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  isListening: boolean;
  onToggleVoice: () => void;
  isGenerating: boolean;
  accent: string;
  /** Shown in the middle of the empty box (e.g. "Write a draft for me"). Typing still works underneath. */
  emptyState?: ReactNode;
  /** Small label between the mic and the counter (e.g. "AI draft · edit freely"). */
  footerTag?: ReactNode;
}) {
  const { t } = useTranslation();
  const showEmptyState = Boolean(emptyState) && value.length === 0 && !isListening && !isGenerating;
  return (
    <div
      className="flex flex-1 flex-col rounded-xl @2xl:rounded-2xl border bg-white transition-shadow focus-within:ring-4"
      style={{ borderColor: isListening ? accent : '#CBD5E1', ['--tw-ring-color' as string]: withAlpha(accent, 0.15) }}
    >
      <div className="relative flex flex-1">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, REVIEW_MAX_CHARS))}
          placeholder={showEmptyState ? '' : placeholder}
          rows={3}
          maxLength={REVIEW_MAX_CHARS}
          disabled={isGenerating}
          className="block w-full flex-1 resize-none rounded-xl bg-transparent px-3 @2xl:px-4 pt-2 @2xl:pt-3 pb-0.5 @2xl:min-h-[92px] text-[13.5px] @2xl:text-[16px] leading-snug @2xl:leading-relaxed text-slate-800 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
        />
        {showEmptyState && (
          // pointer-events-none: taps outside the button still focus the textarea for typing
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3">{emptyState}</div>
        )}
        {isGenerating && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[12px] font-semibold text-slate-600">
            <Sparkles className="h-4 w-4 animate-pulse" style={{ color: accent }} />
            <span>{t('flow.writing')}</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-2 @2xl:px-3 pb-1.5 @2xl:pb-2.5">
        <button
          type="button"
          onClick={onToggleVoice}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 @2xl:px-3.5 py-0.5 @2xl:py-1.5 text-[11px] @2xl:text-[13px] font-semibold transition-colors cursor-pointer ${
            isListening ? 'text-white animate-pulse' : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
          }`}
          style={isListening ? { backgroundColor: accent } : undefined}
        >
          {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          <span>{isListening ? t('flow.listening') : t('flow.speak')}</span>
        </button>
        {footerTag}
        <span className="text-[11px] @2xl:text-[12.5px] font-medium text-slate-500 tabular-nums">
          {value.length}/{REVIEW_MAX_CHARS}
        </span>
      </div>
    </div>
  );
}

export function GenerateButton({
  onClick,
  disabled,
  loading,
  isAnother,
  label,
  title,
  accent
}: {
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  /** A generated draft is showing: offer another one instead of "Generate". */
  isAnother: boolean;
  label: string;
  title: string;
  accent: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="shrink-0 inline-flex h-7 @2xl:h-10 items-center gap-1.5 rounded-full px-3 @2xl:px-5 text-[12px] @2xl:text-[14px] font-bold transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:active:scale-100"
      style={
        isAnother
          ? { color: accent, backgroundColor: withAlpha(accent, 0.1) }
          : disabled
            ? { color: '#64748B', backgroundColor: '#E2E8F0' } // clearly "not yet", still readable
            : { color: '#fff', backgroundColor: accent, boxShadow: `0 4px 12px -4px ${withAlpha(accent, 0.6)}` }
      }
    >
      {isAnother ? (
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
      ) : (
        <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} />
      )}
      <span>{label}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Google CTA                                                          */
/* ------------------------------------------------------------------ */

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function GoogleCTA({
  onClick,
  hasText,
  accent
}: {
  onClick: () => void;
  hasText: boolean;
  accent: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={onClick}
        className="relative w-full h-11 @2xl:h-14 rounded-xl @2xl:rounded-2xl text-white font-bold text-[14.5px] @2xl:text-[17px] flex items-center justify-center gap-2 shadow-lg hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
        style={{ backgroundColor: accent, boxShadow: `0 8px 20px -6px ${withAlpha(accent, 0.55)}` }}
      >
        <span className="absolute left-1.5 @2xl:left-2 h-8 w-8 @2xl:h-10 @2xl:w-10 rounded-lg @2xl:rounded-xl bg-white flex items-center justify-center">
          <GoogleG className="h-5 w-5 @2xl:h-6 @2xl:w-6" />
        </span>
        {hasText && <Copy className="h-4 w-4 opacity-90" />}
        <span>{hasText ? t('flow.cta') : t('flow.ctaNoText')}</span>
        <ArrowRight className="absolute right-4 @2xl:right-5 h-4 w-4 @2xl:h-5 @2xl:w-5 opacity-90" />
      </button>
      {hasText && (
        <div className="flex items-center justify-center gap-1.5 text-[11px] @2xl:text-[13px] text-slate-600">
          <StepDot accent={accent}>1</StepDot>
          <span>{t('flow.hintCopy')}</span>
          <span className="text-slate-300">→</span>
          <StepDot accent={accent}>2</StepDot>
          <span>{t('flow.hintPaste')}</span>
        </div>
      )}
    </div>
  );
}

function StepDot({ children, accent }: { children: ReactNode; accent: string }) {
  return (
    <span
      className="h-4 w-4 rounded-full flex items-center justify-center text-[9.5px] font-bold"
      style={{ backgroundColor: withAlpha(accent, 0.14), color: accent }}
    >
      {children}
    </span>
  );
}
