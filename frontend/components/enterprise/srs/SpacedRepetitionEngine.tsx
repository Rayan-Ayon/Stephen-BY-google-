import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import {
    applySupabaseWorkspaceFilter,
    getActiveWorkspaceTag,
    useWorkspace,
    WORKSPACES_UPDATED_EVENT,
} from '@/workspaceContext';
import {
    addDaysToKey,
    fetchAllStudentActivity,
    toLocalDateKey,
} from '@/services/streakService';

type SrsRating = 'again' | 'hard' | 'good' | 'easy';

interface SrsCardRecord {
    id: string;
    user_id: string;
    user_email?: string | null;
    org_id?: string | null;
    workspace_scope: 'personal' | 'enterprise';
    deck_name: string;
    front_text: string;
    back_text: string;
    example_sentence?: string | null;
    ease_factor: number;
    interval_days: number;
    repetitions: number;
    due_at: string;
    last_reviewed_at?: string | null;
    created_at?: string;
}

const STARTER_DECK_CARDS: Array<{
    deck_name: string;
    front_text: string;
    back_text: string;
    example_sentence: string;
}> = [
    {
        deck_name: 'Grammar Precision',
        front_text: 'Incorrect: "I am totally agree with this statement." — Fix the auxiliary collision.',
        back_text: '"I completely agree with this proposition." ("Agree" is a lexical verb, never preceded by "to be".)',
        example_sentence: 'I completely agree that renewable subsidies accelerate grid decarbonisation.',
    },
    {
        deck_name: 'Grammar Precision',
        front_text: 'Incorrect: "The number of participants were rising." — Fix subject-verb agreement.',
        back_text: '"The number of participants was rising." ("The number of + plural noun" takes a singular verb.)',
        example_sentence: 'The number of university applicants has climbed steadily since 2018.',
    },
    {
        deck_name: 'Grammar Precision',
        front_text: 'Incorrect: "Education is vital for improve society." — Fix preposition + verb form.',
        back_text: '"Education is vital for improving society." (Prepositions require the gerund "-ing" form.)',
        example_sentence: 'Public transit investment is essential for reducing urban congestion.',
    },
    {
        deck_name: 'Grammar Precision',
        front_text: 'Incorrect: "Recent researches and informations show..." — Fix uncountable nouns.',
        back_text: '"Recent empirical research and data indicate..." (Research, information, advice, and evidence never pluralize.)',
        example_sentence: 'Empirical evidence suggests that early bilingualism enhances executive control.',
    },
    {
        deck_name: 'Grammar Precision',
        front_text: 'Fix comma splice: "Tuition is costly, however, graduates earn more."',
        back_text: '"Tuition is costly; however, graduates earn more." (Conjunctive adverbs need a semicolon or period.)',
        example_sentence: 'Automation displaces routine roles; consequently, lifelong retraining is imperative.',
    },
    {
        deck_name: 'Band 8+ Lexical Upgrades',
        front_text: 'Upgrade: "Traffic is a big problem in cities."',
        back_text: '"Traffic congestion constitutes a pressing infrastructural challenge in metropolitan centers."',
        example_sentence: 'Air pollution remains a pressing public-health concern in rapidly industrialising cities.',
    },
    {
        deck_name: 'Band 8+ Lexical Upgrades',
        front_text: 'Upgrade: "Governments should make steps to fix climate change."',
        back_text: '"Governments should take decisive measures to mitigate climate change."',
        example_sentence: 'Municipal authorities must take immediate steps to curb single-use plastics.',
    },
    {
        deck_name: 'Band 8+ Lexical Upgrades',
        front_text: 'Upgrade: "Technology helps people to know more easily."',
        back_text: '"Digital platforms democratise access to specialised knowledge."',
        example_sentence: 'Open-access repositories democratise scholarly research across developing regions.',
    },
    {
        deck_name: 'Speaking Idioms & Fluency',
        front_text: 'Preposition trap: "She is responsible of managing the team" / "good in maths".',
        back_text: '"responsible for managing..." and "proficient at / good at mathematics".',
        example_sentence: 'Regional councils are responsible for maintaining local libraries.',
    },
    {
        deck_name: 'Speaking Idioms & Fluency',
        front_text: 'Upgrade Speaking opener: "Actually I think yes, in my opinion..."',
        back_text: '"To a large extent, I would argue that..." or "From my perspective, the primary driver is..."',
        example_sentence: 'To a large extent, remote work has reshaped urban housing demand.',
    },
    {
        deck_name: 'Academic Task 1 Verbs',
        front_text: 'Describe a sharp drop followed by stability (e.g., 45% -> 18% -> 18%).',
        back_text: '"Plummeted from 45% to 18%, before plateauing for the remainder of the period."',
        example_sentence: 'Coal consumption declined steeply after 2010 before plateauing at 12%.',
    },
    {
        deck_name: 'Cohesion & Reference',
        front_text: 'Avoid repetitive "Firstly, Secondly, Lastly" at the start of every paragraph.',
        back_text: 'Use referential chaining ("Such measures...", "This demographic shift...") & concessive openers ("While critics contend...").',
        example_sentence: 'This demographic shift places unprecedented fiscal pressure on pension funds.',
    },
];

