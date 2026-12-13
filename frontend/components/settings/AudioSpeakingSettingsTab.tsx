import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ExaminerAccent,
  SettingsState,
  TranscriptVisibility,
} from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassToggleSwitch,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface AudioSpeakingSettingsTabProps {
  audioSpeaking: SettingsState['audioSpeaking'];
  onUpdate: (patch: Partial<SettingsState['audioSpeaking']>) => void;
}

const FALLBACK_MICS = [
  { deviceId: 'default', label: 'Default System Microphone' },
  { deviceId: 'headset-mic', label: 'USB / Bluetooth Headset Mic' },
];

const FALLBACK_SPEAKERS = [
  { deviceId: 'default', label: 'Default System Speakers / Headphones' },
  { deviceId: 'headset-out', label: 'USB / Bluetooth Audio Output' },
];

const SENSITIVITY_LABELS: Record<number, string> = {
  1: 'Fast (1.5s pause)',
  2: 'Brisk (3.0s pause)',
  3: 'Balanced (5.0s pause)',
  4: 'Thoughtful (6.5s pause)',
  5: 'Patient (8.0s pause)',
};

export const AudioSpeakingSettingsTab: React.FC<AudioSpeakingSettingsTabProps> = ({
  audioSpeaking,
  onUpdate,
}) => {
  const [mics, setMics] = useState(FALLBACK_MICS);
  const [speakers, setSpeakers] = useState(FALLBACK_SPEAKERS);

  const [testingMic, setTestingMic] = useState(false);
  const [meterBars, setMeterBars] = useState<number[]>(Array(16).fill(12));
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        if (!active) return;
        const audioInputs = devices
          .filter((d) => d.kind === 'audioinput')
          .map((d, i) => ({
            deviceId: d.deviceId || `mic-${i}`,
            label: d.label || `Microphone ${i + 1}`,
          }));
        const audioOutputs = devices
          .filter((d) => d.kind === 'audiooutput')
          .map((d, i) => ({
            deviceId: d.deviceId || `spk-${i}`,
            label: d.label || `Speaker ${i + 1}`,
          }));
        if (audioInputs.length > 0) setMics(audioInputs);
        if (audioOutputs.length > 0) setSpeakers(audioOutputs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const stopMicTest = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setTestingMic(false);
    setMeterBars(Array(16).fill(12));
  };

  useEffect(() => {
    return () => stopMicTest();
  }, []);

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }

    setTestingMic(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);

      timerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(bins);
        const nextBars = Array.from({ length: 16 }, (_, i) => {
          const val = bins[i % bins.length] || 0;
          return Math.max(14, Math.min(100, Math.round((val / 255) * 100)));
        });
        setMeterBars(nextBars);
      }, 70);
    } catch {
      // Graceful preview simulation if browser mic permission is denied/unavailable
      toast.info('Microphone permission unavailable — showing input preview meter');
      timerRef.current = window.setInterval(() => {
        setMeterBars(
          Array.from({ length: 16 }, (_, i) => {
            const wave = Math.sin(Date.now() / 180 + i * 0.65) * 0.5 + 0.5;
            return Math.round(18 + wave * 68);
          })
        );
      }, 90);
    }
  };

  const playTestChime = () => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.36);
      });
      window.setTimeout(() => ctx.close().catch(() => {}), 900);
      toast.success('Played test chime');
    } catch {
      toast.info('Audio output ready');
    }
  };

  return (
    <div className="space-y-6">
      {/* Microphone & Input Check Card */}
      <SettingsGroupCard
        title="Microphone & Input Check"
        description="Verify your mic input and speaker playback before entering a live Speaking Partner call."
      >
        <SettingsRow
          label="Microphone Input"
          description="Selected audio capture device for Gemini Live Speaking sessions."
          control={
            <select
              value={audioSpeaking.selectedMicId}
              onChange={(e) => onUpdate({ selectedMicId: e.target.value })}
              className="w-60 h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId} className="bg-[#121419]">
                  {m.label}
                </option>
              ))}
            </select>
          }
        />

        <div className="px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#F4F4F5]">Live Input Level Meter</p>
              <p className="text-xs text-[#71717A]">
                Speak naturally to test signal clarity before starting Part 1–3 mocks.
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={toggleMicTest}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                testingMic
                  ? 'bg-[rgba(245,158,11,0.15)] border-[#F59E0B]/40 text-[#F59E0B]'
                  : 'bg-[#FAFAFA] hover:bg-white border-[#FAFAFA] text-[#0B0C0F]'
              }`}
            >
              {testingMic ? (
                <>
                  <MicOff className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Stop Test</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Test Mic</span>
                </>
              )}
            </motion.button>
          </div>

          {/* 16-bar Liquid Glass Level Meter */}
          <div className="rounded-[14px] settings-glass-well px-4 py-3 flex items-end gap-1.5 h-12">
            {meterBars.map((val, i) => (
              <div
                key={i}
                className={`flex-1 rounded-full transition-all duration-100 ${
                  testingMic && val > 55
                    ? 'bg-[#F59E0B]'
                    : testingMic
                      ? 'bg-emerald-400/80'
                      : 'bg-white/15'
                }`}
                style={{ height: `${val}%` }}
              />
            ))}
          </div>
        </div>

        <SettingsRow
          label="Speaker Output"
          description="Playback device for Examiner Mohona and Listening exams."
          control={
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={audioSpeaking.selectedSpeakerId}
                onChange={(e) => onUpdate({ selectedSpeakerId: e.target.value })}
                className="w-48 h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
              >
                {speakers.map((s) => (
                  <option key={s.deviceId} value={s.deviceId} className="bg-[#121419]">
                    {s.label}
                  </option>
                ))}
              </select>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={playTestChime}
                className="h-9 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                <span>Play Test Chime</span>
              </motion.button>
            </div>
          }
        />
      </SettingsGroupCard>

      {/* Examiner & Live Speaking Behavior */}
      <SettingsGroupCard
        title="Examiner & Live Speaking Behavior"
        description="Configure voice profile, transcript visibility, and automatic turn detection."
      >
        <SettingsRow
          label="Examiner Accent"
          description="Preferred examiner voice calibration during Speaking simulations."
          control={
            <GlassSegmentedControl<ExaminerAccent>
              value={audioSpeaking.examinerAccent}
              onChange={(examinerAccent) => onUpdate({ examinerAccent })}
              layoutId="settingsAccentPill"
              options={[
                { id: 'British', label: 'British' },
                { id: 'Australian', label: 'Australian' },
                { id: 'North American', label: 'North American' },
                { id: 'Mixed', label: 'Mixed' },
              ]}
            />
          }
        />

        <SettingsRow
          label="Speaking Transcript Visibility"
          description="Hide live text to simulate an authentic face-to-face IELTS interview."
          control={
            <GlassSegmentedControl<TranscriptVisibility>
              value={audioSpeaking.transcriptVisibility}
              onChange={(transcriptVisibility) => onUpdate({ transcriptVisibility })}
              layoutId="settingsTranscriptVisPill"
              options={[
                { id: 'Show Live', label: 'Show Live' },
                { id: 'Hide Until Finished', label: 'Hide Until Finished' },
              ]}
            />
          }
        />

        <SettingsRow
          label="Auto-Pause Turn Detection Sensitivity"
          description="Adjust how long silence triggers auto-send before Mohona responds."
          badge={
            <span className="px-2 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] text-[11px] font-medium text-[#F59E0B]">
              {SENSITIVITY_LABELS[audioSpeaking.turnDetectionSensitivity]}
            </span>
          }
          control={
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] text-[#71717A]">Fast</span>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={audioSpeaking.turnDetectionSensitivity}
                onChange={(e) =>
                  onUpdate({ turnDetectionSensitivity: Number(e.target.value) })
                }
                className="w-32 settings-range-slider"
                aria-label="Auto-Pause Turn Detection Sensitivity"
              />
              <span className="text-[11px] text-[#71717A]">Patient</span>
            </div>
          }
        />

        <SettingsRow
          label="Save Speaking Audio Recordings to Workspace History"
          description="Keep call recordings and AI feedback available inside Your Recordings."
          control={
            <GlassToggleSwitch
              checked={audioSpeaking.saveSpeakingRecordings}
              onChange={(saveSpeakingRecordings) =>
                onUpdate({ saveSpeakingRecordings })
              }
              ariaLabel="Save Speaking Audio Recordings to Workspace History"
            />
          }
        />
      </SettingsGroupCard>
    </div>
  );
};
