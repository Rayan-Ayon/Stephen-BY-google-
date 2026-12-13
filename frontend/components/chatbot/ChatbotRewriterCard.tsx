import React, { useState, useCallback } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  Award,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';
import type { RewriterResultPayload } from '@/services/chatbotService';
import { SquircleIcon } from './LiquidGlassPrimitives';
import './chatbotMotion.css';

interface ChatbotRewriterCardProps {
  result: RewriterResultPayload;
}

const TASK_LABELS: Record<string, string> = {
  task2: 'Writing Task 2',
  academic_task1: 'Academic Task 1',
  gt_task1: 'GT Task 1',
};

const CRITERION_LABELS: Array<{
  key: 'tr' | 'cc' | 'lr' | 'gra';
  short: string;
  label: string;
}> = [
  { key: 'tr', short: 'TR / TA', label: 'Task Response' },
  { key: 'cc', short: 'CC', label: 'Coherence & Cohesion' },
  { key: 'lr', short: 'LR', label: 'Lexical Resource' },
  { key: 'gra', short: 'GRA', label: 'Grammar Range' },
];

export const ChatbotRewriterCard: React.FC<ChatbotRewriterCardProps> = ({ result }) => {
  const [copied, setCopied] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showDiff, setShowDiff] = useState(false);

  const handlePointerMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = `${e.clientX - rect.left}px`;
    const y = `${e.clientY - rect.top}px`;
    e.currentTarget.style.setProperty('--sheen-x', x);
    e.currentTarget.style.setProperty('--sheen-y', y);
  }, []);

  const copyTargetText =
    result.mode === 'diagnostic' ? result.data.band_9_full_text : result.data.full_text;

  const handleCopyRewrite = async () => {
    if (!copyTargetText) return;
    try {
      await navigator.clipboard.writeText(copyTargetText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const taskLabel = TASK_LABELS[result.taskType] || 'IELTS Writing';

  if (result.mode === 'diagnostic') {
    const { data } = result;
    const collocations = data.high_yield_collocations || [];
    const hasDiff = Array.isArray(data.diff_chunks) && data.diff_chunks.length > 0;

    return (
      <div
        onMouseMove={handlePointerMove}
        className="lg-surface lg-pointer-sheen rounded-[22px] p-4 sm:p-5 space-y-4 bg-[#121419]/85"
      >
        {/* Header Bar */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <SquircleIcon tone="emerald" size="md">
              <Sparkles className="w-4 h-4" strokeWidth={1.75} />
            </SquircleIcon>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[14px] font-semibold tracking-[-0.015em] text-[#F4F4F5]">
                  AI Rewriter · Band {result.targetBand} Upgrade
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-400/[0.12] text-emerald-300 border border-emerald-300/[0.2] tabular-nums">
                  Current {data.overall_band.toFixed(1)}
                </span>
              </div>
              <p className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                {taskLabel} · Lexical {Math.round(data.lexical_index || 0)}% · Complexity{' '}
                {Math.round(data.complexity_ratio || 0)}%
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyRewrite}
            className={`chatbot-spring-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer border ${
              copied
                ? 'bg-emerald-400/[0.16] text-emerald-200 border-emerald-300/30'
                : 'lg-recessed text-[#F4F4F5] hover:bg-white/[0.1]'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300 scale-110 transition-transform" strokeWidth={2.25} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Copy Rewrite</span>
              </>
            )}
          </button>
        </div>

        {/* 4-Pillar Criteria Scores */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {CRITERION_LABELS.map((c) => {
            const detail = data.criteria_scores?.[c.key];
            if (!detail) return null;
            return (
              <div
                key={c.key}
                className="lg-recessed rounded-[14px] px-3 py-2.5 flex flex-col justify-between gap-1"
                title={detail.feedback}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9CA3AF]">
                    {c.short}
                  </span>
                  <span className="text-[13.5px] font-semibold text-[#F4F4F5] tabular-nums">
                    {detail.score.toFixed(1)}
                  </span>
                </div>
                <p className="text-[11px] text-[#9CA3AF] line-clamp-2 leading-snug">
                  {detail.feedback}
                </p>
              </div>
            );
          })}
        </div>

        {/* Rewrite / Diff Body */}
        <div className="lg-recessed rounded-[16px] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-300/90">
              Band {result.targetBand} Polished Version
            </span>
            {hasDiff && (
              <button
                type="button"
                onClick={() => setShowDiff((v) => !v)}
                className="chatbot-spring-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[11px] font-medium text-[#D4D4D8] cursor-pointer"
              >
                <Layers className="w-3 h-3" strokeWidth={1.75} />
                <span>{showDiff ? 'Clean Rewrite' : 'View Diff'}</span>
              </button>
            )}
          </div>

          {showDiff && hasDiff ? (
            <div className="text-[13.5px] leading-[1.72] text-[#E4E4F7] whitespace-pre-wrap">
              {data.diff_chunks.map((chunk, i) => {
                if (chunk.type === 'removed') {
                  return (
                    <span
                      key={i}
                      title={chunk.explanation}
                      className="line-through decoration-rose-400/80 text-rose-300/75 bg-rose-500/10 px-1 rounded mx-0.5"
                    >
                      {chunk.text}
                    </span>
                  );
                }
                if (chunk.type === 'added') {
                  return (
                    <span
                      key={i}
                      title={chunk.explanation}
                      className="text-emerald-200 bg-emerald-400/15 border-b border-emerald-400/40 px-1 rounded mx-0.5"
                    >
                      {chunk.text}
                    </span>
                  );
                }
                return <span key={i}>{chunk.text}</span>;
              })}
            </div>
          ) : (
            <div className="text-[14px] leading-[1.72] text-[#F4F4F5] whitespace-pre-wrap">
              {data.band_9_full_text}
            </div>
          )}
        </div>

        {/* High-Yield Collocations */}
        {collocations.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9CA3AF]">
              High-Yield Collocations
            </span>
            <div className="flex flex-wrap gap-1.5">
              {collocations.slice(0, 10).map((col, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-full lg-recessed text-[11.5px] font-medium text-[#E4E4E7]"
                >
                  {col}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Expandable Examiner Fixes */}
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="chatbot-spring-btn w-full flex items-center justify-between px-3 py-2 rounded-[12px] bg-white/[0.04] hover:bg-white/[0.07] text-[12px] font-medium text-[#D4D4D8] cursor-pointer"
        >
          <span>Examiner Criterion Fixes</span>
          {showDetails ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#9CA3AF]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
          )}
        </button>

        {showDetails && (
          <div className="space-y-2 pt-0.5">
            {CRITERION_LABELS.map((c) => {
              const detail = data.criteria_scores?.[c.key];
              if (!detail || !detail.fixes?.length) return null;
              return (
                <div key={c.key} className="lg-recessed rounded-[14px] p-3 space-y-1">
                  <div className="text-[11.5px] font-semibold text-[#F4F4F5]">
                    {c.label} ({detail.score.toFixed(1)})
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[12px] text-[#9CA3AF]">
                    {detail.fixes.map((fix, fIdx) => (
                      <li key={fIdx}>{fix}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Model Answer Mode (Question Paper Image or Prompt)
  const { data } = result;
  const collocations = data.key_collocations || [];
  const annotations = data.why_scores_band_9 || [];

  return (
    <div
      onMouseMove={handlePointerMove}
      className="lg-surface lg-pointer-sheen rounded-[22px] p-4 sm:p-5 space-y-4 bg-[#121419]/85"
    >
      {/* Header Bar */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <SquircleIcon tone="sky" size="md">
            <Award className="w-4 h-4" strokeWidth={1.75} />
          </SquircleIcon>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[14px] font-semibold tracking-[-0.015em] text-[#F4F4F5]">
                AI Rewriter · Band {result.targetBand} Model Answer
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-sky-400/[0.12] text-sky-300 border border-sky-300/[0.2] tabular-nums">
                {data.word_count} words
              </span>
            </div>
            <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 truncate max-w-[440px]">
              {taskLabel} · {data.prompt_summary}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyRewrite}
          className={`chatbot-spring-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer border ${
            copied
              ? 'bg-emerald-400/[0.16] text-emerald-200 border-emerald-300/30'
              : 'lg-recessed text-[#F4F4F5] hover:bg-white/[0.1]'
          }`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-300 scale-110 transition-transform" strokeWidth={2.25} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Copy Answer</span>
            </>
          )}
        </button>
      </div>

      {/* Extracted Data Trends (if chart/diagram) */}
      {data.extracted_data_trends && data.extracted_data_trends.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {data.extracted_data_trends.map((trend, idx) => (
            <span
              key={idx}
              className="px-2.5 py-1 rounded-full bg-sky-400/[0.08] border border-sky-300/[0.16] text-[11.5px] text-sky-200"
            >
              {trend}
            </span>
          ))}
        </div>
      )}

      {/* Full Band 9 Model Text */}
      <div className="lg-recessed rounded-[16px] p-3.5 sm:p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-sky-300/90">
          <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Model Response</span>
        </div>
        <div className="text-[14px] leading-[1.72] text-[#F4F4F5] whitespace-pre-wrap">
          {data.full_text}
        </div>
      </div>

      {/* Key Collocations */}
      {collocations.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9CA3AF]">
            Key Band 9 Collocations
          </span>
          <div className="flex flex-wrap gap-1.5">
            {collocations.slice(0, 10).map((col, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded-full lg-recessed text-[11.5px] font-medium text-[#E4E4E7]"
              >
                {col}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Syntactic Upgrades Toggle */}
      {annotations.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="chatbot-spring-btn w-full flex items-center justify-between px-3 py-2 rounded-[12px] bg-white/[0.04] hover:bg-white/[0.07] text-[12px] font-medium text-[#D4D4D8] cursor-pointer"
          >
            <span>Syntactic Upgrades & Examiner Rationale ({annotations.length})</span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5 text-[#9CA3AF]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
            )}
          </button>

          {showDetails && (
            <div className="space-y-2 pt-0.5">
              {annotations.map((ann, idx) => (
                <div key={idx} className="lg-recessed rounded-[14px] p-3 space-y-1">
                  <div className="text-[12px] font-semibold text-[#F4F4F5]">{ann.feature}</div>
                  {ann.example && (
                    <p className="text-[12px] italic text-emerald-300/90">“{ann.example}”</p>
                  )}
                  <p className="text-[12px] text-[#9CA3AF] leading-relaxed">{ann.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ChatbotRewriterCard;
