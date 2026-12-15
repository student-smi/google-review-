import type { ReactNode } from 'react';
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
  action
}: {
  index: number;
  title: string;
  description: string;
  accent: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span
        className="mt-0.5 h-6 w-6 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold"
        style={{ backgroundColor: withAlpha(accent, 0.12), color: accent }}
      >
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-bold text-slate-900 leading-tight">{title}</h2>
        <p className="text-[11.5px] text-slate-500 mt-0.5">{description}</p>
      </div>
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
    <div role="radiogroup" aria-label={t('flow.moodTitle')} className="grid grid-cols-3 gap-2">
      {MOODS.map((m) => {
        const selected = value === m.key;
        return (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(m.key)}
            className={`relative rounded-xl border-2 px-1.5 py-3 flex flex-col items-center text-center transition-all cursor-pointer active:scale-[0.97] ${
              selected ? 'shadow-sm' : 'border-slate-200 bg-slate-50/80 hover:border-slate-300 hover:bg-white'
            }`}
            style={selected ? { borderColor: accent, backgroundColor: withAlpha(accent, 0.07) } : undefined}
          >
            {selected && (
              <span
                className="absolute top-1.5 right-1.5 h-4 w-4 rounded-full flex items-center justify-center text-white"
                style={{ backgroundColor: accent }}
              >
                <Check className="h-2.5 w-2.5 stroke-[3.5]" />
              </span>
            )}
            <span className="text-[28px] leading-none" aria-hidden="true">
              {m.emoji}
            </span>
            <span
              className="mt-1.5 text-[13px] font-bold"
              style={{ color: selected ? accent : '#1E293B' }}
            >
              {t(m.label)}
            </span>
            <span className="mt-0.5 text-[10.5px] leading-tight text-slate-500">{t(m.desc)}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: chips                                                       */
/* ------------------------------------------------------------------ */

export function ChipGrid({
  chips,
  selected,
  onToggle,
  accent
}: {
  chips: string[];
  selected: string[];
  onToggle: (chip: string) => void;
  accent: string;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {chips.map((chip) => {
        const isOn = selected.includes(chip);
        return (
          <button
            key={chip}
            type="button"
            aria-pressed={isOn}
            onClick={() => onToggle(chip)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-[12.5px] font-medium transition-all cursor-pointer active:scale-[0.97] ${
              isOn ? 'font-semibold' : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-white hover:border-slate-300'
            }`}
            style={isOn ? { borderColor: accent, color: accent, backgroundColor: withAlpha(accent, 0.07) } : undefined}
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
  accent
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  isListening: boolean;
  onToggleVoice: () => void;
  isGenerating: boolean;
  accent: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="rounded-xl border bg-white transition-colors focus-within:shadow-sm"
      style={{ borderColor: isListening ? accent : '#E2E8F0' }}
    >
      <div className="relative">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, REVIEW_MAX_CHARS))}
          placeholder={placeholder}
          rows={5}
          maxLength={REVIEW_MAX_CHARS}
          disabled={isGenerating}
          className="block w-full resize-none rounded-xl bg-transparent px-3.5 pt-3 pb-1 text-[14px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
        />
        {isGenerating && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[12px] font-semibold text-slate-600">
            <Sparkles className="h-4 w-4 animate-pulse" style={{ color: accent }} />
            <span>{t('flow.writing')}</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-2.5 pb-2">
        <button
          type="button"
          onClick={onToggleVoice}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
            isListening ? 'text-white animate-pulse' : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
          }`}
          style={isListening ? { backgroundColor: accent } : undefined}
        >
          {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          <span>{isListening ? t('flow.listening') : t('flow.speak')}</span>
        </button>
        <span className="text-[11px] font-medium text-slate-400 tabular-nums">
          {value.length}/{REVIEW_MAX_CHARS}
        </span>
      </div>
    </div>
  );
}

export function RegenerateButton({
  onClick,
  disabled,
  spinning,
  title
}: {
  onClick: () => void;
  disabled: boolean;
  spinning: boolean;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <RefreshCw className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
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
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={onClick}
        className="relative w-full h-12 rounded-xl text-white font-bold text-[14.5px] flex items-center justify-center gap-2 shadow-lg hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
        style={{ backgroundColor: accent, boxShadow: `0 8px 20px -6px ${withAlpha(accent, 0.55)}` }}
      >
        <span className="absolute left-1.5 h-9 w-9 rounded-lg bg-white flex items-center justify-center">
          <GoogleG className="h-5 w-5" />
        </span>
        {hasText && <Copy className="h-4 w-4 opacity-90" />}
        <span>{hasText ? t('flow.cta') : t('flow.ctaNoText')}</span>
        <ArrowRight className="absolute right-4 h-4 w-4 opacity-90" />
      </button>
      {hasText && (
        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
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
