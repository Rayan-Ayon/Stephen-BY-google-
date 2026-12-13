import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Headphones,
  Mic,
  RefreshCw,
  Save,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  listOrgSubmissions,
  submitOrgReview,
  UnifiedOrgSubmission,
} from '../../../services/orgService';
import {
  LIQUID_SPRING,
  LiquidGlassCard,
  SquircleIcon,
} from '../EnterpriseGlassPrimitives';

interface UnifiedEvaluationStudioProps {
  initialSubmissionId?: string | null;
}

const BAND_OPTIONS = [4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];

export const UnifiedEvaluationStudio: React.FC<UnifiedEvaluationStudioProps> = ({
  initialSubmissionId,
}) => {
  const [submissions, setSubmissions] = useState<UnifiedOrgSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState<'all' | 'writing' | 'speaking' | 'listening' | 'reading'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ai_graded' | 'teacher_verified'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(initialSubmissionId || null);

  const [overrideBand, setOverrideBand] = useState<string>('7.0');
  const [teacherFeedback, setTeacherFeedback] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const loadSubmissions = async () => {
    setLoading(true);
    try {
      const res = await listOrgSubmissions({
        module: moduleFilter,
        review_status: statusFilter,
        limit: 100,
      });
      const list = res.submissions || [];
      setSubmissions(list);
      if (list.length > 0) {
        const preferred =
          (initialSubmissionId && list.find((s) => s.submission_id === initialSubmissionId || s.id === initialSubmissionId)) ||
          list.find((s) => s.id === selectedId) ||
          list[0];
        setSelectedId(preferred.id);
      } else {
        setSelectedId(null);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load cohort submissions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubmissions();
  }, [moduleFilter, statusFilter]);

  const selected = submissions.find((s) => s.id === selectedId) || null;

  useEffect(() => {
    if (!selected) return;
    const defaultBand =
      selected.teacher_override_band ?? selected.ai_band ?? 6.5;
    setOverrideBand(String(Number(defaultBand).toFixed(1)));
    setTeacherFeedback(selected.teacher_feedback || '');
  }, [selected?.id]);

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const parsedBand = parseFloat(overrideBand);
    if (Number.isNaN(parsedBand) || parsedBand < 0 || parsedBand > 9) {
      toast.error('Enter a valid IELTS band between 0.0 and 9.0.');
      return;
    }

    setSaving(true);
    try {
      const res = await submitOrgReview({
        submission_table: selected.submission_table,
        submission_id: selected.submission_id,
        teacher_override_band: parsedBand,
        teacher_feedback: teacherFeedback.trim(),
      });

      const updatedRow = res.submission || {};
      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === selected.id
            ? {
                ...item,
                teacher_override_band: parsedBand,
                effective_band: parsedBand,
                teacher_feedback: teacherFeedback.trim(),
                review_status: 'teacher_verified',
                reviewed_by_email: updatedRow.reviewed_by_email || item.reviewed_by_email,
                reviewed_at: updatedRow.reviewed_at || new Date().toISOString(),
              }
            : item
        )
      );
      toast.success('Teacher override & feedback synced to Student Panel!');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save teacher review.');
    } finally {
      setSaving(false);
    }
  };

  const renderModuleIcon = (mod: string) => {
    switch (mod) {
      case 'writing':
        return <FileText className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />;
      case 'speaking':
        return <Mic className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} />;
      case 'listening':
        return <Headphones className="w-3.5 h-3.5 text-sky-400" strokeWidth={1.75} />;
      case 'reading':
        return <BookOpen className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />;
      default:
        return <FileText className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <LiquidGlassCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">Evaluation Studio</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Review real joined student attempts, override AI bands, and sync instructor notes directly to the student.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center lg-well rounded-full p-1 text-xs">
            {(['all', 'writing', 'speaking', 'listening', 'reading'] as const).map((mod) => {
              const active = moduleFilter === mod;
              return (
                <button
                  key={mod}
                  type="button"
                  onClick={() => setModuleFilter(mod)}
                  className={`relative px-3 py-1 rounded-full capitalize font-semibold transition-colors ${
                    active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="evalStudioModulePill"
                      transition={LIQUID_SPRING}
                      className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{mod}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center lg-well rounded-full p-1 text-xs">
            {[
              { id: 'all', label: 'All' },
              { id: 'ai_graded', label: 'Needs Review' },
              { id: 'teacher_verified', label: 'Verified' },
            ].map((st) => {
              const active = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id as any)}
                  className={`relative px-3 py-1 rounded-full font-semibold transition-colors ${
                    active ? 'text-amber-200' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="evalStudioStatusPill"
                      transition={LIQUID_SPRING}
                      className="absolute inset-0 rounded-full bg-amber-500/20 border border-amber-400/35"
                    />
                  )}
                  <span className="relative z-10">{st.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={loadSubmissions}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full lg-btn-glass text-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            Refresh
          </button>
        </div>
      </LiquidGlassCard>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Queue */}
        <LiquidGlassCard className="lg:col-span-4 overflow-hidden flex flex-col max-h-[680px]">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Student Submissions
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {submissions.length} items
            </span>
          </div>

          <div className="flex-1 overflow-y-auto lg-scroll divide-y divide-white/[0.06]">
            {loading ? (
              <div className="p-8 text-center text-xs text-zinc-400">Loading submissions...</div>
            ) : submissions.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                No submissions found for this filter. Invite students and have them complete a mock test or drill.
              </div>
            ) : (
              submissions.map((item) => {
                const isActive = selected?.id === item.id;
                const verified = item.review_status === 'teacher_verified';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      isActive
                        ? 'bg-amber-500/12 border-l-2 border-[#F59E0B]'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-300">
                        {renderModuleIcon(item.module)}
                        {item.module}
                      </span>
                      {verified ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                          <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
                          <Clock className="w-3 h-3" strokeWidth={1.75} />
                          AI Graded
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-white truncate">{item.student_name}</p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {item.batch_name} · {item.title}
                    </p>

                    <div className="flex items-center justify-between mt-2 text-[11px]">
                      <span className="text-zinc-500 tabular-nums">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-white">
                        Band {item.effective_band != null ? item.effective_band.toFixed(1) : '—'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </LiquidGlassCard>

        {/* Right Split Workspace: Student Work + Teacher Review Form */}
        <LiquidGlassCard className="lg:col-span-8 p-6">
          {!selected ? (
            <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center text-zinc-500 text-sm">
              Select a student submission from the queue to review and calibrate their score.
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Student Essay / Transcript / Attempt Details */}
              <div className="xl:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div>
                    <h3 className="text-base font-bold text-white">{selected.student_name}</h3>
                    <p className="text-xs text-zinc-400">
                      {selected.student_email} · {selected.batch_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.09] text-xs font-mono tabular-nums text-zinc-300">
                      AI Band:{' '}
                      <strong className="text-white">
                        {selected.ai_band != null ? selected.ai_band.toFixed(1) : 'N/A'}
                      </strong>
                    </span>
                    {selected.teacher_override_band != null && (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-xs font-mono tabular-nums text-emerald-300">
                        Override: <strong>{selected.teacher_override_band.toFixed(1)}</strong>
                      </span>
                    )}
                  </div>
                </div>

                {selected.module === 'writing' && (
                  <div className="space-y-4 max-h-[520px] overflow-y-auto lg-scroll pr-1">
                    {selected.details.task1_response && (
                      <div className="p-4 lg-card-inner space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Task 1 Response
                        </p>
                        {selected.details.task1_prompt && (
                          <p className="text-[11px] text-zinc-500 italic">
                            Prompt: {selected.details.task1_prompt}
                          </p>
                        )}
                        <p className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed">
                          {selected.details.task1_response}
                        </p>
                      </div>
                    )}

                    {selected.details.task2_response && (
                      <div className="p-4 lg-card-inner space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Task 2 Essay
                        </p>
                        {selected.details.task2_prompt && (
                          <p className="text-[11px] text-zinc-500 italic">
                            Prompt: {selected.details.task2_prompt}
                          </p>
                        )}
                        <p className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed">
                          {selected.details.task2_response}
                        </p>
                      </div>
                    )}

                    {!selected.details.task1_response && !selected.details.task2_response && (
                      <div className="p-4 lg-card-inner text-xs text-zinc-300">
                        {selected.content_preview || 'No essay body stored.'}
                      </div>
                    )}
                  </div>
                )}

                {selected.module === 'speaking' && (
                  <div className="space-y-4 max-h-[520px] overflow-y-auto lg-scroll pr-1">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Fluency', val: selected.details.fluency_score },
                        { label: 'Lexical', val: selected.details.lexical_score },
                        { label: 'Grammar', val: selected.details.grammar_score },
                        { label: 'Pronunciation', val: selected.details.pronunciation_score },
                      ].map((c) => (
                        <div
                          key={c.label}
                          className="p-2.5 lg-card-inner text-center"
                        >
                          <p className="text-[10px] uppercase text-zinc-500">{c.label}</p>
                          <p className="text-sm font-bold tabular-nums text-white mt-0.5">
                            {c.val != null ? Number(c.val).toFixed(1) : '—'}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 lg-card-inner space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Speaking Transcript / Session Log
                      </p>
                      {Array.isArray(selected.details.transcript) ? (
                        <div className="space-y-2">
                          {selected.details.transcript.map((turn: any, idx: number) => (
                            <div
                              key={idx}
                              className="text-xs p-2.5 rounded-xl lg-well"
                            >
                              <span className="font-bold text-[#F59E0B] uppercase text-[10px] mr-2">
                                {turn.role || turn.speaker || 'Speaker'}:
                              </span>
                              <span className="text-zinc-200">
                                {turn.text || turn.content || JSON.stringify(turn)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed">
                          {typeof selected.details.transcript === 'string'
                            ? selected.details.transcript
                            : selected.content_preview || 'Transcript unavailable.'}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {selected.module !== 'writing' && selected.module !== 'speaking' && (
                  <div className="p-4 lg-card-inner space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Exam Attempt Telemetry
                    </p>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="p-3 rounded-[14px] lg-well">
                        <p className="text-[10px] text-zinc-500 uppercase">Correct</p>
                        <p className="text-sm font-bold tabular-nums text-white">
                          {selected.details.correct_count ?? '—'} / {selected.details.total_questions ?? '—'}
                        </p>
                      </div>
                      <div className="p-3 rounded-[14px] lg-well">
                        <p className="text-[10px] text-zinc-500 uppercase">AI Band</p>
                        <p className="text-sm font-bold tabular-nums text-emerald-400">
                          {selected.ai_band != null ? selected.ai_band.toFixed(1) : '—'}
                        </p>
                      </div>
                      <div className="p-3 rounded-[14px] lg-well">
                        <p className="text-[10px] text-zinc-500 uppercase">Duration</p>
                        <p className="text-sm font-bold tabular-nums text-white">
                          {selected.details.time_spent_seconds != null
                            ? `${Math.round(Number(selected.details.time_spent_seconds) / 60)}m`
                            : '—'}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-300">{selected.title}</p>
                  </div>
                )}
              </div>

              {/* Teacher Override & Sync Panel */}
              <div className="xl:col-span-5">
                <form
                  onSubmit={handleSaveReview}
                  className="lg-card-inner p-5 space-y-4"
                >
                  <div className="flex items-center gap-2.5">
                    <SquircleIcon tone="emerald" size="xs">
                      <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </SquircleIcon>
                    <h4 className="text-sm font-bold text-white">Teacher Score Override</h4>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                      Verified Band Score
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      {BAND_OPTIONS.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setOverrideBand(b.toFixed(1))}
                          className={`px-2.5 py-1 rounded-full text-xs font-mono tabular-nums font-semibold border transition-colors ${
                            Number(overrideBand) === b
                              ? 'bg-[#F59E0B] border-amber-400 text-[#090A0E]'
                              : 'bg-white/[0.05] border-white/[0.09] text-zinc-300 hover:bg-white/[0.10]'
                          }`}
                        >
                          {b.toFixed(1)}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="9"
                      value={overrideBand}
                      onChange={(e) => setOverrideBand(e.target.value)}
                      className="w-full lg-input rounded-xl px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                      Instructor Feedback (Visible to Student)
                    </label>
                    <textarea
                      rows={6}
                      required
                      value={teacherFeedback}
                      onChange={(e) => setTeacherFeedback(e.target.value)}
                      placeholder="Write specific rubric guidance, grammar corrections, or action items for this student..."
                      className="w-full lg-input rounded-xl p-3 text-xs resize-none"
                    />
                  </div>

                  {selected.reviewed_by_email && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-[11px] text-emerald-300 flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Last verified by {selected.reviewed_by_email}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full py-2.5 px-4 rounded-xl lg-btn-primary text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {saving ? 'Saving & Syncing...' : 'Save & Sync to Student'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
};

export default UnifiedEvaluationStudio;
