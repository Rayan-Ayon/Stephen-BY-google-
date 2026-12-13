import React from 'react';
import { PenLine, Mic, BookmarkCheck, Sparkles, ArrowUpRight } from 'lucide-react';
import { SquircleIcon, type SquircleTone } from './LiquidGlassPrimitives';
import './chatbotMotion.css';

interface ChatbotBentoEmptyStateProps {
  onSelectPrompt: (prompt: string) => void;
  workspaceLabel: string;
  isEnterprise: boolean;
}

interface BentoCardConfig {
  id: string;
  spanClass: string;
  title: string;
  subtitle: string;
  prompt: string;
  tone: SquircleTone;
  icon: React.ReactNode;
  rubricPreview?: string[];
}

const BENTO_CARDS: BentoCardConfig[] = [
  {
    id: 'task2-audit',
    spanClass: 'sm:col-span-4',
    title: 'Writing Task 2 Band 8+ Audit',
    subtitle: 'Full diagnostic breakdown across argument depth, cohesion, and syntax.',
    prompt:
      'Audit my IELTS Writing Task 2 essay strategy and show me how to reach Band 8+ across all four criteria.',
    tone: 'emerald',
    icon: <PenLine className="w-[18px] h-[18px]" strokeWidth={1.75} />,
    rubricPreview: ['TR', 'CC', 'LR', 'GRA'],
  },
  {
    id: 'speaking-drill',
    spanClass: 'sm:col-span-2',
    title: 'Speaking Cue Card Drill',
    subtitle: '2-min fluency coach',
    prompt:
      'Run a live IELTS Speaking Part 2 cue card drill with me and grade my fluency and vocabulary.',
    tone: 'sky',
    icon: <Mic className="w-[18px] h-[18px]" strokeWidth={1.75} />,
  },
  {
    id: 'reading-decoder',
    spanClass: 'sm:col-span-2',
    title: 'Reading Trap Decoder',
    subtitle: 'TFNG & Matching logic',
    prompt:
      'Teach me how to decode FALSE vs NOT GIVEN traps and Heading Matching distractors in IELTS Reading.',
    tone: 'amber',
    icon: <BookmarkCheck className="w-[18px] h-[18px]" strokeWidth={1.75} />,
  },
  {
    id: 'lexical-lab',
    spanClass: 'sm:col-span-4',
    title: 'Lexical Upgrade & Paraphrase Lab',
    subtitle: 'Turn Band 6 sentences into Band 8.5 academic prose with natural collocations.',
    prompt:
      'Give me a Lexical Upgrade & Paraphrase drill: take common Band 6 IELTS sentences and elevate them to Band 8.5 academic prose.',
    tone: 'neutral',
    icon: <Sparkles className="w-[18px] h-[18px]" strokeWidth={1.75} />,
  },
];

export const ChatbotBentoEmptyState: React.FC<ChatbotBentoEmptyStateProps> = ({
  onSelectPrompt,
  workspaceLabel,
  isEnterprise,
}) => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center w-full px-4 py-8 my-auto">
      <div className="w-full max-w-[740px] mx-auto">
        {/* Editorial Greeting */}
        <div className="text-center mb-9 chatbot-msg-enter">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full lg-recessed text-[11px] font-medium text-[#9CA3AF] mb-4">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isEnterprise ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            <span>{workspaceLabel}</span>
          </div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] text-[#F4F4F5] leading-tight">
            What are we sharpening today?
          </h1>
          <p className="text-[14px] text-[#9CA3AF] mt-2 max-w-[480px] mx-auto leading-relaxed">
            Diagnostic IELTS coaching synced to your mock attempts, speaking transcripts, and essay rewrites.
          </p>
        </div>

        {/* 6-Column Asymmetric iOS Bento Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          {BENTO_CARDS.map((card, index) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectPrompt(card.prompt)}
              style={{ '--bento-index': index } as React.CSSProperties}
              className={`chatbot-bento-card lg-surface rounded-[22px] p-5 text-left flex flex-col justify-between min-h-[144px] cursor-pointer group ${card.spanClass}`}
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <SquircleIcon tone={card.tone} size="md">
                  {card.icon}
                </SquircleIcon>
                <span className="p-1.5 rounded-full text-[#9CA3AF]/60 group-hover:text-[#F4F4F5] group-hover:bg-white/[0.06] transition-colors">
                  <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-[14px] font-semibold tracking-[-0.015em] text-[#F4F4F5]">
                    {card.title}
                  </h3>
                  {card.rubricPreview && (
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full lg-recessed text-[10px] font-medium tracking-wider text-[#9CA3AF] tabular-nums">
                      {card.rubricPreview.join(' · ')}
                    </div>
                  )}
                </div>
                <p className="text-[12.5px] text-[#9CA3AF] mt-1 leading-relaxed line-clamp-2">
                  {card.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ChatbotBentoEmptyState;
