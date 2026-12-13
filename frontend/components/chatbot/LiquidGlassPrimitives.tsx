import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  CreditCard,
  RefreshCw,
  WifiOff,
  X,
  MicOff,
} from 'lucide-react';
import type { ChatErrorInfo } from '@/context/RayanChatContext';
import './chatbotMotion.css';

/* ─── 1. iOS Tinted Translucent Squircle Icon ────────────────────────── */

export type SquircleTone = 'neutral' | 'emerald' | 'sky' | 'amber' | 'rose';

const TONE_STYLES: Record<SquircleTone, string> = {
  neutral: 'bg-white/[0.08] text-[#F4F4F5] border-white/[0.12]',
  emerald: 'bg-emerald-400/[0.12] text-emerald-300 border-emerald-300/[0.18]',
  sky: 'bg-sky-400/[0.12] text-sky-300 border-sky-300/[0.18]',
  amber: 'bg-amber-400/[0.12] text-amber-300 border-amber-300/[0.18]',
  rose: 'bg-rose-400/[0.12] text-rose-300 border-rose-300/[0.18]',
};

interface SquircleIconProps {
  children: React.ReactNode;
  tone?: SquircleTone;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const SquircleIcon: React.FC<SquircleIconProps> = ({
  children,
  tone = 'neutral',
  size = 'md',
  className = '',
}) => {
  const sizeStyles = {
    xs: 'w-7 h-7 rounded-[10px]',
    sm: 'w-8 h-8 rounded-[11px]',
    md: 'w-10 h-10 rounded-[13px]',
    lg: 'w-12 h-12 rounded-[16px]',
  }[size];

  return (
    <div
      className={`lg-squircle inline-flex items-center justify-center shrink-0 border select-none ${sizeStyles} ${TONE_STYLES[tone]} ${className}`}
    >
      {children}
    </div>
  );
};

/* ─── 2. Fluid AI Thinking Pill ──────────────────────────────────────── */

export const ThinkingGlassPill: React.FC<{ label?: string }> = ({
  label = 'Reviewing IELTS criteria...',
}) => (
  <div className="chatbot-msg-enter inline-flex items-center gap-3 px-4 py-2.5 rounded-full lg-surface">
    <span className="relative flex h-2.5 w-2.5">
      <span className="chatbot-orb-halo absolute inline-flex h-full w-full rounded-full bg-white/50" />
      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-zinc-200" />
    </span>
    <span className="text-[13px] font-medium tracking-[-0.01em] chatbot-shimmer-text">
      {label}
    </span>
  </div>
);

/* ─── 3. Live Audio Waveform Pill ────────────────────────────────────── */

const WAVE_HEIGHTS = [10, 16, 12, 18, 9, 15, 11];

export const AudioWaveformPill: React.FC<{
  onStop?: () => void;
  compact?: boolean;
}> = ({ onStop, compact = false }) => (
  <div
    className={`lg-recessed inline-flex items-center justify-between gap-3 rounded-full ${
      compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
    }`}
  >
    <div className="flex items-center gap-2 min-w-0">
      <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse shrink-0" />
      <span className="text-[12px] font-medium text-[#F4F4F5] truncate">
        Listening...
      </span>
    </div>

    <div className="flex items-center gap-[3px] h-5 px-1" aria-hidden="true">
      {WAVE_HEIGHTS.map((h, i) => (
        <span
          key={i}
          className="chatbot-wave-bar w-[2.5px] rounded-full bg-zinc-200/90"
          style={{
            height: `${h}px`,
            animationDelay: `${i * 95}ms`,
          }}
        />
      ))}
    </div>

    {onStop && (
      <button
        type="button"
        onClick={onStop}
        className="chatbot-spring-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/15 text-[11px] font-medium text-[#F4F4F5] cursor-pointer"
        title="Stop voice capture"
      >
        <MicOff className="w-3 h-3" strokeWidth={1.75} />
        <span>Stop</span>
      </button>
    )}
  </div>
);

/* ─── 4. Quota / Suspension / 503 Liquid Glass Error Banner ──────────── */

interface GlassErrorBannerProps {
  error: ChatErrorInfo;
  onRetry?: () => void;
  onDismiss?: () => void;
  compact?: boolean;
}

export const GlassErrorBanner: React.FC<GlassErrorBannerProps> = ({
  error,
  onRetry,
  onDismiss,
  compact = false,
}) => {
  const isCredits = error.code === 'AI_CREDITS_EXHAUSTED' || error.status === 402;
  const isSuspended = error.code === 'ORG_SUSPENDED' || error.status === 403;

  const tone: SquircleTone = isSuspended ? 'rose' : isCredits ? 'amber' : 'neutral';
  const title = isSuspended
    ? 'Workspace Suspended'
    : isCredits
    ? 'AI Credits Exhausted'
    : error.status === 503 || error.code === 'AI_SERVICE_UNAVAILABLE'
    ? 'Advisor Temporarily Unavailable'
    : 'Connection Interrupted';

  return (
    <div
      role="alert"
      className={`chatbot-msg-enter lg-surface rounded-[18px] flex items-start justify-between gap-3 ${
        compact ? 'p-3' : 'p-4'
      } ${
        isSuspended
          ? 'border-rose-400/20'
          : isCredits
          ? 'border-amber-400/20'
          : 'border-white/[0.1]'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <SquircleIcon tone={tone} size={compact ? 'xs' : 'sm'}>
          {isCredits ? (
            <CreditCard className="w-4 h-4" strokeWidth={1.75} />
          ) : isSuspended ? (
            <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <WifiOff className="w-4 h-4" strokeWidth={1.75} />
          )}
        </SquircleIcon>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[13px] font-semibold tracking-[-0.01em] text-[#F4F4F5]">
              {title}
            </p>
            {error.code && (
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9CA3AF]">
                {error.code}
              </span>
            )}
          </div>
          <p className="text-[12px] text-[#9CA3AF] leading-relaxed mt-0.5">
            {error.message}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {error.retryable && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="chatbot-spring-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.1] text-[12px] font-medium text-[#F4F4F5] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Retry</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="chatbot-spring-btn p-1.5 rounded-full text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
            aria-label="Dismiss alert"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  );
};

/* ─── 5. Shared Voice / Speech-to-Text Hook ──────────────────────────── */

export function useVoiceInput(
  onTranscript: (updater: (prev: string) => string) => void
) {
  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<any>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      setSpeechSupported(true);
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: any) => {
        let interimTranscript = '';
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        const currentText = finalTranscript || interimTranscript;
        if (currentText) {
          onTranscript((prev) => {
            const trimmed = prev.trim();
            return trimmed ? `${trimmed} ${currentText.trim()}` : currentText.trim();
          });
        }
      };

      recognition.onerror = (e: any) => {
        console.warn('Speech recognition error:', e);
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
    }

    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
      }
    };
  }, [onTranscript]);

  const stopRecording = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsRecording(false);
  }, []);

  const toggleRecording = useCallback(() => {
    if (!speechSupported) {
      if (!isRecording) {
        setIsRecording(true);
        onTranscript(
          () => 'Speaking practice: I would like to improve my IELTS speaking score.'
        );
        fallbackTimerRef.current = window.setTimeout(() => {
          setIsRecording(false);
          fallbackTimerRef.current = null;
        }, 3000);
      } else {
        stopRecording();
      }
      return;
    }

    if (isRecording) {
      stopRecording();
    } else {
      try {
        recognitionRef.current?.start();
        setIsRecording(true);
      } catch (err) {
        console.warn('Could not start speech recognition:', err);
        setIsRecording(false);
      }
    }
  }, [speechSupported, isRecording, onTranscript, stopRecording]);

  return {
    isRecording,
    speechSupported,
    toggleRecording,
    stopRecording,
  };
}