const HEAT_TIERS = [
    'bg-white/5 border border-white/10',
    'bg-indigo-500/20 border border-indigo-500/30',
    'bg-indigo-500/45 border border-indigo-500/50',
    'bg-indigo-500/70 border border-indigo-500/80',
    'bg-gradient-to-br from-indigo-500 to-cyan-400 border border-cyan-400/70',
];

const RATING_META: Record<SrsRating, { label: string; hint: string; ring: string; text: string }> = {
    again: { label: 'Again', hint: '1 day', ring: 'border-red-500/60 bg-red-500/10 hover:bg-red-500/20', text: 'text-red-300' },
    hard: { label: 'Hard', hint: '1.2x', ring: 'border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20', text: 'text-amber-300' },
    good: { label: 'Good', hint: 'SM-2', ring: 'border-blue-500/60 bg-blue-500/10 hover:bg-blue-500/20', text: 'text-blue-300' },
    easy: { label: 'Easy', hint: '1.3x+', ring: 'border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/20', text: 'text-emerald-300' },
};

function computeNextSm2(card: SrsCardRecord, rating: SrsRating) {
    const ease = Number(card.ease_factor || 2.5);
    const reps = Number(card.repetitions || 0);
    const prevInterval = Math.max(1, Number(card.interval_days || 1));

    let nextEase = ease;
    let nextReps = reps;
    let nextInterval = 1;

    if (rating === 'again') {
        nextReps = 0;
        nextInterval = 1;
        nextEase = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    } else if (rating === 'hard') {
        nextReps = reps + 1;
        nextInterval = reps === 0 ? 1 : Math.max(2, Math.round(prevInterval * 1.2));
        nextEase = Math.max(1.3, Number((ease - 0.14).toFixed(2)));
    } else if (rating === 'good') {
        nextReps = reps + 1;
        nextInterval = reps === 0 ? 1 : reps === 1 ? 6 : Math.max(2, Math.round(prevInterval * ease));
    } else {
        nextReps = reps + 1;
        nextInterval = reps === 0 ? 4 : Math.max(3, Math.round(prevInterval * ease * 1.3));
        nextEase = Number((ease + 0.15).toFixed(2));
    }

    const now = new Date();
    const dueAt = new Date(now.getTime() + nextInterval * 86_400_000).toISOString();
    return {
        ease_factor: nextEase,
        interval_days: nextInterval,
        repetitions: nextReps,
        due_at: dueAt,
        last_reviewed_at: now.toISOString(),
    };
}

