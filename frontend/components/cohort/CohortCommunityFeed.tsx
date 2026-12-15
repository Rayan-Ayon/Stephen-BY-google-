import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart2,
  Check,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Pin,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CohortAttachment,
  CohortAttachmentType,
  CohortFilterCategory,
  CohortPost,
  CohortPostCategory,
  CohortSortMode,
} from './cohortTypes';
import { CohortAvatar, CohortVoicePlayer } from './CohortPrimitives';
import {
  AnimatedLikeButton,
  GlassDraggableModal,
  GlassSurface,
  LIQUID_SPRING,
} from './CohortGlassPrimitives';

interface CohortCommunityFeedProps {
  posts: CohortPost[];
  myInitials: string;
  myDisplayName: string;
  myEmail?: string;
  canModerate?: boolean;
  searchQuery: string;
  onCreatePost: (input: {
    title: string;
    body: string;
    category: CohortPostCategory;
    attachment?: CohortAttachment;
  }) => void;
  onToggleLike: (postId: string) => void;
  onVotePoll: (postId: string, optionId: string) => void;
  onAddComment: (postId: string, body: string) => void;
  onDeletePost?: (postId: string) => void;
  onTogglePinPost?: (postId: string) => void;
}

const FILTER_CATEGORIES: CohortFilterCategory[] = [
  'All',
  'Announcements',
  'Writing Q&A',
  'Speaking',
  'Resources',
  'Band 8+ Samples',
];

const COMPOSER_CATEGORIES: CohortPostCategory[] = [
  'General Discussion',
  'Writing Q&A',
  'Speaking Practice',
  'Reading & Listening',
  'Study Resources',
];

const CATEGORY_MATCH_MAP: Record<CohortFilterCategory, CohortPostCategory[]> = {
  All: [],
  Announcements: ['Announcements'],
  'Writing Q&A': ['Writing Q&A'],
  Speaking: ['Speaking Practice'],
  Resources: ['Study Resources', 'Reading & Listening'],
  'Band 8+ Samples': ['Band 8+ Samples'],
};

function matchesCategory(postCategory: CohortPostCategory, filter: CohortFilterCategory): boolean {
  if (filter === 'All') return true;
  if ((postCategory as string) === (filter as string)) return true;
  return CATEGORY_MATCH_MAP[filter]?.includes(postCategory) ?? false;
}

