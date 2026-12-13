import React from 'react';
import { SettingsState } from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassToggleSwitch,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface NotificationsSettingsTabProps {
  notifications: SettingsState['notifications'];
  onUpdate: (patch: Partial<SettingsState['notifications']>) => void;
}

export const NotificationsSettingsTab: React.FC<NotificationsSettingsTabProps> = ({
  notifications,
  onUpdate,
}) => {
  return (
    <div className="space-y-6">
      <SettingsGroupCard
        title="Coaching & Community Alerts"
        description="Stay informed on instructor grading, live classes, and batch messages."
      >
        <SettingsRow
          label="Teacher Band Override & Written Feedback"
          description="Alert immediately when an instructor grades or overrides your essay or speaking score."
          control={
            <GlassToggleSwitch
              checked={notifications.teacherOverrides}
              onChange={(teacherOverrides) => onUpdate({ teacherOverrides })}
              ariaLabel="Teacher Band Override & Written Feedback"
            />
          }
        />

        <SettingsRow
          label="Pinned Instructor Directives & Announcements"
          description="Notify when faculty pins a new weekly assignment or cohort announcement."
          control={
            <GlassToggleSwitch
              checked={notifications.pinnedDirectives}
              onChange={(pinnedDirectives) => onUpdate({ pinnedDirectives })}
              ariaLabel="Pinned Instructor Directives"
            />
          }
        />

        <SettingsRow
          label="Live Class & Mock Exam Reminders"
          description="Send a pre-session alert before scheduled workshops and Cambridge mocks."
          control={
            <div className="flex items-center gap-2.5 flex-wrap">
              {notifications.liveClassReminders && (
                <GlassSegmentedControl<'15 mins before' | '1 hour before'>
                  value={notifications.reminderLeadTime}
                  onChange={(reminderLeadTime) => onUpdate({ reminderLeadTime })}
                  layoutId="settingsLeadTimePill"
                  options={[
                    { id: '15 mins before', label: '15 mins before' },
                    { id: '1 hour before', label: '1 hour before' },
                  ]}
                />
              )}
              <GlassToggleSwitch
                checked={notifications.liveClassReminders}
                onChange={(liveClassReminders) => onUpdate({ liveClassReminders })}
                ariaLabel="Live Class & Mock Exam Reminders"
              />
            </div>
          }
        />

        <SettingsRow
          label="Direct Messages & Cohort Replies"
          description="Notify on replies to your questions and direct messages from instructors or peers."
          control={
            <GlassToggleSwitch
              checked={notifications.directMessagesReplies}
              onChange={(directMessagesReplies) =>
                onUpdate({ directMessagesReplies })
              }
              ariaLabel="Direct Messages & Cohort Replies"
            />
          }
        />
      </SettingsGroupCard>

      <SettingsGroupCard
        title="Personal Study Discipline"
        description="Build consistent daily practice without breaking your streak."
      >
        <SettingsRow
          label="Daily Streak Protection Reminder"
          description="Gentle evening nudge if you have not logged a practice activity yet."
          control={
            <div className="flex items-center gap-2.5">
              {notifications.dailyStreakReminder && (
                <input
                  type="time"
                  value={notifications.dailyStreakTime}
                  onChange={(e) => onUpdate({ dailyStreakTime: e.target.value })}
                  className="h-8 px-2.5 rounded-[10px] settings-glass-well text-xs text-[#F4F4F5] focus:outline-none [color-scheme:dark]"
                />
              )}
              <GlassToggleSwitch
                checked={notifications.dailyStreakReminder}
                onChange={(dailyStreakReminder) => onUpdate({ dailyStreakReminder })}
                ariaLabel="Daily Streak Protection Reminder"
              />
            </div>
          }
        />

        <SettingsRow
          label="Spaced Repetition Cards Due Digest"
          description="Morning notification summarizing due vocabulary & grammar flashcards."
          control={
            <GlassToggleSwitch
              checked={notifications.srsDueDigest}
              onChange={(srsDueDigest) => onUpdate({ srsDueDigest })}
              ariaLabel="Spaced Repetition Cards Due Digest"
            />
          }
        />

        <SettingsRow
          label="Weekly Band Progress Summary Email"
          description="Sunday digest comparing your 4-module averages and weekly study hours."
          control={
            <GlassToggleSwitch
              checked={notifications.weeklyProgressEmail}
              onChange={(weeklyProgressEmail) => onUpdate({ weeklyProgressEmail })}
              ariaLabel="Weekly Band Progress Summary Email"
            />
          }
        />
      </SettingsGroupCard>

      <SettingsGroupCard
        title="Quiet Hours"
        description="Mute non-urgent reminders overnight while preserving manual notifications."
      >
        <SettingsRow
          label="Enable Quiet Hours"
          description="Silence study nudges and community replies during scheduled rest hours."
          control={
            <GlassToggleSwitch
              checked={notifications.quietHoursEnabled}
              onChange={(quietHoursEnabled) => onUpdate({ quietHoursEnabled })}
              ariaLabel="Enable Quiet Hours"
            />
          }
        />

        {notifications.quietHoursEnabled && (
          <SettingsRow
            label="Quiet Window"
            description="Notifications resume automatically at the end time."
            control={
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <input
                  type="time"
                  value={notifications.quietHoursStart}
                  onChange={(e) => onUpdate({ quietHoursStart: e.target.value })}
                  className="h-8 px-2.5 rounded-[10px] settings-glass-well text-xs text-[#F4F4F5] focus:outline-none [color-scheme:dark]"
                />
                <span>→</span>
                <input
                  type="time"
                  value={notifications.quietHoursEnd}
                  onChange={(e) => onUpdate({ quietHoursEnd: e.target.value })}
                  className="h-8 px-2.5 rounded-[10px] settings-glass-well text-xs text-[#F4F4F5] focus:outline-none [color-scheme:dark]"
                />
              </div>
            }
          />
        )}
      </SettingsGroupCard>
    </div>
  );
};
