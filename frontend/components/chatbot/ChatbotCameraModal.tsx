import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Camera,
  X,
  SwitchCamera,
  RefreshCw,
  Upload,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { SquircleIcon } from './LiquidGlassPrimitives';
import './chatbotMotion.css';

interface ChatbotCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File, previewDataUrl: string) => void;
  onFallbackUpload?: () => void;
}

type CameraStatus = 'initializing' | 'ready' | 'denied' | 'unavailable';

export const ChatbotCameraModal: React.FC<ChatbotCameraModalProps> = ({
  isOpen,
  onClose,
  onCapture,
  onFallbackUpload,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<CameraStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user') => {
      stopStream();
      setStatus('initializing');
      setErrorMessage('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setStatus('unavailable');
        setErrorMessage('Camera access is not supported in this browser environment.');
        return;
      }

      let activeStream: MediaStream | null = null;
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (primaryErr: any) {
        // Desktop webcams often reject facingMode constraints; fall back to default video input
        const errName = primaryErr?.name || '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          if (mountedRef.current) {
            setStatus('denied');
            setErrorMessage(
              'Camera permission was declined. Enable camera access in your browser settings or upload a photo instead.'
            );
          }
          return;
        }
        try {
          activeStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } catch (fallbackErr: any) {
          const fbName = fallbackErr?.name || '';
          if (!mountedRef.current) return;
          if (fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError') {
            setStatus('denied');
            setErrorMessage(
              'Camera permission was declined. Allow camera access in your browser bar or upload an image.'
            );
          } else {
            setStatus('unavailable');
            setErrorMessage(
              'No active camera was detected on this device. You can upload an essay or question paper photo instead.'
            );
          }
          return;
        }
      }

      if (!mountedRef.current || !isOpen) {
        activeStream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = activeStream;
      if (videoRef.current) {
        videoRef.current.srcObject = activeStream;
        try {
          await videoRef.current.play();
        } catch {
          // autoplay attribute handles playback in most browsers
        }
      }

      setStatus('ready');

      // Check if multiple video inputs exist for optional flip toggle
      try {
        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          if (mountedRef.current) {
            setHasMultipleCameras(videoInputs.length > 1);
          }
        }
      } catch {
        // ignore enumerateDevices error
      }
    },
    [isOpen, stopStream]
  );

  useEffect(() => {
    mountedRef.current = true;
    if (isOpen) {
      startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      mountedRef.current = false;
      stopStream();
    };
  }, [isOpen, facingMode, startCamera, stopStream]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, stopStream]);

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [stopStream, onClose]);

  const handleFlipCamera = useCallback(() => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }, []);

  const handleShutterCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video || status !== 'ready' || isCapturing) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    if (width === 0 || height === 0) return;

    setIsCapturing(true);
    setIsFlashing(true);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsCapturing(false);
      setIsFlashing(false);
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

    canvas.toBlob(
      (blob) => {
        const file = blob
          ? new File([blob], `ielts-capture-${Date.now()}.jpg`, { type: 'image/jpeg' })
          : (() => {
              const byteString = atob(dataUrl.split(',')[1]);
              const ab = new ArrayBuffer(byteString.length);
              const ia = new Uint8Array(ab);
              for (let i = 0; i < byteString.length; i++) {
                ia[i] = byteString.charCodeAt(i);
              }
              return new File([ab], `ielts-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
            })();

        window.setTimeout(() => {
          stopStream();
          setIsFlashing(false);
          setIsCapturing(false);
          onCapture(file, dataUrl);
          onClose();
        }, 180);
      },
      'image/jpeg',
      0.92
    );
  }, [status, isCapturing, stopStream, onCapture, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Capture question paper or essay image"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="lg-surface-elevated w-full max-w-[540px] rounded-[26px] p-4 sm:p-5 space-y-4"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <SquircleIcon tone="sky" size="sm">
                  <Camera className="w-4 h-4" strokeWidth={1.75} />
                </SquircleIcon>
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#F4F4F5] truncate">
                    Capture Question Paper
                  </h3>
                  <p className="text-[11.5px] text-[#9CA3AF] truncate">
                    Frame a Cambridge chart, Task 1 diagram, or essay prompt
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {hasMultipleCameras && status === 'ready' && (
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="chatbot-spring-btn p-2 rounded-full lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                    title="Switch camera"
                    aria-label="Switch camera"
                  >
                    <SwitchCamera className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="chatbot-spring-btn p-2 rounded-full lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                  title="Close camera"
                  aria-label="Close camera"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Concentric Viewfinder */}
            <div className="relative w-full aspect-[4/3] rounded-[18px] overflow-hidden bg-[#090A0E] border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  status === 'ready' ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Subtle iOS 26 Viewfinder Corner Framing Guides */}
              {status === 'ready' && (
                <div className="pointer-events-none absolute inset-4">
                  <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/65 rounded-tl-[6px]" />
                  <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/65 rounded-tr-[6px]" />
                  <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/65 rounded-bl-[6px]" />
                  <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/65 rounded-br-[6px]" />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 border border-white/15 text-[10.5px] font-medium text-[#F4F4F5]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Live Viewfinder</span>
                  </div>
                </div>
              )}

              {/* Shutter Flash Overlay */}
              {isFlashing && (
                <div className="pointer-events-none absolute inset-0 bg-white lg-camera-flash" />
              )}

              {/* Initializing State */}
              {status === 'initializing' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="w-11 h-11 rounded-full lg-recessed flex items-center justify-center text-sky-300 animate-pulse">
                    <Camera className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <p className="text-[13px] font-medium text-[#D4D4D8]">
                    Requesting camera access...
                  </p>
                </div>
              )}

              {/* Calm Permission Denied / Unavailable Recovery UI */}
              {(status === 'denied' || status === 'unavailable') && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 p-6 text-center bg-[#0D0F14]">
                  <SquircleIcon tone={status === 'denied' ? 'amber' : 'neutral'} size="lg">
                    <ShieldAlert className="w-5 h-5" strokeWidth={1.75} />
                  </SquircleIcon>
                  <div className="max-w-[340px] space-y-1">
                    <h4 className="text-[14px] font-semibold text-[#F4F4F5]">
                      {status === 'denied' ? 'Camera Permission Needed' : 'Camera Unavailable'}
                    </h4>
                    <p className="text-[12.5px] text-[#9CA3AF] leading-relaxed">
                      {errorMessage}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => startCamera(facingMode)}
                      className="chatbot-spring-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-recessed text-[12px] font-medium text-[#F4F4F5] hover:bg-white/[0.1] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Retry Camera</span>
                    </button>
                    {onFallbackUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          handleClose();
                          onFallbackUpload();
                        }}
                        className="chatbot-spring-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FAFAFA] text-[#090A0D] hover:bg-white text-[12px] font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>Upload Photo Instead</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Controls & Tactile Shutter */}
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <div className="inline-flex items-center gap-1.5 text-[11.5px] text-[#9CA3AF]">
                <Sparkles className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />
                <span>Attach directly to composer</span>
              </div>

              {status === 'ready' ? (
                <button
                  type="button"
                  onClick={handleShutterCapture}
                  disabled={isCapturing}
                  aria-label="Capture photo"
                  title="Capture photo"
                  className="chatbot-spring-btn relative w-14 h-14 rounded-full border-2 border-white/85 p-1 flex items-center justify-center hover:scale-105 cursor-pointer disabled:opacity-50"
                >
                  <span className="w-full h-full rounded-full bg-[#FAFAFA] shadow-[0_0_20px_rgba(255,255,255,0.35)]" />
                </button>
              ) : (
                <div className="w-14 h-14" aria-hidden="true" />
              )}

              <button
                type="button"
                onClick={handleClose}
                className="chatbot-spring-btn px-3.5 py-1.5 rounded-full lg-recessed text-[12px] font-medium text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ChatbotCameraModal;