export const CohortCommunityFeed: React.FC<CohortCommunityFeedProps> = ({
  posts,
  myInitials,
  myEmail,
  canModerate = false,
  searchQuery,
  onCreatePost,
  onToggleLike,
  onVotePoll,
  onAddComment,
  onDeletePost,
  onTogglePinPost,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CohortFilterCategory>('All');
  const [sortMode, setSortMode] = useState<CohortSortMode>('default');
  const [composerOpen, setComposerOpen] = useState(false);

  // Composer fields
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategory, setDraftCategory] = useState<CohortPostCategory>('General Discussion');
  const [attachType, setAttachType] = useState<CohortAttachmentType>('none');
  const [attachTitle, setAttachTitle] = useState('');
  const [pollOptionsInput, setPollOptionsInput] = useState<string[]>([
    'Task 2 structure review',
    'Speaking Part 3 fluency clinic',
  ]);

  // Active post detail modal & comment input
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');

  // Handout preview modal
  const [previewAttachment, setPreviewAttachment] = useState<{ title: string; meta?: string } | null>(null);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredPosts = useMemo(() => {
    const base = posts.filter((p) => {
      if (!matchesCategory(p.category, selectedCategory)) return false;
      if (!normalizedSearch) return true;
      return (
        p.title.toLowerCase().includes(normalizedSearch) ||
        p.body.toLowerCase().includes(normalizedSearch) ||
        p.authorName.toLowerCase().includes(normalizedSearch) ||
        p.category.toLowerCase().includes(normalizedSearch)
      );
    });

    const sortFn = (a: CohortPost, b: CohortPost) => {
      if (sortMode === 'new') return b.timestampMs - a.timestampMs;
      if (sortMode === 'top') return b.likes - a.likes;
      return b.timestampMs - a.timestampMs;
    };

    const pinned = base.filter((p) => p.isPinned).sort(sortFn);
    const regular = base.filter((p) => !p.isPinned).sort(sortFn);
    return { pinned, regular };
  }, [posts, selectedCategory, normalizedSearch, sortMode]);

  const activePost = useMemo(
    () => posts.find((p) => p.id === activePostId) || null,
    [posts, activePostId]
  );

  const resetComposer = () => {
    setDraftTitle('');
    setDraftBody('');
    setDraftCategory('General Discussion');
    setAttachType('none');
    setAttachTitle('');
    setPollOptionsInput(['Task 2 structure review', 'Speaking Part 3 fluency clinic']);
    setComposerOpen(false);
  };

  const handlePublishPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || !draftBody.trim()) {
      toast.error('Add both a title and description for your post.');
      return;
    }

    let attachment: CohortAttachment | undefined;
    if (attachType === 'pdf') {
      attachment = {
        type: 'pdf',
        title: attachTitle.trim() || 'Essay_Draft_Attachment.pdf',
        meta: 'PDF Document · Attached by student',
      };
    } else if (attachType === 'audio') {
      attachment = {
        type: 'audio',
        title: attachTitle.trim() || 'Speaking_Practice_Clip.m4a',
        durationLabel: '1:18',
        durationSeconds: 78,
        transcriptSnippet: 'Attached speaking response recording for cohort feedback.',
      };
    } else if (attachType === 'image') {
      attachment = {
        type: 'image',
        title: attachTitle.trim() || 'Handwritten_Essay_Page.jpg',
        imageCaption: 'Uploaded essay snapshot for review',
      };
    } else if (attachType === 'poll') {
      const validOpts = pollOptionsInput.map((s) => s.trim()).filter(Boolean);
      if (validOpts.length < 2) {
        toast.error('Add at least two poll options.');
        return;
      }
      attachment = {
        type: 'poll',
        pollQuestion: attachTitle.trim() || draftTitle.trim(),
        pollOptions: validOpts.map((label, idx) => ({
          id: `opt-${Date.now()}-${idx}`,
          label,
          votes: 0,
        })),
        votedOptionId: null,
      };
    }

    onCreatePost({
      title: draftTitle,
      body: draftBody,
      category: draftCategory,
      attachment,
    });
    toast.success('Post published to batch feed');
    resetComposer();
  };

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePost || !commentText.trim()) return;
    onAddComment(activePost.id, commentText);
    setCommentText('');
  };

  const renderAttachmentPreview = (post: CohortPost, compact: boolean) => {
    const att = post.attachment;
    if (!att || att.type === 'none') return null;

    if (att.type === 'audio') {
      return (
        <div className="mt-3 space-y-2">
          <CohortVoicePlayer
            title={att.title || 'Voice Note'}
            durationLabel={att.durationLabel}
            durationSeconds={att.durationSeconds}
            transcriptSnippet={compact ? undefined : att.transcriptSnippet}
          />
          {att.meta && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewAttachment({ title: att.meta!, meta: 'Attached instructor handout' });
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[12px] cohort-glass-well hover:border-white/[0.16] text-xs text-[#F4F4F5] transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
              <span>{att.meta}</span>
              <Download className="w-3 h-3 text-[#71717A]" strokeWidth={1.75} />
            </button>
          )}
        </div>
      );
    }

    if (att.type === 'pdf') {
      return (
        <div className="mt-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPreviewAttachment({ title: att.title || 'Document.pdf', meta: att.meta });
            }}
            className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-[14px] cohort-glass-well hover:border-white/[0.18] text-left transition-colors"
          >
            <FileText className="w-4 h-4 text-[#F59E0B] shrink-0" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#F4F4F5] truncate">{att.title}</p>
              {att.meta && <p className="text-[11px] text-[#71717A]">{att.meta}</p>}
            </div>
            <Download className="w-3.5 h-3.5 text-[#71717A] ml-1 shrink-0" strokeWidth={1.75} />
          </button>
        </div>
      );
    }

    if (att.type === 'image') {
      return (
        <div
          onClick={(e) => {
            if (!compact) e.stopPropagation();
          }}
          className="mt-3 rounded-[14px] cohort-glass-well p-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[10px] cohort-squircle-neutral flex items-center justify-center shrink-0">
              <ImageIcon className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#F4F4F5] truncate">{att.title}</p>
              {att.imageCaption && (
                <p className="text-[11px] text-[#71717A] truncate">{att.imageCaption}</p>
              )}
            </div>
          </div>
          <span className="text-[11px] text-[#A1A1AA] shrink-0">Script snapshot</span>
        </div>
      );
    }

    if (att.type === 'poll' && att.pollOptions) {
      const totalVotes = att.pollOptions.reduce((sum, o) => sum + o.votes, 0);
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 rounded-[14px] cohort-glass-well p-3.5 space-y-2"
        >
          <p className="text-xs font-medium text-[#F4F4F5]">{att.pollQuestion}</p>
          <div className="space-y-1.5">
            {att.pollOptions.map((opt) => {
              const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
              const selected = att.votedOptionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onVotePoll(post.id, opt.id)}
                  className={`w-full relative overflow-hidden rounded-[10px] border px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'border-[#F59E0B]/55 bg-amber-500/[0.08] text-[#F4F4F5]'
                      : 'border-white/[0.08] bg-white/[0.03] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5]'
                  }`}
                >
                  <motion.div
                    className="absolute inset-y-0 left-0 bg-white/[0.05]"
                    initial={false}
                    animate={{ width: `${pct}%` }}
                    transition={LIQUID_SPRING}
                  />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      {selected && <Check className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" strokeWidth={2} />}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#71717A] shrink-0">
                      {pct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#71717A] tabular-nums">{totalVotes} votes</p>
        </div>
      );
    }

    return null;
  };

  const renderPostCard = (post: CohortPost, index: number) => {
    const isInstructor = post.role === 'instructor' || post.role === 'mentor';
    const uniqueCommenters = Array.from(
      new Map(post.comments.map((c) => [c.authorId, c])).values()
    ).slice(0, 3);
    const lastComment = post.comments[post.comments.length - 1];

    return (
      <GlassSurface
        key={post.id}
        interactive
        staggerIndex={index}
        onClick={() => setActivePostId(post.id)}
        className="rounded-[22px] p-5"
      >
        {/* Top Row: Author + single badge + optional Pinned indicator */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CohortAvatar initials={post.authorInitials} isInstructor={isInstructor} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[#F4F4F5] truncate">
                  {post.authorName}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-[8px] text-[11px] font-medium ${
                    isInstructor
                      ? 'bg-[rgba(245,158,11,0.12)] text-[#F59E0B]'
                      : 'bg-white/[0.06] text-[#A1A1AA]'
                  }`}
                >
                  {post.levelLabel}
                </span>
              </div>
              <p className="text-xs text-[#71717A] mt-0.5">
                {post.createdAtLabel} · {post.category}
              </p>
            </div>
          </div>

          {post.isPinned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] border border-[#F59E0B]/25 text-[#F59E0B] text-[11px] font-medium shrink-0">
              <Pin className="w-3 h-3" strokeWidth={1.75} />
              Pinned
            </span>
          )}
        </div>

        {/* Body */}
        <h3 className="text-[16px] font-semibold text-[#F4F4F5] mt-3.5 leading-snug">
          {post.title}
        </h3>
        <p className="text-[14px] text-[#A1A1AA] mt-1.5 leading-relaxed line-clamp-3">
          {post.body}
        </p>

        {/* Attachment */}
        {renderAttachmentPreview(post, true)}

        {/* Inline Instructor Reply Callout */}
        {post.instructorReplyPreview && (
          <div className="mt-3.5 px-3.5 py-2.5 rounded-[14px] cohort-glass-well border-l-2 border-l-[#F59E0B] text-xs text-[#A1A1AA] leading-relaxed">
            <span className="font-semibold text-[#F4F4F5] mr-1.5">
              ↳ {post.instructorReplyPreview.instructorName} replied:
            </span>
            <span>&ldquo;{post.instructorReplyPreview.excerpt}&rdquo;</span>
          </div>
        )}

        {/* Footer Row */}
        <div className="mt-4 pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <AnimatedLikeButton
              count={post.likes}
              liked={post.likedByMe}
              onClick={() => onToggleLike(post.id)}
            />

            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#71717A] tabular-nums">
              <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
              <span>{post.comments.length}</span>
            </span>
          </div>

          {lastComment && (
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex -space-x-1.5 shrink-0">
                {uniqueCommenters.map((c) => (
                  <span
                    key={c.id}
                    className="w-5 h-5 rounded-full bg-[#181B22] border border-[#121419] text-[9px] font-semibold text-[#A1A1AA] flex items-center justify-center"
                  >
                    {c.authorInitials}
                  </span>
                ))}
              </div>
              <span className="text-xs text-[#71717A] truncate">
                Last comment {lastComment.createdAtLabel}
              </span>
            </div>
          )}
        </div>
      </GlassSurface>
    );
  };

  return (
    <div className="space-y-4">
      {/* Skool Compact Post Composer Trigger (Concentric Liquid Glass Card) */}
      <GlassSurface interactive onClick={() => setComposerOpen(true)} className="rounded-[22px] p-3.5">
        <div className="w-full flex items-center gap-3 text-left">
          <CohortAvatar initials={myInitials} size="sm" />
          <div className="flex-1 h-10 px-4 rounded-[14px] cohort-glass-well flex items-center text-sm text-[#71717A]">
            Write something or ask your batch...
          </div>
        </div>
      </GlassSurface>

      {/* Category Filter Capsule Bar + Sort Control */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex items-center gap-1 rounded-full p-1 cohort-glass-well overflow-x-auto no-scrollbar max-w-full">
          {FILTER_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`relative px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors z-10 ${
                  active ? 'text-[#0B0C0F]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="cohortCategoryPill"
                    transition={LIQUID_SPRING}
                    className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] -z-10"
                  />
                )}
                {cat}
              </button>
            );
          })}
        </div>

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as CohortSortMode)}
          aria-label="Sort posts"
          className="h-9 px-3 rounded-full cohort-glass-well text-xs font-medium text-[#A1A1AA] focus:outline-none focus:border-white/[0.2]"
        >
          <option value="default">Sort: Default</option>
          <option value="new">Sort: New</option>
          <option value="top">Sort: Top</option>
        </select>
      </div>

      {/* Pinned Teacher Posts */}
      {filteredPosts.pinned.length > 0 && (
        <section className="space-y-3">
          <div className="px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
              Pinned by Instructor
            </span>
          </div>
          <div className="space-y-3">
            {filteredPosts.pinned.map((p, idx) => renderPostCard(p, idx))}
          </div>
        </section>
      )}

      {/* Regular Batch Feed */}
      <section className="space-y-3">
        {filteredPosts.pinned.length > 0 && filteredPosts.regular.length > 0 && (
          <div className="pt-1 px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
              Recent Discussions
            </span>
          </div>
        )}

        {filteredPosts.regular.length === 0 && filteredPosts.pinned.length === 0 ? (
          <GlassSurface className="rounded-[22px] p-8 text-center">
            <p className="text-sm font-medium text-[#F4F4F5]">No matching posts</p>
            <p className="text-xs text-[#71717A] mt-1">
              Clear your search filter or start a new discussion with your batch.
            </p>
          </GlassSurface>
        ) : (
          <div className="space-y-3">
            {filteredPosts.regular.map((p, idx) =>
              renderPostCard(p, idx + filteredPosts.pinned.length)
            )}
          </div>
        )}
      </section>

      {/* Post Composer Draggable Modal */}
      <GlassDraggableModal
        open={composerOpen}
        onClose={resetComposer}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handlePublishPost} className="flex flex-col overflow-hidden">
          <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <CohortAvatar initials={myInitials} size="sm" />
              <span className="text-sm font-semibold text-[#F4F4F5]">Create Post</span>
            </div>
            <button
              type="button"
              onClick={resetComposer}
              className="text-[#71717A] hover:text-[#F4F4F5]"
              aria-label="Close composer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Category</label>
              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value as CohortPostCategory)}
                className="w-full h-10 px-3 rounded-[12px] cohort-glass-well text-sm text-[#F4F4F5] focus:outline-none focus:border-white/[0.2]"
              >
                {COMPOSER_CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-[#121419]">
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Title — clear question or topic..."
              className="w-full h-10 px-3.5 rounded-[12px] cohort-glass-well text-sm font-medium text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
              required
            />

            <textarea
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              rows={5}
              placeholder="Share your essay paragraph, Speaking prompt, or study note..."
              className="w-full p-3.5 rounded-[12px] cohort-glass-well text-sm text-[#F4F4F5] placeholder:text-[#71717A] leading-relaxed focus:outline-none focus:border-white/[0.2]"
              required
            />

            {/* Attachment Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                {(
                  [
                    { id: 'pdf', label: 'Document / PDF', icon: FileText },
                    { id: 'audio', label: 'Audio / Voice Note', icon: Mic },
                    { id: 'image', label: 'Essay Photo', icon: ImageIcon },
                    { id: 'poll', label: 'Poll', icon: BarChart2 },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = attachType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAttachType(active ? 'none' : item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                          : 'cohort-glass-well text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {attachType !== 'none' && attachType !== 'poll' && (
                <input
                  type="text"
                  value={attachTitle}
                  onChange={(e) => setAttachTitle(e.target.value)}
                  placeholder={
                    attachType === 'pdf'
                      ? 'File name (e.g., Task2_Draft_v2.pdf)'
                      : attachType === 'audio'
                        ? 'Clip label (e.g., Part2_Environment_Attempt.m4a)'
                        : 'Image label (e.g., Essay_Page_1.jpg)'
                  }
                  className="w-full h-9 px-3 rounded-[10px] cohort-glass-well text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
                />
              )}

              {attachType === 'poll' && (
                <div className="space-y-2 rounded-[12px] cohort-glass-well p-3">
                  <input
                    type="text"
                    value={attachTitle}
                    onChange={(e) => setAttachTitle(e.target.value)}
                    placeholder="Poll question..."
                    className="w-full h-8 px-2.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
                  />
                  {pollOptionsInput.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setPollOptionsInput((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      placeholder={`Option ${idx + 1}`}
                      className="w-full h-8 px-2.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-[#F4F4F5] focus:outline-none"
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetComposer}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              Cancel
            </button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.96 }}
              className="px-4 py-2 rounded-[10px] bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors"
            >
              Post
            </motion.button>
          </div>
        </form>
      </GlassDraggableModal>

      {/* Interactive Post Detail Draggable Modal */}
      <GlassDraggableModal
        open={Boolean(activePost)}
        onClose={() => setActivePostId(null)}
        maxWidthClass="max-w-2xl"
      >
        {activePost && (
          <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="px-6 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <CohortAvatar
                  initials={activePost.authorInitials}
                  isInstructor={activePost.role === 'instructor' || activePost.role === 'mentor'}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#F4F4F5] truncate">
                      {activePost.authorName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[8px] text-[11px] font-medium ${
                        activePost.role === 'instructor'
                          ? 'bg-[rgba(245,158,11,0.12)] text-[#F59E0B]'
                          : 'bg-white/[0.06] text-[#A1A1AA]'
                      }`}
                    >
                      {activePost.levelLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#71717A]">
                    {activePost.createdAtLabel} · {activePost.category}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canModerate && onTogglePinPost && (
                  <button
                    type="button"
                    onClick={() => onTogglePinPost(activePost.id)}
                    title={activePost.isPinned ? 'Unpin post' : 'Pin post'}
                    className={`p-1.5 rounded-lg transition-colors ${
                      activePost.isPinned
                        ? 'text-[#F59E0B] bg-amber-500/15'
                        : 'text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.06]'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}
                {onDeletePost &&
                  (canModerate ||
                    (myEmail &&
                      activePost.authorEmail &&
                      activePost.authorEmail.toLowerCase() === myEmail.toLowerCase())) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = activePost.id;
                        setActivePostId(null);
                        onDeletePost(targetId);
                      }}
                      title="Delete post"
                      className="p-1.5 rounded-lg text-[#71717A] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setActivePostId(null)}
                  className="text-[#71717A] hover:text-[#F4F4F5] p-1"
                  aria-label="Close post"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[#F4F4F5] leading-snug">
                  {activePost.title}
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-2.5 leading-relaxed whitespace-pre-line">
                  {activePost.body}
                </p>
                {renderAttachmentPreview(activePost, false)}
              </div>

              <div className="flex items-center gap-4 py-2.5 border-y border-white/[0.06]">
                <AnimatedLikeButton
                  count={activePost.likes}
                  liked={activePost.likedByMe}
                  suffix="Likes"
                  onClick={() => onToggleLike(activePost.id)}
                />
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#71717A] tabular-nums">
                  <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
                  <span>{activePost.comments.length} Comments</span>
                </span>
              </div>

              {/* Nested Comments */}
              <div className="space-y-3">
                {activePost.comments.length === 0 ? (
                  <p className="text-xs text-[#71717A] py-2">
                    No comments yet. Share the first helpful response.
                  </p>
                ) : (
                  activePost.comments.map((c) => {
                    const inst = c.role === 'instructor' || c.role === 'mentor';
                    return (
                      <motion.div
                        key={c.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className={`rounded-[14px] p-3.5 border ${
                          inst
                            ? 'cohort-glass-well border-l-2 border-l-[#F59E0B]'
                            : 'bg-white/[0.03] border-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CohortAvatar initials={c.authorInitials} size="xs" isInstructor={inst} />
                            <span className="text-xs font-semibold text-[#F4F4F5] truncate">
                              {c.authorName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                inst
                                  ? 'bg-[rgba(245,158,11,0.12)] text-[#F59E0B]'
                                  : 'bg-white/[0.06] text-[#71717A]'
                              }`}
                            >
                              {c.levelLabel}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#71717A] shrink-0">
                            {c.createdAtLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[#A1A1AA] mt-2 leading-relaxed pl-8">{c.body}</p>
                      </motion.div>
                    );
                  })
                )}
              </div>
            </div>

            <form
              onSubmit={handleSubmitComment}
              className="p-4 border-t border-white/[0.06] flex items-center gap-2.5 shrink-0"
            >
              <CohortAvatar initials={myInitials} size="sm" />
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 h-9 px-3.5 rounded-full cohort-glass-well text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
              />
              <motion.button
                type="submit"
                whileTap={{ scale: 0.94 }}
                disabled={!commentText.trim()}
                className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Reply</span>
              </motion.button>
            </form>
          </div>
        )}
      </GlassDraggableModal>

      {/* Handout / Document Preview Draggable Modal */}
      <GlassDraggableModal
        open={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        maxWidthClass="max-w-md"
      >
        {previewAttachment && (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-5 h-5 text-[#F59E0B] shrink-0" strokeWidth={1.75} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F4F5] truncate">
                    {previewAttachment.title}
                  </p>
                  {previewAttachment.meta && (
                    <p className="text-xs text-[#71717A]">{previewAttachment.meta}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="text-[#71717A] hover:text-[#F4F4F5]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              This cohort study packet contains annotated Task 2 rewrites, high-band lexical substitutions, and examiner notes calibrated for your active batch.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  toast.success(`Downloaded ${previewAttachment.title}`);
                  setPreviewAttachment(null);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#FAFAFA] text-[#0B0C0F] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        )}
      </GlassDraggableModal>
    </div>
  );
};
