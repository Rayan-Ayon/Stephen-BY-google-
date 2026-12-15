import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  MapPin,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { CalendarEventCategory, CohortCalendarEvent } from './cohortTypes';
import {
  GlassDraggableModal,
  GlassSegmentedControl,
  GlassSurface,
} from './CohortGlassPrimitives';

interface CohortCalendarViewProps {
  events: CohortCalendarEvent[];
  searchQuery: string;
  onToggleRsvp: (eventId: string) => void;
  onToggleReminder: (eventId: string) => void;
  onToggleEventPrepTask?: (eventId: string, prepId: string) => void;
}

const CATEGORY_DOT_CLASS: Record<CalendarEventCategory, string> = {
  'Live Class': 'bg-[#22C55E]',
  'Mock Exam': 'bg-[#F59E0B]',
  'Speaking Clinic': 'bg-[#38BDF8]',
  'Submission Deadline': 'bg-[#F87171]',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const CohortCalendarView: React.FC<CohortCalendarViewProps> = ({
  events,
  searchQuery,
  onToggleRsvp,
  onToggleReminder,
  onToggleEventPrepTask,
}) => {
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const q = searchQuery.trim().toLowerCase();
  const filteredEvents = useMemo(() => {
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q) ||
        ev.instructor.toLowerCase().includes(q)
    );
  }, [events, q]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  };

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CohortCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.dateIso) || [];
      list.push(ev);
      map.set(ev.dateIso, list);
    }
    return map;
  }, [filteredEvents]);

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-[#F4F4F5]">{monthLabel}</h1>
          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => shiftMonth(-1)}
              className="w-8 h-8 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => shiftMonth(1)}
              className="w-8 h-8 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            </motion.button>
          </div>
        </div>

        <GlassSegmentedControl
          value={viewMode}
          onChange={setViewMode}
          layoutId="cohortCalendarModePill"
          options={[
            { id: 'month', label: 'Month', icon: <CalendarIcon className="w-3.5 h-3.5" strokeWidth={1.75} /> },
            { id: 'list', label: 'Upcoming', icon: <List className="w-3.5 h-3.5" strokeWidth={1.75} /> },
          ]}
        />
      </div>

      {/* Category Dot Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[#A1A1AA]">
        {(Object.keys(CATEGORY_DOT_CLASS) as CalendarEventCategory[]).map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOT_CLASS[cat]}`} />
            <span>{cat}</span>
          </span>
        ))}
      </div>

      {viewMode === 'month' ? (
        <GlassSurface className="rounded-[22px] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-white/[0.08]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[#71717A] text-center"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {Array.from({ length: totalCells }).map((_, idx) => {
              const dayNum = idx - firstWeekday + 1;
              const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
              const dateIso = inMonth
                ? `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
                : '';
              const dayEvents = inMonth ? eventsByDate.get(dateIso) || [] : [];
              const isToday = dateIso === todayIso;

              return (
                <div
                  key={idx}
                  className={`min-h-[106px] p-2 border-b border-r border-white/[0.06] transition-colors ${
                    inMonth ? 'hover:bg-white/[0.02]' : 'bg-[#090A0E]/55'
                  }`}
                >
                  {inMonth && (
                    <>
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-xs font-medium tabular-nums px-1.5 py-0.5 rounded-md ${
                            isToday ? 'bg-[#F59E0B] text-[#0B0C0F] font-semibold' : 'text-[#A1A1AA]'
                          }`}
                        >
                          {dayNum}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {dayEvents.map((ev) => (
                          <motion.button
                            key={ev.id}
                            type="button"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.97 }}
                            onClick={() => setSelectedEventId(ev.id)}
                            className="w-full px-2 py-1 rounded-[8px] cohort-glass-well hover:border-white/[0.16] text-left flex items-center gap-1.5 transition-colors"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${CATEGORY_DOT_CLASS[ev.category]}`}
                            />
                            <span className="text-[11px] text-[#F4F4F5] truncate">{ev.title}</span>
                          </motion.button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </GlassSurface>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((ev, idx) => (
            <GlassSurface
              key={ev.id}
              interactive
              staggerIndex={idx}
              onClick={() => setSelectedEventId(ev.id)}
              className="rounded-[22px] p-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-[14px] cohort-glass-well flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] uppercase text-[#71717A]">
                    {new Date(`${ev.dateIso}T00:00:00`).toLocaleDateString(undefined, { month: 'short' })}
                  </span>
                  <span className="text-sm font-semibold text-[#F4F4F5] tabular-nums">
                    {ev.dateIso.split('-')[2]}
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOT_CLASS[ev.category]}`} />
                    <span className="text-xs text-[#A1A1AA]">{ev.category}</span>
                    <span className="text-xs text-[#71717A]">· {ev.timeLabel}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#F4F4F5] mt-1">{ev.title}</h3>
                  <p className="text-xs text-[#71717A] mt-0.5">{ev.instructor}</p>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleRsvp(ev.id);
                  toast.success(ev.rsvped ? 'RSVP removed' : `Confirmed seat for ${ev.title}`);
                }}
                className={`h-8 px-3.5 rounded-full text-xs font-medium border transition-colors ${
                  ev.rsvped
                    ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                    : 'cohort-glass-well text-[#F4F4F5] hover:border-white/[0.16]'
                }`}
              >
                {ev.rsvped ? 'Going' : 'RSVP'}
              </motion.button>
            </GlassSurface>
          ))}
        </div>
      )}

      {/* Event Detail Draggable Modal */}
      <GlassDraggableModal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEventId(null)}
        maxWidthClass="max-w-lg"
      >
        {selectedEvent && (
          <div className="flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs text-[#A1A1AA]">
                <span className={`w-2 h-2 rounded-full ${CATEGORY_DOT_CLASS[selectedEvent.category]}`} />
                <span>{selectedEvent.category}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEventId(null)}
                className="text-[#71717A] hover:text-[#F4F4F5]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <h2 className="text-lg font-semibold text-[#F4F4F5]">{selectedEvent.title}</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#A1A1AA]">
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span>
                    {selectedEvent.dateIso} · {selectedEvent.timeLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <User className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span>{selectedEvent.instructor}</span>
                </div>
                {selectedEvent.meetingLink && (
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <MapPin className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                    <span>{selectedEvent.meetingLink}</span>
                  </div>
                )}
              </div>

              <p className="text-sm text-[#A1A1AA] leading-relaxed">{selectedEvent.description}</p>

              <div className="rounded-[14px] cohort-glass-well p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Before Event Prep
                </p>
                {selectedEvent.prep_checklist && selectedEvent.prep_checklist.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedEvent.prep_checklist.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onToggleEventPrepTask?.(selectedEvent.id, item.id)}
                        className="w-full flex items-center gap-2.5 text-left text-xs text-[#F4F4F5] hover:opacity-90"
                      >
                        <span
                          className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 ${
                            item.completed
                              ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0B0C0F]'
                              : 'border-white/[0.22]'
                          }`}
                        >
                          {item.completed && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                        </span>
                        <span className={item.completed ? 'line-through text-[#71717A]' : ''}>
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#F4F4F5] mt-1">{selectedEvent.prepTask}</p>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  onToggleReminder(selectedEvent.id);
                  toast.success(
                    selectedEvent.reminderSet ? 'Reminder removed' : 'Calendar reminder added'
                  );
                }}
                className={`h-9 px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  selectedEvent.reminderSet
                    ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                    : 'cohort-glass-well text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{selectedEvent.reminderSet ? 'Reminder Active' : 'Add Reminder'}</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  onToggleRsvp(selectedEvent.id);
                  toast.success(selectedEvent.rsvped ? 'RSVP cancelled' : 'RSVP confirmed');
                }}
                className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  selectedEvent.rsvped
                    ? 'cohort-glass-well text-[#F4F4F5]'
                    : 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F]'
                }`}
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
                <span>{selectedEvent.rsvped ? 'Going (Cancel)' : 'RSVP Going'}</span>
              </motion.button>
            </div>
          </div>
        )}
      </GlassDraggableModal>
    </div>
  );
};
