import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpen, ClipboardList, SlidersHorizontal, CheckCircle2 } from 'lucide-react';
import { LearningMethod } from './types';
import {
    EngagementGlassCard,
    EngagementSquircle,
    ENGAGEMENT_SPRING,
} from '../shared/EngagementGlassPrimitives';

interface DiagnosticsSidebarProps {
    methods: LearningMethod[];
    selectedIds: string[];
    customFrameworkText: string;
    onSaveFramework: (text: string) => void;
}

const DiagnosticsSidebar: React.FC<DiagnosticsSidebarProps> = ({
    methods,
    selectedIds,
    customFrameworkText,
    onSaveFramework,
}) => {
    const [localText, setLocalText] = useState(customFrameworkText);
    const [saved, setSaved] = useState(false);
    const activeMethods = methods.filter((m) => selectedIds.includes(m.id));

    const handleSave = () => {
        onSaveFramework(localText);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    };

    return (
        <div className="space-y-5">
            {/* Active Course Building Blocks */}
            <EngagementGlassCard staggerIndex={0} className="rounded-[22px] p-5">
                <div className="flex items-center gap-3 mb-4">
                    <EngagementSquircle tone="amber" size="sm">
                        <BookOpen className="w-4 h-4" strokeWidth={1.75} />
                    </EngagementSquircle>
                    <div>
                        <h3 className="font-semibold text-zinc-100 text-sm">Active Building Blocks</h3>
                        <p className="text-[11px] text-zinc-400">Live cognitive stack</p>
                    </div>
                </div>

                {activeMethods.length === 0 ? (
                    <div className="eg-glass-well rounded-[14px] p-3.5">
                        <p className="text-xs text-zinc-400 italic">
                            No methods selected. Toggle methodologies to populate your learning stack.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        <AnimatePresence mode="popLayout">
                            {activeMethods.map((m) => (
                                <motion.div
                                    key={m.id}
                                    layout
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.96 }}
                                    transition={ENGAGEMENT_SPRING}
                                    className="eg-glass-well flex items-center gap-3 rounded-[14px] px-3.5 py-2.5 border-[#F59E0B]/20"
                                >
                                    <CheckCircle2 className="w-4 h-4 text-[#F59E0B] shrink-0" strokeWidth={1.75} />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-zinc-100 truncate">{m.name}</p>
                                        <p className="text-[10px] text-zinc-400 truncate mt-0.5">{m.applicationSpace}</p>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                        <div className="pt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                            <span>
                                {activeMethods.length} method{activeMethods.length !== 1 ? 's' : ''} active
                            </span>
                            <span className="text-[#F59E0B] font-medium">
                                {activeMethods.length === methods.length
                                    ? 'Full stack'
                                    : `${methods.length - activeMethods.length} more available`}
                            </span>
                        </div>
                    </div>
                )}
            </EngagementGlassCard>

            {/* Inject Custom Learning Rules */}
            <EngagementGlassCard staggerIndex={1} className="rounded-[22px] p-5">
                <div className="flex items-center gap-3 mb-4">
                    <EngagementSquircle tone="neutral" size="sm">
                        <ClipboardList className="w-4 h-4" strokeWidth={1.75} />
                    </EngagementSquircle>
                    <div>
                        <h3 className="font-semibold text-zinc-100 text-sm">Inject Custom Learning Rules</h3>
                        <p className="text-[11px] text-zinc-400">Prompt-level constraints</p>
                    </div>
                </div>

                <p className="text-xs text-zinc-400 mb-3 leading-relaxed">
                    Write markdown strings describing your personal learning workflows, preferences, or constraints.
                    These will be injected into course generation prompts.
                </p>

                <textarea
                    value={localText}
                    onChange={(e) => setLocalText(e.target.value)}
                    placeholder={`e.g. "I prefer visual explanations over text. For any new topic, first find a 3Blue1Brown-style animation, then read the paper, then implement from scratch."`}
                    className="eg-glass-well eg-scroll w-full h-28 rounded-[14px] px-4 py-3 text-xs sm:text-sm text-zinc-200 placeholder-zinc-500 resize-none focus:outline-none focus:border-[#F59E0B]/40 transition-colors"
                />

                <button
                    type="button"
                    onClick={handleSave}
                    disabled={localText === customFrameworkText && saved}
                    className="w-full mt-3 flex items-center justify-center gap-2 py-2.5 rounded-[14px] text-xs sm:text-sm font-semibold transition-colors bg-[#FAFAFA] hover:bg-zinc-200 text-[#090A0E] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                    {saved ? (
                        <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" strokeWidth={2} />
                            <span>Saved</span>
                        </>
                    ) : (
                        <>
                            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                            <span>Save Framework Rules</span>
                        </>
                    )}
                </button>
            </EngagementGlassCard>
        </div>
    );
};

export default DiagnosticsSidebar;
