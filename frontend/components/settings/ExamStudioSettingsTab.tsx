import React from 'react';
import {
  ReadingFontSize,
  SettingsState,
  SplitPaneRatio,
} from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassToggleSwitch,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface ExamStudioSettingsTabProps {
  examStudio: SettingsState['examStudio'];
  onUpdate: (patch: Partial<SettingsState['examStudio']>) => void;
}

export const ExamStudioSettingsTab: React.FC<ExamStudioSettingsTabProps> = ({
  examStudio,
  onUpdate,
}) => {
  return (
    <div className="space-y-6">
      <SettingsGroupCard
        title="Official Exam Realism"
        description="Control exam-day constraints across Listening, Reading, and Writing modules."
      >
        <SettingsRow
          label="Strict Countdown Timers"
          description="Auto-submit when Reading (60m) or Writing (60m) time expires instead of soft overtime."
          control={
            <GlassToggleSwitch
              checked={examStudio.strictTimers}
              onChange={(strictTimers) => onUpdate({ strictTimers })}
              ariaLabel="Strict Countdown Timers"
            />
          }
        />

        <SettingsRow
          label="Listening Single-Play Lock"
          description="Official IELTS plays recordings once; turn off to allow replays during study mode."
          control={
            <GlassToggleSwitch
              checked={examStudio.listeningSinglePlayLock}
              onChange={(listeningSinglePlayLock) => onUpdate({ listeningSinglePlayLock })}
              ariaLabel="Listening Single-Play Lock"
            />
          }
        />

        <SettingsRow
          label="Show Live Word Counter in Writing"
          description="Displays minimum word milestones (Task 1: 150+ / Task 2: 250+) while drafting."
          control={
            <GlassToggleSwitch
              checked={examStudio.showLiveWordCounter}
              onChange={(showLiveWordCounter) => onUpdate({ showLiveWordCounter })}
              ariaLabel="Show Live Word Counter in Writing"
            />
          }
        />

        <SettingsRow
          label="Auto-Highlight Lexical Errors After Submission"
          description="Underlines repetitive or imprecise collocations inside Writing Analysis view."
          control={
            <GlassToggleSwitch
              checked={examStudio.autoHighlightLexicalErrors}
              onChange={(autoHighlightLexicalErrors) =>
                onUpdate({ autoHighlightLexicalErrors })
              }
              ariaLabel="Auto-Highlight Lexical Errors After Submission"
            />
          }
        />
      </SettingsGroupCard>

      <SettingsGroupCard
        title="Reading & Spaced Repetition"
        description="Tune passage ergonomics and daily SM-2 flashcard workload."
      >
        <SettingsRow
          label="Reading Passage Font Size"
          description="Adjust academic passage typography for marathon Reading comprehension."
          control={
            <GlassSegmentedControl<ReadingFontSize>
              value={examStudio.readingFontSize}
              onChange={(readingFontSize) => onUpdate({ readingFontSize })}
              layoutId="settingsReadingFontPill"
              options={[
                { id: 'Small', label: 'Small' },
                { id: 'Default', label: 'Default' },
                { id: 'Large', label: 'Large' },
                { id: 'Extra Large', label: 'Extra Large' },
              ]}
            />
          }
        />

        <SettingsRow
          label="Split-Pane Ratio"
          description="Balance passage width vs question list inside Reading exams."
          control={
            <GlassSegmentedControl<SplitPaneRatio>
              value={examStudio.splitPaneRatio}
              onChange={(splitPaneRatio) => onUpdate({ splitPaneRatio })}
              layoutId="settingsSplitRatioPill"
              options={[
                { id: '50/50', label: '50/50' },
                { id: '60/40 Passage Focus', label: '60/40 Passage Focus' },
              ]}
            />
          }
        />

        <SettingsRow
          label="SM-2 Spaced Repetition Daily Cap"
          description="Maximum flashcards queued per workspace review session."
          badge={
            <span className="px-2 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] text-[11px] font-semibold tabular-nums text-[#F59E0B]">
              {examStudio.srsDailyCap} cards/day
            </span>
          }
          control={
            <input
              type="range"
              min={10}
              max={60}
              step={5}
              value={examStudio.srsDailyCap}
              onChange={(e) => onUpdate({ srsDailyCap: Number(e.target.value) })}
              className="w-40 settings-range-slider"
              aria-label="SM-2 Spaced Repetition Daily Cap"
            />
          }
        />

        <SettingsRow
          label="Auto-add missed Vocabulary to SRS Deck"
          description="Automatically creates new SM-2 flashcards from Writing & Speaking corrections."
          control={
            <GlassToggleSwitch
              checked={examStudio.autoAddMissedVocabToSrs}
              onChange={(autoAddMissedVocabToSrs) =>
                onUpdate({ autoAddMissedVocabToSrs })
              }
              ariaLabel="Auto-add missed Vocabulary to SRS Deck"
            />
          }
        />
      </SettingsGroupCard>
    </div>
  );
};