const SpacedRepetitionEngine: React.FC = () => {
    const { activeWorkspace } = useWorkspace();
    const [cards, setCards] = useState<SrsCardRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [seeding, setSeeding] = useState(false);
    const [selectedDeck, setSelectedDeck] = useState<string>('all');
    const [view, setView] = useState<'decks' | 'session'>('decks');
    const [sessionQueue, setSessionQueue] = useState<SrsCardRecord[]>([]);
    const [sessionIdx, setSessionIdx] = useState(0);
    const [showAnswer, setShowAnswer] = useState(false);
    const [savingRating, setSavingRating] = useState(false);
    const [activityDayCounts, setActivityDayCounts] = useState<Record<string, number>>({});
    const [dailyStreak, setDailyStreak] = useState(0);

    // Add card modal/drawer state
    const [showAddForm, setShowAddForm] = useState(false);
    const [newDeck, setNewDeck] = useState('Grammar Precision');
    const [newFront, setNewFront] = useState('');
    const [newBack, setNewBack] = useState('');
    const [newExample, setNewExample] = useState('');
    const [creatingCard, setCreatingCard] = useState(false);

    const loadCards = useCallback(async () => {
        setLoading(true);
        try {
            const [{ data: { session } }, activity] = await Promise.all([
                supabase.auth.getSession(),
                fetchAllStudentActivity().catch(() => null),
            ]);

            if (activity) {
                setDailyStreak(activity.summary.currentStreak);
                setActivityDayCounts(activity.summary.dayCounts || {});
            }

            const uid = session?.user?.id;
            if (!uid) {
                setCards([]);
                return;
            }

            const q = applySupabaseWorkspaceFilter(
                (supabase as any)
                    .from('srs_cards')
                    .select('*')
                    .eq('user_id', uid)
            ).order('due_at', { ascending: true });

            const { data, error } = await q.limit(300);
            if (error) {
                console.warn('[SRS] Query error:', error.message);
                setCards([]);
                return;
            }
            setCards(Array.isArray(data) ? data : []);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadCards();
        const onWs = () => {
            setView('decks');
            loadCards();
        };
        window.addEventListener(WORKSPACES_UPDATED_EVENT, onWs);
        return () => window.removeEventListener(WORKSPACES_UPDATED_EVENT, onWs);
    }, [loadCards]);

    const handleLoadStarterDeck = async () => {
        setSeeding(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user?.id) {
                toast.error('Please sign in to save flashcards.');
                return;
            }
            const wsTag = getActiveWorkspaceTag();
            const nowIso = new Date().toISOString();
            const rows = STARTER_DECK_CARDS.map((c) => ({
                user_id: session.user.id,
                user_email: session.user.email || null,
                org_id: wsTag.org_id,
                workspace_scope: wsTag.workspace_scope,
                deck_name: c.deck_name,
                front_text: c.front_text,
                back_text: c.back_text,
                example_sentence: c.example_sentence,
                ease_factor: 2.5,
                interval_days: 1,
                repetitions: 0,
                due_at: nowIso,
            }));

            const { error } = await (supabase as any).from('srs_cards').insert(rows);
            if (error) throw new Error(error.message);
            toast.success(`Loaded ${rows.length} IELTS starter flashcards into ${activeWorkspace.name}!`);
            await loadCards();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load starter deck.');
        } finally {
            setSeeding(false);
        }
    };

    const handleCreateCard = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newFront.trim() || !newBack.trim()) {
            toast.error('Both prompt (front) and correction/answer (back) are required.');
            return;
        }
        setCreatingCard(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user?.id) {
                toast.error('Please sign in to add flashcards.');
                return;
            }
            const wsTag = getActiveWorkspaceTag();
            const { error } = await (supabase as any).from('srs_cards').insert({
                user_id: session.user.id,
                user_email: session.user.email || null,
                org_id: wsTag.org_id,
                workspace_scope: wsTag.workspace_scope,
                deck_name: newDeck.trim() || 'Custom IELTS Deck',
                front_text: newFront.trim(),
                back_text: newBack.trim(),
                example_sentence: newExample.trim() || null,
                ease_factor: 2.5,
                interval_days: 1,
                repetitions: 0,
                due_at: new Date().toISOString(),
            });
            if (error) throw new Error(error.message);
            toast.success('Flashcard saved!');
            setNewFront('');
            setNewBack('');
            setNewExample('');
            setShowAddForm(false);
            await loadCards();
        } catch (err: any) {
            toast.error(err?.message || 'Unable to save flashcard.');
        } finally {
            setCreatingCard(false);
        }
    };

    const decks = useMemo(() => {
        const nowMs = Date.now();
        const grouped = new Map<string, { name: string; total: number; due: number; mastered: number }>();
        for (const c of cards) {
            const key = c.deck_name || 'General';
            const entry = grouped.get(key) || { name: key, total: 0, due: 0, mastered: 0 };
            entry.total += 1;
            if (!c.due_at || Date.parse(c.due_at) <= nowMs) entry.due += 1;
            if ((c.repetitions || 0) >= 2 && (c.interval_days || 0) >= 6) entry.mastered += 1;
            grouped.set(key, entry);
        }
        return Array.from(grouped.values());
    }, [cards]);

    const stats = useMemo(() => {
        const nowMs = Date.now();
        const dueToday = cards.filter((c) => !c.due_at || Date.parse(c.due_at) <= nowMs).length;
        const mastered = cards.filter((c) => (c.repetitions || 0) >= 2 && (c.interval_days || 0) >= 6).length;
        const reviewedCount = cards.filter((c) => Boolean(c.last_reviewed_at)).length;
        const retention =
            cards.length > 0
                ? Math.round((cards.filter((c) => (c.ease_factor || 2.5) >= 2.2 && (c.repetitions || 0) > 0).length / Math.max(1, reviewedCount)) * 100)
                : 0;
        return {
            total: cards.length,
            dueToday,
            mastered,
            retention: reviewedCount > 0 ? retention : 0,
        };
    }, [cards]);

    const heatmapCells = useMemo(() => {
        const counts: Record<string, number> = { ...activityDayCounts };
        for (const c of cards) {
            if (c.last_reviewed_at) {
                const dk = toLocalDateKey(c.last_reviewed_at);
                if (dk) counts[dk] = (counts[dk] || 0) + 1;
            }
        }
        const todayKey = toLocalDateKey(new Date()) || '';
        const cells: Array<{ dateKey: string; count: number; tier: number }> = [];
        for (let offset = -29; offset <= 0; offset++) {
            const dk = addDaysToKey(todayKey, offset);
            const cnt = counts[dk] || 0;
            const tier = cnt === 0 ? 0 : cnt === 1 ? 1 : cnt <= 3 ? 2 : cnt <= 5 ? 3 : 4;
            cells.push({ dateKey: dk, count: cnt, tier });
        }
        return cells;
    }, [cards, activityDayCounts]);

    const startSession = (deckName: string = 'all', onlyDue: boolean = true) => {
        const nowMs = Date.now();
        const scoped = deckName === 'all' ? cards : cards.filter((c) => c.deck_name === deckName);
        const due = scoped.filter((c) => !c.due_at || Date.parse(c.due_at) <= nowMs);
        const queue = onlyDue && due.length > 0 ? due : scoped;
        if (queue.length === 0) {
            toast.info('Add or load flashcards first to start a review session.');
            return;
        }
        setSessionQueue(queue);
        setSessionIdx(0);
        setShowAnswer(false);
        setView('session');
    };

    const rateCard = useCallback(async (rating: SrsRating) => {
        const activeCard = sessionQueue[sessionIdx];
        if (!activeCard || savingRating) return;
        setSavingRating(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user?.id) return;
            const nextState = computeNextSm2(activeCard, rating);
            const { error } = await (supabase as any)
                .from('srs_cards')
                .update(nextState)
                .eq('id', activeCard.id)
                .eq('user_id', session.user.id);
            if (error) {
                toast.error(`Failed saving review: ${error.message}`);
                return;
            }
            setCards((prev) => prev.map((c) => (c.id === activeCard.id ? { ...c, ...nextState } : c)));
            window.dispatchEvent(new CustomEvent('stephen_activity_updated', { detail: { srsCardId: activeCard.id } }));

            const nextIdx = sessionIdx + 1;
            if (nextIdx >= sessionQueue.length) {
                toast.success('Review queue completed!');
                setView('decks');
                void loadCards();
            } else {
                setSessionIdx(nextIdx);
                setShowAnswer(false);
            }
        } finally {
            setSavingRating(false);
        }
    }, [sessionQueue, sessionIdx, savingRating, loadCards]);

    useEffect(() => {
        if (view !== 'session') return;
        const onKey = (e: KeyboardEvent) => {
            if (e.code === 'Space') {
                e.preventDefault();
                if (!showAnswer) setShowAnswer(true);
            } else if (['1', '2', '3', '4'].includes(e.key) && showAnswer) {
                const map: Record<string, SrsRating> = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
                void rateCard(map[e.key]);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [view, showAnswer, rateCard]);

    const currentCard = sessionQueue[sessionIdx] || null;
    const filteredDecks = selectedDeck === 'all' ? decks : decks.filter((d) => d.name === selectedDeck);

    return (
        <div className="w-full h-full overflow-y-auto bg-[#0B0F17] text-white">
            <div className="max-w-6xl mx-auto px-6 py-8 space-y-7">
                {/* Header */}
                <header className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3 flex-wrap">
                            <h1 className="text-3xl font-bold tracking-tight">Spaced Repetition Engine</h1>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-cyan-400/30 bg-cyan-400/10 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                                SM-2 · {activeWorkspace.name}
                            </span>
                        </div>
                        <p className="text-sm text-neutral-400 mt-1">
                            Workspace-isolated IELTS memory cards persisted in Supabase with real SM-2 intervals.
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => setShowAddForm((p) => !p)}
                            className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm font-semibold text-zinc-200 hover:bg-white/10 transition-colors"
                        >
                            + Add Flashcard
                        </button>
                        {cards.length > 0 && (
                            <button
                                type="button"
                                onClick={() => startSession('all', true)}
                                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 text-white text-sm font-semibold shadow-[0_0_20px_rgba(99,102,241,0.35)] hover:brightness-110 transition-all"
                            >
                                Start Due Review ({stats.dueToday})
                            </button>
                        )}
                    </div>
                </header>

                {/* Add Flashcard Drawer */}
                {showAddForm && (
                    <form
                        onSubmit={handleCreateCard}
                        className="rounded-2xl border border-indigo-500/30 bg-[#121725] p-5 space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-white">Create New Flashcard</h3>
                            <button
                                type="button"
                                onClick={() => setShowAddForm(false)}
                                className="text-xs text-zinc-400 hover:text-white"
                            >
                                Cancel
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input
                                type="text"
                                value={newDeck}
                                onChange={(e) => setNewDeck(e.target.value)}
                                placeholder="Deck Name (e.g., Grammar Precision)"
                                className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400"
                            />
                            <input
                                type="text"
                                value={newFront}
                                onChange={(e) => setNewFront(e.target.value)}
                                placeholder="Front prompt / mistake *"
                                className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400 md:col-span-2"
                                required
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                type="text"
                                value={newBack}
                                onChange={(e) => setNewBack(e.target.value)}
                                placeholder="Back answer / Band 8+ correction *"
                                className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400"
                                required
                            />
                            <input
                                type="text"
                                value={newExample}
                                onChange={(e) => setNewExample(e.target.value)}
                                placeholder="Example sentence (optional)"
                                className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400"
                            />
                        </div>
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={creatingCard}
                                className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold disabled:opacity-50"
                            >
                                {creatingCard ? 'Saving...' : 'Save Flashcard'}
                            </button>
                        </div>
                    </form>
                )}

                {view === 'session' && currentCard ? (
                    <div className="rounded-2xl border border-white/10 bg-[#111622] p-6 space-y-6">
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                            <span>
                                Deck: <strong className="text-white">{currentCard.deck_name}</strong> · Card {sessionIdx + 1} of {sessionQueue.length}
                            </span>
                            <button
                                type="button"
                                onClick={() => setView('decks')}
                                className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
                            >
                                Exit Session
                            </button>
                        </div>

                        <div className="rounded-2xl border border-white/10 bg-black/30 p-8 min-h-[220px] flex flex-col justify-center space-y-4">
                            <p className="text-[11px] uppercase tracking-wider text-cyan-300 font-semibold">
                                Prompt · Rep {currentCard.repetitions} · Interval {currentCard.interval_days}d · Ease {Number(currentCard.ease_factor || 2.5).toFixed(2)}
                            </p>
                            <p className="text-xl font-semibold text-white leading-relaxed">{currentCard.front_text}</p>

                            {showAnswer ? (
                                <div className="pt-4 border-t border-white/10 space-y-2">
                                    <p className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">Correction / Answer</p>
                                    <p className="text-lg font-medium text-emerald-200">{currentCard.back_text}</p>
                                    {currentCard.example_sentence && (
                                        <p className="text-xs text-zinc-400 italic">Example: "{currentCard.example_sentence}"</p>
                                    )}
                                </div>
                            ) : (
                                <div className="pt-4">
                                    <button
                                        type="button"
                                        onClick={() => setShowAnswer(true)}
                                        className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold"
                                    >
                                        Reveal Answer (Spacebar)
                                    </button>
                                </div>
                            )}
                        </div>

                        {showAnswer && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {(['again', 'hard', 'good', 'easy'] as SrsRating[]).map((r, i) => {
                                    const meta = RATING_META[r];
                                    return (
                                        <button
                                            key={r}
                                            type="button"
                                            disabled={savingRating}
                                            onClick={() => rateCard(r)}
                                            className={`p-3.5 rounded-xl border text-left transition-all disabled:opacity-50 ${meta.ring}`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className={`text-sm font-bold ${meta.text}`}>{meta.label}</span>
                                                <span className="text-[10px] text-zinc-400">[{i + 1}]</span>
                                            </div>
                                            <p className="text-[11px] text-zinc-400 mt-1">{meta.hint}</p>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Stats Row */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="rounded-2xl border border-indigo-400/40 bg-gradient-to-br from-indigo-500/15 to-cyan-400/10 p-5">
                                <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-medium">Cards Due Today</p>
                                <p className="mt-2 text-3xl font-bold text-white">{stats.dueToday}</p>
                                <p className="mt-1 text-xs text-neutral-400">Due based on SM-2 `due_at`</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                                <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-medium">Retention Health</p>
                                <p className="mt-2 text-3xl font-bold text-cyan-300">{stats.retention}%</p>
                                <p className="mt-1 text-xs text-neutral-400">Across reviewed workspace cards</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                                <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-medium">Mastered Cards</p>
                                <p className="mt-2 text-3xl font-bold text-white">{stats.mastered}</p>
                                <p className="mt-1 text-xs text-neutral-400">of {stats.total} total</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                                <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-medium">Daily Active Streak</p>
                                <p className="mt-2 text-3xl font-bold text-white">{dailyStreak}</p>
                                <p className="mt-1 text-xs text-neutral-400">consecutive local days</p>
                            </div>
                        </div>

                        {/* Real 30-Day Activity & Review Heatmap */}
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
                            <div className="flex items-center justify-between">
                                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                                    30-Day Review & Practice Heatmap
                                </p>
                                <span className="text-[11px] text-neutral-400">Live timestamps from Supabase</span>
                            </div>
                            <div className="grid grid-cols-15 sm:grid-cols-30 gap-1.5" style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}>
                                {heatmapCells.map((cell) => (
                                    <div
                                        key={cell.dateKey}
                                        title={`${cell.dateKey}: ${cell.count} activities/reviews`}
                                        className={`h-6 rounded-md transition-all ${HEAT_TIERS[cell.tier]}`}
                                    />
                                ))}
                            </div>
                        </div>

                        {/* Decks / Empty Starter State */}
                        {loading ? (
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-10 text-center text-sm text-zinc-400">
                                Loading workspace flashcards...
                            </div>
                        ) : cards.length === 0 ? (
                            <div className="rounded-2xl border border-white/10 bg-[#111622] p-10 text-center space-y-4">
                                <h2 className="text-lg font-bold text-white">
                                    No flashcards in {activeWorkspace.name} yet
                                </h2>
                                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                                    Start building your spaced-repetition memory bank for this workspace by loading the curated 12-card High-Band IELTS starter deck or adding your own custom flashcards.
                                </p>
                                <div className="flex items-center justify-center gap-3 flex-wrap pt-2">
                                    <button
                                        type="button"
                                        disabled={seeding}
                                        onClick={handleLoadStarterDeck}
                                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 text-white text-xs font-bold hover:brightness-110 disabled:opacity-50"
                                    >
                                        {seeding ? 'Loading Starter Deck...' : 'Load Starter IELTS Deck (12 Cards)'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowAddForm(true)}
                                        className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                                    >
                                        + Create Custom Card
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedDeck('all')}
                                            className={`px-3 py-1 rounded-full text-xs font-semibold ${
                                                selectedDeck === 'all' ? 'bg-indigo-500 text-white' : 'bg-white/5 text-zinc-400 hover:text-white'
                                            }`}
                                        >
                                            All Decks ({decks.length})
                                        </button>
                                        {decks.map((d) => (
                                            <button
                                                key={d.name}
                                                type="button"
                                                onClick={() => setSelectedDeck(d.name)}
                                                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                                                    selectedDeck === d.name ? 'bg-indigo-500 text-white' : 'bg-white/5 text-zinc-400 hover:text-white'
                                                }`}
                                            >
                                                {d.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {filteredDecks.map((d) => {
                                        const pct = d.total > 0 ? Math.round((d.mastered / d.total) * 100) : 0;
                                        return (
                                            <div key={d.name} className="rounded-2xl border border-white/10 bg-[#111622] p-5 flex flex-col justify-between space-y-4">
                                                <div>
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-bold text-indigo-300">{d.name}</span>
                                                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                            {d.due} due
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-zinc-400 mt-2">
                                                        {d.mastered} / {d.total} mastered ({pct}%)
                                                    </p>
                                                    <div className="w-full h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
                                                        <div className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${pct}%` }} />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => startSession(d.name, true)}
                                                        className="flex-1 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-xs font-bold"
                                                    >
                                                        {d.due > 0 ? `Review Due (${d.due})` : 'Practice All'}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default SpacedRepetitionEngine;
