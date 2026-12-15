import { useState } from 'react';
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

  return (
    <div className="flex flex-1 flex-col gap-[clamp(0.75rem,calc(var(--vh,1dvh)*4_-_0.85rem),1.5rem)] @2xl:gap-5 animate-in fade-in duration-200">
      {/* 1. Mood */}
      <section className="space-y-2 @2xl:space-y-3">
        <SectionHeading index={sectionIndex.mood} title={t('flow.moodTitle')} accent={accent} />
        <MoodSelector value={mood} onChange={onMoodChange} accent={accent} />
      </section>

      {/* 2. Chips (only when the owner configured some) — clamped to 2 rows */}
      {chips.length > 0 && (
        <section className="space-y-2 @2xl:space-y-3">
          <SectionHeading
            index={sectionIndex.chips}
            title={t('flow.chipsTitle')}
            accent={accent}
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
          action={
            <GenerateButton
              onClick={onGenerate}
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
          onChange={onReviewChange}
          placeholder={mood === 'bad' ? t('flow.reviewPlaceholderBad') : t('flow.reviewPlaceholder')}
          isListening={isListening}
          onToggleVoice={onToggleVoice}
          isGenerating={isGenerating}
          accent={accent}
        />
      </section>

      <GoogleCTA onClick={onGoToGoogle} hasText={reviewText.trim().length > 0} accent={accent} />
    </div>
  );
}
