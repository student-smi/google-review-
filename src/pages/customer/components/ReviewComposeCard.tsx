import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SectionHeading, MoodSelector, ChipGrid, ReviewEditor, GenerateButton, GoogleCTA } from './FlowSections';
import { withAlpha, type Mood } from './theme';

export interface ReviewComposeCardProps {
  accent: string;
  mood: Mood | null;
  onMoodChange: (mood: Mood) => void;
  chips: string[];
  selectedChips: string[];
  onToggleChip: (chip: string) => void;
  reviewText: string;
  onReviewChange: (text: string) => void;
  isListening: boolean;
  onToggleVoice: () => void;
  isGenerating: boolean;
  canGenerate: boolean;
  /** A generated draft is showing (the Generate button offers "Another"). */
  showingDraft: boolean;
  onGenerate: () => void;
  onGoToGoogle: () => void;
}

/**
 * The customer's compose step: mood → chips → review → Google.
 * Shared by the real customer page and the dashboard live preview so both always look the same.
 */
export function ReviewComposeCard(props: ReviewComposeCardProps) {
  const { t } = useTranslation();
  const [chipsExpanded, setChipsExpanded] = useState(false);
  const [hiddenChipCount, setHiddenChipCount] = useState(0);
  const {
    accent, mood, onMoodChange, chips, selectedChips, onToggleChip, reviewText, onReviewChange,
    isListening, onToggleVoice, isGenerating, canGenerate, showingDraft, onGenerate, onGoToGoogle
  } = props;

  const sectionIndex = { mood: 1, chips: 2, review: chips.length > 0 ? 3 : 2 };
  const hasText = reviewText.trim().length > 0;

  // Empty box: the main next step sits right where the eye lands.
  const emptyState = (
    <div className="flex flex-col items-center gap-1 @2xl:gap-1.5 text-center">
      <button
        type="button"
        onClick={onGenerate}
        disabled={!canGenerate}
        className="pointer-events-auto inline-flex h-9 @2xl:h-11 items-center gap-1.5 rounded-full px-4 @2xl:px-6 text-[13px] @2xl:text-[15px] font-bold transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:active:scale-100"
        style={
          canGenerate
            ? { color: '#fff', backgroundColor: accent, boxShadow: `0 6px 16px -6px ${withAlpha(accent, 0.7)}` }
            : { color: '#64748B', backgroundColor: '#E2E8F0' }
        }
      >
        <Sparkles className="h-4 w-4" />
        <span>{t('flow.writeForMe')}</span>
      </button>
      <span className="text-[11px] @2xl:text-[13px] font-medium" style={{ color: canGenerate ? '#64748B' : accent }}>
        {canGenerate ? t('flow.orTypeOrSpeak') : `↑ ${t('flow.pickMoodFirst')}`}
      </span>
    </div>
  );

  const aiTag = showingDraft ? (
    <span className="inline-flex min-w-0 items-center gap-1 truncate text-[10.5px] @2xl:text-[12.5px] font-semibold" style={{ color: accent }}>
      <Sparkles className="h-3 w-3 shrink-0" />
      <span className="truncate">{t('flow.aiDraftTag')}</span>
    </span>
  ) : null;

  return (
    <div className="flex flex-1 flex-col gap-[clamp(0.75rem,calc(var(--vh,1dvh)*4_-_0.85rem),1.5rem)] @2xl:gap-5 animate-in fade-in duration-200">
      {/* 1. Mood */}
      <section className="space-y-2 @2xl:space-y-3">
        <SectionHeading index={sectionIndex.mood} title={t('flow.moodTitle')} accent={accent} done={mood !== null} />
        <MoodSelector value={mood} onChange={onMoodChange} accent={accent} />
      </section>

      {/* 2. Chips (only when the owner configured some) — clamped to 2 rows */}
      {chips.length > 0 && (
        <section className="space-y-2 @2xl:space-y-3">
          <SectionHeading
            index={sectionIndex.chips}
            title={t('flow.chipsTitle')}
            accent={accent}
            done={selectedChips.length > 0}
            action={
              hiddenChipCount > 0 || chipsExpanded ? (
                <button
                  type="button"
                  onClick={() => setChipsExpanded((v) => !v)}
                  className="shrink-0 rounded-full px-2 @2xl:px-3 py-0.5 @2xl:py-1 text-[11.5px] @2xl:text-[13px] font-semibold cursor-pointer"
                  style={{ color: accent, backgroundColor: withAlpha(accent, 0.08) }}
                >
                  {chipsExpanded ? t('flow.showLess') : `+${hiddenChipCount} ${t('flow.more')}`}
                </button>
              ) : undefined
            }
          />
          <ChipGrid
            chips={chips}
            selected={selectedChips}
            onToggle={onToggleChip}
            accent={accent}
            expanded={chipsExpanded}
            onHiddenCountChange={setHiddenChipCount}
          />
        </section>
      )}

      {/* 3. Review (grows on tall phones so the card reaches the bottom of the screen) */}
      <section className="flex flex-1 flex-col gap-2 @2xl:gap-3">
        <SectionHeading
          index={sectionIndex.review}
          title={t('flow.reviewTitle')}
          accent={accent}
          done={hasText}
          action={
            // Empty box has its own big button; the header one returns for "Another" / redo
            hasText && (
            <GenerateButton
              onClick={onGenerate}
              disabled={!canGenerate}
              loading={isGenerating}
              isAnother={showingDraft}
              label={isGenerating ? t('flow.writing') : showingDraft ? t('flow.another') : t('flow.generate')}
              title={mood ? (showingDraft ? t('flow.anotherDraft') : t('flow.generate')) : t('flow.pickMoodFirst')}
              accent={accent}
            />
            )
          }
        />
        <ReviewEditor
          value={reviewText}
          onChange={onReviewChange}
          placeholder={mood === 'bad' ? t('flow.reviewPlaceholderBad') : t('flow.reviewPlaceholder')}
          isListening={isListening}
          onToggleVoice={onToggleVoice}
          isGenerating={isGenerating}
          accent={accent}
          emptyState={emptyState}
          footerTag={aiTag}
        />
      </section>

      <GoogleCTA onClick={onGoToGoogle} hasText={hasText} accent={accent} />
    </div>
  );
}
