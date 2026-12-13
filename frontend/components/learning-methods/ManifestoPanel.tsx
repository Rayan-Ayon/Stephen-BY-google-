import React from 'react';
import { Sparkles, Quote } from 'lucide-react';
import {
    EngagementGlassCard,
    EngagementSquircle,
} from '../shared/EngagementGlassPrimitives';

const ManifestoPanel: React.FC = () => {
    return (
        <EngagementGlassCard staggerIndex={0} className="rounded-[22px] p-6 lg:p-8 space-y-8">
            {/* The Society Value Exchange */}
            <section>
                <div className="flex items-center gap-3 mb-4">
                    <EngagementSquircle tone="amber" size="sm">
                        <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                    </EngagementSquircle>
                    <h2 className="text-lg sm:text-xl font-bold text-zinc-100 font-serif tracking-tight">
                        The Society Value Exchange
                    </h2>
                </div>
                <div className="space-y-4 text-zinc-300 text-sm leading-relaxed">
                    <p>
                        Every civilization advances through the exchange of value. From the earliest barter systems — where a
                        fisherman traded his catch for a carpenter&apos;s shelter — to the invention of currency as a universal
                        medium, the core engine of human progress has always been the ability to transfer value efficiently
                        across people, time, and distance.
                    </p>
                    <p>
                        Currency evolved as a <span className="text-[#F59E0B] font-semibold">trust abstraction</span> — first as
                        commodity money (gold, salt, grain), then as representative money (banknotes backed by reserves),
                        and finally as <span className="text-[#F59E0B] font-semibold">digital credit</span>: pure information
                        representing stored societal trust. Today, a transaction that once required physical presence and
                        mutual recognition happens in milliseconds across continents, secured by cryptographic proof rather
                        than personal acquaintance.
                    </p>
                    <blockquote className="eg-glass-well rounded-[14px] p-4 flex items-start gap-3 italic text-zinc-300">
                        <Quote className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" strokeWidth={1.75} />
                        <span>
                            &ldquo;Money is not metal. It is a ledger of trust, a memory of value, a bridge across time.&rdquo;
                        </span>
                    </blockquote>
                    <p>
                        This same principle applies to knowledge: ideas are the currency of the mind. The platforms we
                        build — from YouTube to arXiv to Reddit — are merely exchanges where intellectual value is
                        minted, traded, and compounded. The student who learns a skill and applies it creates new value
                        that flows back into the ecosystem.
                    </p>
                </div>
            </section>

            <div className="border-t border-white/[0.07]" />

            {/* The 19th Century Factory vs. The 21st Century Agent */}
            <section>
                <div className="flex items-center gap-3 mb-4">
                    <span className="w-1.5 h-6 bg-[#F59E0B] rounded-full" />
                    <h2 className="text-lg sm:text-xl font-bold text-zinc-100 font-serif tracking-tight">
                        The 19th Century Factory vs. The 21st Century Agent
                    </h2>
                </div>
                <div className="space-y-4 text-zinc-300 text-sm leading-relaxed">
                    <p>
                        The modern education system was designed in the shadow of the Industrial Revolution. Its
                        architecture — batch-processed cohorts, standardized curricula, bell schedules, letter grades —
                        mirrors the factory floor. Students are assembled by age, moved through identical assembly lines
                        of knowledge, and evaluated by their ability to regurgitate on cue.
                    </p>
                    <p>
                        This model produced reliable factory workers and bureaucrats for a world that no longer exists.
                        In the 21st century, <span className="text-[#F59E0B] font-semibold">the factory is a metaphor, not a
                        workplace</span>. The real demand is for agents — individuals who can rapidly acquire new skills
                        on demand, synthesize across domains, and apply knowledge in contexts that didn&apos;t exist when
                        they started their education.
                    </p>
                    <p>
                        The mandate of the modern learner is to be a <span className="text-[#F59E0B] font-semibold">Jack of all trades, master of
                        many</span> — continuously sampling the frontier of human knowledge and going deep exactly
                        where the moment demands it.
                    </p>
                    <div className="eg-glass-well rounded-[14px] p-4 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">Key Takeaway Loop</p>
                        <ul className="space-y-1.5 text-xs sm:text-sm text-zinc-300 list-disc pl-5">
                            <li><span className="text-zinc-100 font-medium">Detect</span> which skills matter next</li>
                            <li><span className="text-zinc-100 font-medium">Acquire</span> them faster than their competition</li>
                            <li><span className="text-zinc-100 font-medium">Apply</span> them to produce measurable outcomes</li>
                            <li><span className="text-zinc-100 font-medium">Teach</span> them to compound their impact</li>
                        </ul>
                    </div>
                </div>
            </section>
        </EngagementGlassCard>
    );
};

export default ManifestoPanel;
