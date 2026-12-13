import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Compass, Sparkles, Layers, Cpu, Zap, GitMerge } from 'lucide-react';
import MethodologyGrid from './learning-methods/MethodologyGrid';
import DiagnosticsSidebar from './learning-methods/DiagnosticsSidebar';
import type { LearningMethod, MethodCategory } from './learning-methods/types';
import {
    EngagementAmbientField,
    EngagementGlassCard,
    EngagementSquircle,
    ENGAGEMENT_SPRING,
    ENGAGEMENT_TAB_SPRING,
} from './shared/EngagementGlassPrimitives';

type PillarFilter = 'all' | MethodCategory;

const PILLAR_TABS: {
    id: PillarFilter;
    label: string;
    step: string;
    takeaway: string;
    icon: React.ReactNode;
}[] = [
    {
        id: 'all',
        label: 'All Pillars',
        step: 'Overview',
        takeaway: 'Combine spaced lexical recall, live examiner stress-testing, mistake-vault drills, and syntactical flow into one cohesive Band 8.0+ cognitive stack.',
        icon: <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
        id: 'compilation',
        label: 'Compilation',
        step: 'Pillar 01',
        takeaway: 'Memory decays exponentially unless retrieved under timed pressure — SuperMemo-2 schedules collocations right before your recall threshold drops.',
        icon: <Layers className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
        id: 'deconstruction',
        label: 'Deconstruction',
        step: 'Pillar 02',
        takeaway: 'Hesitation comes from over-filtering ideas mid-sentence. Rapid examiner rebuttal trains spontaneous articulation under strict 60-second constraints.',
        icon: <Cpu className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
        id: 'execution',
        label: 'Execution',
        step: 'Pillar 03',
        takeaway: 'Raw mock scores plateau without error forensics. Converting missed Cambridge questions into targeted micro-drills eliminates recurring traps.',
        icon: <Zap className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
        id: 'synthesis',
        label: 'Synthesis',
        step: 'Pillar 04',
        takeaway: 'Band 8+ coherence relies on seamless logical bridging rather than memorized templates — master discourse markers and complex clause subordination.',
        icon: <GitMerge className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
];

const seedMethodsLm1: LearningMethod[] = [
    {
        id: 'lm1-spaced',
        name: 'Band 8+ Lexical Recall Matrix (SuperMemo-2)',
        tagline: 'Eliminating Vocabulary Decay During High-Stress Writing & Speaking',
        description: 'Trained on thousands of real test scenarios, this algorithm calculates your personal forgetting curve for complex academic collocations and topic-specific idioms. Never freeze during Writing Task 2 or Speaking Part 3 again.',
        ytVideoId: 'dUqRTWCdMt4',
        applicationSpace: 'Writing Task 2 & Speaking Part 3',
        isDefaultSelected: true,
        category: 'compilation',
    },
    {
        id: 'lm1-feynman-ai',
        name: 'Real-Time Speaking Speed & Fluency Conditioning',
        tagline: 'Simulating Examiner Interrogations & Eliminating Hesitation',
        description: 'An AI examiner challenges your positions in real time. It deconstructs weak arguments, flags filler words ("um", "ah", "basically"), and forces you to re-articulate complex abstract concepts under strict 60-second timers.',
        ytVideoId: '_fqkX2bWzXs',
        applicationSpace: 'Speaking Part 2 & Part 3',
        isDefaultSelected: true,
        category: 'deconstruction',
    },
    {
        id: 'lm1-active-recall',
        name: 'Cambridge Mock Ingestion & Mistake Vault',
        tagline: 'Transforming Failed Mock Drops into Muscle Memory',
        description: 'Upload any Cambridge Reading passage or failed essay correction. The system automatically converts your personal errors into rapid-fire active recall drills targeting True/False/Not Given traps and cohesion gaps.',
        ytVideoId: '1epR3dT4uAE',
        applicationSpace: 'Reading & Listening Traps',
        isDefaultSelected: true,
        category: 'execution',
    },
    {
        id: 'lm1-collocation',
        name: 'Cohesion & Advanced Syntactical Mastery Canvas',
        tagline: 'Shifting from Band 6.5 Structural Rigidness to Native-Level Flow',
        description: 'Immerse yourself in complex sentence structures, academic discourse markers, and natural collocations used by native speakers to ensure your Coherence & Cohesion marks hit the Band 8.5 ceiling.',
        ytVideoId: 'DLzxrzS0lwA',
        applicationSpace: 'Writing Task 1 & Task 2',
        isDefaultSelected: true,
        category: 'synthesis',
    },
];

const Lm1ManifestoPanel: React.FC<{ activePillar: PillarFilter }> = ({ activePillar }) => {
    const pillarMeta = PILLAR_TABS.find((p) => p.id === activePillar) || PILLAR_TABS[0];

    return (
        <EngagementGlassCard variant="floating" className="rounded-[22px] p-6 lg:p-8 space-y-6">
            <section>
                <div className="flex items-center gap-3 mb-4">
                    <EngagementSquircle tone="amber" size="md">
                        <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                    </EngagementSquircle>
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#F59E0B]">
                            Editorial Methodology · {pillarMeta.step}
                        </p>
                        <h2 className="text-lg sm:text-xl font-bold text-zinc-100 font-serif tracking-tight">
                            The Band 8.0 Crucible: Engineering Mastery from Trial
                        </h2>
                    </div>
                </div>

                <div className="space-y-3.5 text-zinc-300 text-sm leading-relaxed">
                    <p>
                        Achieving an enterprise Band 8.0+ is not a test of memory—it is a high-stakes endurance test under extreme time pressure. From late-night Task 2 essay rewrites to overcome grammar ceilings, to fighting hesitation spikes during live speaking simulation, this framework is engineered to break plateaus.
                    </p>
                    <p className="text-zinc-400">
                        We converted the grueling, 120-day journey of top candidates into 4 AI-driven cognitive execution routines.
                    </p>
                </div>
            </section>

            {/* Recessed Takeaway Callout */}
            <div className="eg-glass-well rounded-[14px] p-4 flex items-start gap-3 border-l-2 border-l-[#F59E0B]">
                <EngagementSquircle tone="amber" size="xs" className="mt-0.5">
                    {pillarMeta.icon}
                </EngagementSquircle>
                <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#F59E0B] mb-1">
                        {pillarMeta.label} Takeaway
                    </p>
                    <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                        {pillarMeta.takeaway}
                    </p>
                </div>
            </div>
        </EngagementGlassCard>
    );
};

const LearningMethods1View: React.FC = () => {
    const [selectedIds, setSelectedIds] = useState<string[]>(
        seedMethodsLm1.filter((m) => m.isDefaultSelected).map((m) => m.id)
    );
    const [customFrameworkText, setCustomFrameworkText] = useState('');
    const [activePillar, setActivePillar] = useState<PillarFilter>('all');

    const handleToggle = (id: string) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
    };

    const visibleMethods = useMemo(() => {
        if (activePillar === 'all') return seedMethodsLm1;
        return seedMethodsLm1.filter((m) => m.category === activePillar);
    }, [activePillar]);

    return (
        <div className="eg-shell flex-1 flex h-full overflow-hidden">
            <EngagementAmbientField />

            {/* Main: 8 cols */}
            <div className="relative z-10 flex-1 overflow-y-auto eg-scroll p-4 sm:p-6 lg:p-8 pt-20 sm:pt-24 space-y-6">
                <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3 mb-1">
                            <EngagementSquircle tone="amber" size="md">
                                <Compass className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h1 className="text-2xl font-bold text-zinc-100 font-serif tracking-tight">
                                    Learning Methods
                                </h1>
                                <p className="text-xs sm:text-sm text-zinc-400">
                                    Configure enterprise pedagogical workflows that shape how courses are generated and knowledge is internalized.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Interactive Pillar Navigation */}
                    <div
                        className="eg-glass-well inline-flex flex-wrap items-center gap-1 rounded-full p-1 w-fit"
                        role="tablist"
                        aria-label="Learning method pillars"
                    >
                        {PILLAR_TABS.map((pillar) => {
                            const active = activePillar === pillar.id;
                            return (
                                <button
                                    key={pillar.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setActivePillar(pillar.id)}
                                    className={`relative z-10 px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                        active ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                                    }`}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId="learningMethodStepPill"
                                            transition={ENGAGEMENT_TAB_SPRING}
                                            className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] -z-10"
                                        />
                                    )}
                                    <span className={active ? 'text-[#F59E0B]' : ''}>{pillar.icon}</span>
                                    <span>{pillar.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Smooth AnimatePresence Pillar Transition */}
                <AnimatePresence mode="wait">
                    <motion.div
                        key={activePillar}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={ENGAGEMENT_SPRING}
                        className="space-y-6"
                    >
                        <Lm1ManifestoPanel activePillar={activePillar} />
                        <MethodologyGrid
                            selectedIds={selectedIds}
                            onToggle={handleToggle}
                            methods={visibleMethods}
                        />
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* Sidebar: 4 cols */}
            <aside className="relative z-10 w-96 border-l border-white/[0.07] p-6 pt-24 overflow-y-auto eg-scroll hidden lg:block shrink-0 bg-[#090A0E]/60">
                <DiagnosticsSidebar
                    methods={seedMethodsLm1}
                    selectedIds={selectedIds}
                    customFrameworkText={customFrameworkText}
                    onSaveFramework={setCustomFrameworkText}
                />
            </aside>
        </div>
    );
};

export default LearningMethods1View;
