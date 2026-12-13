import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Search } from 'lucide-react';

interface RayanMessageFormatterProps {
  content: string;
  onCitationClick?: (href: string) => void;
  compact?: boolean;
}

const CodeBlockWithCopy: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [copied, setCopied] = useState(false);

  const extractText = (node: React.ReactNode): string => {
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) return node.map(extractText).join('');
    if (React.isValidElement(node) && (node.props as any)?.children) {
      return extractText((node.props as any).children);
    }
    return '';
  };

  const handleCopy = async () => {
    const raw = extractText(children).replace(/\n$/, '');
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 rounded-[16px] overflow-hidden border border-white/[0.08] bg-black/40 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] bg-white/[0.03]">
        <span className="text-[11px] font-medium tracking-wide uppercase text-[#9CA3AF]">
          Example / Structure
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
          title="Copy block"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 text-[13px] font-mono overflow-x-auto text-[#E4E4E7] leading-relaxed m-0">
        {children}
      </pre>
    </div>
  );
};

export const RayanMessageFormatter: React.FC<RayanMessageFormatterProps> = ({
  content,
  onCitationClick,
  compact = false,
}) => {
  const cleanContent = content ? content.trim() : '';

  return (
    <div
      className={`prose prose-invert max-w-none leading-[1.7] text-[#E4E4E7] ${
        compact ? 'text-[13px]' : 'text-[15px]'
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ node, ...props }) => (
            <h1
              className={`${
                compact ? 'text-[15px]' : 'text-[19px]'
              } font-semibold text-[#F4F4F5] mt-5 mb-2.5 tracking-[-0.02em]`}
              {...props}
            />
          ),
          h2: ({ node, ...props }) => (
            <h2
              className={`${
                compact ? 'text-[14px]' : 'text-[16px]'
              } font-semibold text-[#F4F4F5] mt-4 mb-2 tracking-[-0.015em] border-b border-white/[0.07] pb-1.5`}
              {...props}
            />
          ),
          h3: ({ node, ...props }) => (
            <h3
              className={`${
                compact ? 'text-[13px]' : 'text-[14px]'
              } font-semibold text-emerald-300/90 mt-3.5 mb-1.5 tracking-[-0.01em]`}
              {...props}
            />
          ),
          p: ({ node, ...props }) => (
            <p className="mb-3 last:mb-0 leading-[1.7] text-[#E4E4E7]" {...props} />
          ),
          strong: ({ node, ...props }) => (
            <strong className="font-semibold text-[#F4F4F5]" {...props} />
          ),
          ul: ({ node, ...props }) => (
            <ul
              className="list-disc list-outside pl-5 mb-3.5 space-y-1.5 text-[#D4D4D8] marker:text-zinc-500"
              {...props}
            />
          ),
          ol: ({ node, ...props }) => (
            <ol
              className="list-decimal list-outside pl-5 mb-3.5 space-y-1.5 text-[#D4D4D8] marker:text-zinc-400 tabular-nums"
              {...props}
            />
          ),
          li: ({ node, ...props }) => <li className="pl-1 leading-[1.65]" {...props} />,
          hr: () => <hr className="border-t border-white/[0.08] my-5" />,
          blockquote: ({ node, ...props }) => (
            <blockquote
              className="border-l-2 border-emerald-400/50 bg-white/[0.03] px-4 py-2.5 my-3.5 rounded-r-[12px] text-[#D4D4D8] not-italic shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
              {...props}
            />
          ),
          table: ({ node, ...props }) => (
            <div className="my-4 overflow-x-auto rounded-[14px] border border-white/[0.08] bg-white/[0.02]">
              <table className="w-full text-left border-collapse text-[13px] tabular-nums" {...props} />
            </div>
          ),
          thead: ({ node, ...props }) => (
            <thead className="bg-white/[0.04] border-b border-white/[0.08] text-[#F4F4F5]" {...props} />
          ),
          th: ({ node, ...props }) => (
            <th className="px-3.5 py-2.5 font-semibold tracking-[-0.01em] text-[12px]" {...props} />
          ),
          td: ({ node, ...props }) => (
            <td className="px-3.5 py-2.5 border-t border-white/[0.06] text-[#D4D4D8]" {...props} />
          ),
          pre: ({ node, children }) => <CodeBlockWithCopy>{children}</CodeBlockWithCopy>,
          code: ({ node, className, children, ...props }: any) => {
            const isInline =
              !className && typeof children === 'string' && !children.includes('\n');
            return isInline ? (
              <code
                className="bg-white/[0.08] border border-white/[0.07] text-[#F4F4F5] px-1.5 py-0.5 rounded-[6px] text-[0.86em] font-mono"
                {...props}
              >
                {children}
              </code>
            ) : (
              <code className="font-mono text-[13px] text-[#E4E4E7]" {...props}>
                {children}
              </code>
            );
          },
          a: ({ node, href, children, ...props }) => {
            const isDeepLink =
              href?.startsWith('#attempt/') || href?.startsWith('#rewrite/');
            if (isDeepLink) {
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    if (href && onCitationClick) {
                      onCitationClick(href);
                    }
                  }}
                  className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium bg-emerald-400/[0.1] text-emerald-300 border border-emerald-300/[0.2] hover:bg-emerald-400/[0.16] transition-colors cursor-pointer mx-1 align-baseline"
                >
                  <Search className="w-3 h-3" strokeWidth={1.75} />
                  <span>{children}</span>
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-300 underline decoration-sky-300/40 underline-offset-4 hover:text-sky-200 transition-colors"
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {cleanContent}
      </ReactMarkdown>
    </div>
  );
};

export default RayanMessageFormatter;
