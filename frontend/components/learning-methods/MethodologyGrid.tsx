import React from 'react';
import { motion } from 'framer-motion';
import { Video, CheckCircle2, Layers } from 'lucide-react';
import { LearningMethod, MethodCategory } from './types';
import {
    EngagementGlassCard,
    EngagementSquircle,
    ENGAGEMENT_SPRING,
    type EngagementSquircleTone,
} from '../shared/EngagementGlassPrimitives';

export const seedMethods: LearningMethod[] = [
    {
        id: 'jit',
        name: 'Just-In-Time Learning',
        description: 'Acquire exactly the knowledge you need, right when you need it. Eliminate context-switching waste by pulling information on demand for immediate application — the modern alternative to "just-in-case" memorization.',
        ytVideoId: 'dUqRTWCdMt4',
        applicationSpace: 'Fast, contextual execution',
        isDefaultSelected: true,
        category: 'execution',
    },
    {
        id: 'feynman',
        name: 'The Feynman Technique',
        description: 'Explain a concept in plain language as if teaching a child. If you cannot simplify it, you do not understand it deeply. This exposes gaps in mental models and builds structural sensitivity to the subject.',
        ytVideoId: '_fqkX2bWzXs',
        applicationSpace: 'Deep structural understanding',
        isDefaultSelected: true,
        category: 'deconstruction',
    },
    {
        id: 'first-principles',
        name: 'First-Principles Deconstruction',
        description: 'Break complex systems down to their fundamental truths, then rebuild from the ground up. Used by engineers at SpaceX and Tesla to bypass analogy-based thinking and discover novel solutions.',
        ytVideoId: '1epR3dT4uAE',
        applicationSpace: 'Complex robotics/AI engineering',
        isDefaultSelected: false,
        category: 'deconstruction',
    },
    {
        id: 'project-based',
        name: 'Project-Based Compilation',
        description: 'Learn by building in public. Ship real artifacts — code, essays, models, designs — and let the feedback loop of creation, failure, and iteration drive mastery. Knowledge compiles through use.',
        ytVideoId: 'DLzxrzS0lwA',
        applicationSpace: 'Building in public',
        isDefaultSelected: true,
        category: 'compilation',
    },
];

const categoryMeta: Record<MethodCategory, { label: string; color: string; bg: string; tone: EngagementSquircleTone }> = {
    execution: { label: 'Execution', color: 'text-sky-300', bg: 'bg-sky-400/10 border-sky-400/20', tone: 'sky' },
    deconstruction: { label: 'Deconstruction', color: 'text-zinc-200', bg: 'bg-white/[0.07] border-white/[0.12]', tone: 'neutral' },
    compilation: { label: 'Compilation', color: 'text-[#F59E0B]', bg: 'bg-[#F59E0B]/10 border-[#F59E0B]/25', tone: 'amber' },
    synthesis: { label: 'Synthesis', color: 'text-emerald-300', bg: 'bg-emerald-400/10 border-emerald-400/20', tone: 'emerald' },
};

interface MethodologyGridProps {
    selectedIds: string[];
    onToggle: (id: string) => void;
    methods?: LearningMethod[];
}

const MethodologyGrid: React.FC<MethodologyGridProps> = ({ selectedIds, onToggle, methods = seedMethods }) => {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {methods.map((method, idx) => {
                const isSelected = selectedIds.includes(method.id);
                const cat = categoryMeta[method.category];
                return (
                    <EngagementGlassCard
                        key={method.id}
                        staggerIndex={idx}
                        interactive
                        className={`rounded-[22px] p-3.5 overflow-hidden flex flex-col gap-4 ${
                            isSelected
                                ? 'border-[#F59E0B]/40 shadow-[inset_0_1px_0_rgba(245,158,11,0.22),0_16px_40px_-18px_rgba(245,158,11,0.18)]'
                                : ''
                        }`}
                    >
                        {/* Concentric Inner YouTube Preview */}
                        <div className="relative w-full aspect-video rounded-[14px] overflow-hidden bg-black border border-white/[0.08]">
                            <iframe
                                src={`https://www.youtube.com/embed/${method.ytVideoId}`}
                                title={method.name}
                                className="w-full h-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                sandbox="allow-same-origin allow-scripts allow-presentation"
                            />
                        </div>

                        {/* Body */}
                        <div className="px-1.5 pb-1.5 flex-1 flex flex-col justify-between gap-3">
                            <div className="space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1.5">
                                            <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${cat.bg} ${cat.color}`}>
                                                <Layers className="w-3 h-3" strokeWidth={1.75} />
                                                {cat.label}
                                            </span>
                                        </div>
                                        <h3 className="font-semibold text-zinc-100 text-sm leading-snug">{method.name}</h3>
                                        {method.tagline && (
                                            <p className="font-medium text-[#F59E0B]/90 text-[11px] leading-snug mt-1">
                                                {method.tagline}
                                            </p>
                                        )}
                                    </div>

                                    {/* Tactile Liquid Glass Toggle Switch */}
                                    <button
                                        type="button"
                                        onClick={() => onToggle(method.id)}
                                        aria-label={`Toggle ${method.name}`}
                                        aria-pressed={isSelected}
                                        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 border cursor-pointer ${
                                            isSelected
                                                ? 'bg-[#F59E0B] border-amber-300/40'
                                                : 'eg-glass-well border-white/[0.12]'
                                        }`}
                                    >
                                        <motion.div
                                            layout
                                            transition={ENGAGEMENT_SPRING}
                                            className={`absolute top-0.5 w-4.5 h-4.5 rounded-full shadow-sm ${
                                                isSelected ? 'left-[22px] bg-[#090A0E]' : 'left-0.5 bg-zinc-300'
                                            }`}
                                            style={{ width: 18, height: 18 }}
                                        />
                                    </button>
                                </div>

                                <p className="text-zinc-400 text-xs leading-relaxed">
                                    {method.description}
                                </p>
                            </div>

                            {/* Recessed Takeaway / Application Callout */}
                            <div className="eg-glass-well rounded-[14px] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0 text-zinc-300">
                                    <EngagementSquircle tone={isSelected ? 'amber' : 'neutral'} size="xs">
                                        <Video className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </EngagementSquircle>
                                    <span className="truncate text-[11px] font-medium">{method.applicationSpace}</span>
                                </div>
                                {isSelected && (
                                    <span className="inline-flex items-center gap-1 text-[#F59E0B] text-[11px] font-semibold shrink-0">
                                        <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                        Active
                                    </span>
                                )}
                            </div>
                        </div>
                    </EngagementGlassCard>
                );
            })}
        </div>
    );
};

export default MethodologyGrid;
