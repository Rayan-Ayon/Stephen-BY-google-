import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { API_BASE_URL } from '../../../src/config/api';

interface TextbookRule {
  id: string;
  book_title: string;
  chapter: string;
  page: number;
  rule_category: string;
  criterion_code?: string;
  exact_excerpt: string;
  bad_example?: string;
  good_example?: string;
}

interface BookGroup {
  book_title: string;
  rules: TextbookRule[];
  categories: string[];
}

export const InstituteKnowledgeBase: React.FC = () => {
  const [rules, setRules] = useState<TextbookRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBookTitle, setSelectedBookTitle] = useState<string | null>(null);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  const loadRules = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/ielts/textbook-rules`);
      if (!res.ok) {
        throw new Error(`Failed to load indexed textbook rules (${res.status})`);
      }
      const data = await res.json();
      const loaded: TextbookRule[] = Array.isArray(data?.rules) ? data.rules : [];
      setRules(loaded);
      if (loaded.length > 0 && !selectedBookTitle) {
        setSelectedBookTitle(loaded[0].book_title);
        setSelectedRuleId(loaded[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to RAG knowledge index.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const books = useMemo<BookGroup[]>(() => {
    const map = new Map<string, TextbookRule[]>();
    for (const rule of rules) {
      const key = rule.book_title || 'Indexed IELTS Guide';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(rule);
    }
    return Array.from(map.entries()).map(([book_title, groupRules]) => ({
      book_title,
      rules: groupRules,
      categories: Array.from(new Set(groupRules.map((r) => r.rule_category).filter(Boolean))),
    }));
  }, [rules]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.book_title.toLowerCase().includes(q) ||
        b.categories.some((c) => c.toLowerCase().includes(q)) ||
        b.rules.some(
          (r) =>
            r.exact_excerpt.toLowerCase().includes(q) ||
            r.chapter.toLowerCase().includes(q)
        )
    );
  }, [books, searchQuery]);

  const selectedBook =
    filteredBooks.find((b) => b.book_title === selectedBookTitle) ||
    filteredBooks[0] ||
    null;

  const selectedRule =
    selectedBook?.rules.find((r) => r.id === selectedRuleId) ||
    selectedBook?.rules[0] ||
    null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111216] border border-white/10 rounded-2xl p-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-400 mb-2">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Live Backend RAG Textbook Index
          </div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Institute Knowledge Base
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Verified IELTS textbook rules and examiner citations retrieved live by the AI grading engine.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search books, chapters, rules..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#09090b] border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-emerald-500 w-64"
            />
          </div>
          <button
            type="button"
            onClick={loadRules}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Index
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#111216] border border-white/10 rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Indexed Books
          </p>
          <p className="text-2xl font-bold text-white mt-1">{books.length}</p>
        </div>
        <div className="bg-[#111216] border border-white/10 rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Active Citation Rules
          </p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{rules.length}</p>
        </div>
        <div className="bg-[#111216] border border-white/10 rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Grounding Endpoint
          </p>
          <p className="text-xs font-mono text-zinc-300 mt-2">/api/ielts/textbook-rules</p>
        </div>
      </div>

      {loading ? (
        <div className="bg-[#111216] border border-white/10 rounded-2xl p-12 text-center text-xs text-zinc-400">
          Loading indexed IELTS textbook knowledge base...
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="bg-[#111216] border border-white/10 rounded-2xl p-12 text-center text-xs text-zinc-400">
          No indexed textbook rules match your search query.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Books Table / Selector */}
          <div className="lg:col-span-5 bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Indexed Sources
              </span>
              <span className="text-[11px] text-zinc-500">{filteredBooks.length} volumes</span>
            </div>
            <div className="divide-y divide-white/5">
              {filteredBooks.map((book) => {
                const isSelected = selectedBook?.book_title === book.book_title;
                return (
                  <button
                    key={book.book_title}
                    type="button"
                    onClick={() => {
                      setSelectedBookTitle(book.book_title);
                      setSelectedRuleId(book.rules[0]?.id || null);
                    }}
                    className={`w-full text-left px-5 py-4 transition-colors flex items-start justify-between gap-3 ${
                      isSelected ? 'bg-emerald-500/10 border-l-2 border-emerald-400' : 'hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                        <p className="text-sm font-semibold text-white truncate">
                          {book.book_title}
                        </p>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 truncate">
                        {book.categories.slice(0, 3).join(' · ') || 'General IELTS'}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-300">
                      {book.rules.length} rules
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rule Inspector */}
          <div className="lg:col-span-7 bg-[#111216] border border-white/10 rounded-2xl p-5 space-y-4">
            {selectedBook && (
              <>
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">{selectedBook.book_title}</h3>
                    <p className="text-[11px] text-zinc-400">
                      Select any indexed rule to inspect its textbook citation & examples.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                  {selectedBook.rules.map((rule) => {
                    const active = selectedRule?.id === rule.id;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        onClick={() => setSelectedRuleId(rule.id)}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          active
                            ? 'border-emerald-500/50 bg-emerald-500/10'
                            : 'border-white/10 bg-[#09090b] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-zinc-300">
                            {rule.chapter} · p.{rule.page}
                          </span>
                          {rule.criterion_code && (
                            <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                              {rule.criterion_code}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-white line-clamp-1">
                          {rule.rule_category}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          {rule.exact_excerpt}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {selectedRule && (
                  <div className="rounded-xl border border-white/10 bg-[#09090b] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-400">
                        {selectedRule.rule_category}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        {selectedRule.chapter}, Page {selectedRule.page}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      {selectedRule.exact_excerpt}
                    </p>
                    {(selectedRule.bad_example || selectedRule.good_example) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {selectedRule.bad_example && (
                          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-200">
                            <span className="block text-[10px] uppercase font-bold text-rose-400 mb-1">
                              Weak / Penalized
                            </span>
                            {selectedRule.bad_example}
                          </div>
                        )}
                        {selectedRule.good_example && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-200">
                            <span className="block text-[10px] uppercase font-bold text-emerald-400 mb-1">
                              Band 8+ Upgrade
                            </span>
                            {selectedRule.good_example}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default InstituteKnowledgeBase;
