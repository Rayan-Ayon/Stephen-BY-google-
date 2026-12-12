/**
 * Shared PCM Audio Capture utility for IELTS Speaking WebSocket sessions.
 *
 * Uses an inline Blob URL AudioWorklet (so static `/worklets/*.js` path/MIME
 * issues never occur on Vite or Vercel), with automatic fallback to
 * ScriptProcessorNode when AudioWorklet is unavailable or restricted.
 */

export const TARGET_PCM_SAMPLE_RATE = 16000;
export const PCM_CHUNK_SAMPLES = 2048; // 2048 samples @ 16kHz = 128ms = 4096 bytes
export const PCM_WORKLET_NAME = 'stephen-pcm-processor';

export const PCM_PROCESSOR_SOURCE = `
class StephenPCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = ${TARGET_PCM_SAMPLE_RATE};
    this.nativeSampleRate = sampleRate;
    this.needsResample = this.nativeSampleRate !== this.targetSampleRate;
    this.resampleRatio = this.targetSampleRate / this.nativeSampleRate;
    this.chunkSize = ${PCM_CHUNK_SAMPLES};
    this.buffer = [];
  }

  resample(float32Input) {
    if (!this.needsResample) return float32Input;
    const outputLength = Math.floor(float32Input.length * this.resampleRatio);
    const output = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const srcIndex = i / this.resampleRatio;
      const idxLow = Math.floor(srcIndex);
      const idxHigh = Math.min(idxLow + 1, float32Input.length - 1);
      const frac = srcIndex - idxLow;
      output[i] = float32Input[idxLow] * (1 - frac) + float32Input[idxHigh] * frac;
    }
    return output;
  }

  floatTo16BitPCM(float32Array) {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
      let s = Math.max(-1, Math.min(1, float32Array[i]));
      s = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(i * 2, s, true);
    }
    return buffer;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channelData = input[0];
    const resampled = this.resample(channelData);
    for (let i = 0; i < resampled.length; i++) {
      this.buffer.push(resampled[i]);
    }
    while (this.buffer.length >= this.chunkSize) {
      const chunk = new Float32Array(this.buffer.splice(0, this.chunkSize));
      const pcm16Buffer = this.floatTo16BitPCM(chunk);
      this.port.postMessage(pcm16Buffer, [pcm16Buffer]);
    }
    return true;
  }
}

try {
  registerProcessor('${PCM_WORKLET_NAME}', StephenPCMProcessor);
} catch (err) {
  // Ignore duplicate registration on reused AudioContext instances
}
`;

const registeredContexts = new WeakSet<AudioContext>();

function resampleFloat32(
  input: Float32Array,
  nativeSampleRate: number,
  targetSampleRate: number = TARGET_PCM_SAMPLE_RATE
): Float32Array {
  if (nativeSampleRate === targetSampleRate) return input;
  const ratio = targetSampleRate / nativeSampleRate;
  const outputLength = Math.floor(input.length * ratio);
  if (outputLength <= 0) return new Float32Array(0);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i / ratio;
    const idxLow = Math.floor(srcIndex);
    const idxHigh = Math.min(idxLow + 1, input.length - 1);
    const frac = srcIndex - idxLow;
    output[i] = input[idxLow] * (1 - frac) + input[idxHigh] * frac;
  }
  return output;
}

function encodePCM16LE(samples: number[]): ArrayBuffer {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    let s = Math.max(-1, Math.min(1, samples[i]));
    s = s < 0 ? s * 0x8000 : s * 0x7fff;
    view.setInt16(i * 2, s, true);
  }
  return buffer;
}

export interface PcmCaptureOptions {
  /** Existing AudioContext to attach to (a new 16kHz context is created if omitted). */
  audioContext?: AudioContext;
  /** Optional MediaDeviceInfo.deviceId for the microphone. */
  deviceId?: string;
  /** Soft limiter compression before encoding (recommended for live speech). */
  enableCompressor?: boolean;
  /** Invoked for every 128ms Little-Endian 16kHz PCM16 frame. */
  onAudioChunk: (chunk: ArrayBuffer) => void;
}

export interface PcmCaptureHandle {
  mode: 'worklet' | 'script-processor';
  audioContext: AudioContext;
  stream: MediaStream;
  cleanup: (options?: { closeContext?: boolean }) => void;
}

/**
 * Starts microphone capture and streams 16kHz mono Little-Endian Int16 PCM chunks.
 */
export async function startPcmAudioCapture(options: PcmCaptureOptions): Promise<PcmCaptureHandle> {
  const audioConstraints: MediaTrackConstraints = {
    channelCount: 1,
    sampleRate: TARGET_PCM_SAMPLE_RATE,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : {}),
  };

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  } catch (err) {
    // Retry without exact deviceId if the chosen hardware ID is stale
    if (options.deviceId) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: TARGET_PCM_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } else {
      throw err;
    }
  }

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = options.audioContext || new AudioCtx({ sampleRate: TARGET_PCM_SAMPLE_RATE });
  const ownsContext = !options.audioContext;

  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  let inputHead: AudioNode = source;
  let compressor: DynamicsCompressorNode | null = null;

  if (options.enableCompressor !== false && typeof ctx.createDynamicsCompressor === 'function') {
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-6, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(12, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.25, ctx.currentTime);
    source.connect(compressor);
    inputHead = compressor;
  }

  const muteGain = ctx.createGain();
  muteGain.gain.value = 0;

  let blobUrl: string | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;
  let mode: 'worklet' | 'script-processor' = 'script-processor';

  const canUseWorklet =
    typeof AudioWorkletNode !== 'undefined' &&
    Boolean(ctx.audioWorklet) &&
    typeof ctx.audioWorklet.addModule === 'function';

  if (canUseWorklet) {
    try {
      if (!registeredContexts.has(ctx)) {
        const blob = new Blob([PCM_PROCESSOR_SOURCE], { type: 'application/javascript' });
        blobUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(blobUrl);
        registeredContexts.add(ctx);
      }

      workletNode = new AudioWorkletNode(ctx, PCM_WORKLET_NAME);
      workletNode.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (e.data instanceof ArrayBuffer && e.data.byteLength > 0) {
          options.onAudioChunk(e.data);
        }
      };

      inputHead.connect(workletNode);
      workletNode.connect(muteGain);
      muteGain.connect(ctx.destination);
      mode = 'worklet';
    } catch (workletErr) {
      console.warn('[PCM CAPTURE] Blob AudioWorklet unavailable, falling back to ScriptProcessorNode:', workletErr);
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
        blobUrl = null;
      }
      if (workletNode) {
        try {
          workletNode.port.onmessage = null;
          workletNode.disconnect();
        } catch {
          // ignore
        }
        workletNode = null;
      }
    }
  }

  if (mode !== 'worklet') {
    const createScriptProc =
      typeof ctx.createScriptProcessor === 'function'
        ? ctx.createScriptProcessor.bind(ctx)
        : (ctx as any).createJavaScriptNode?.bind(ctx);
    if (!createScriptProc) {
      stream.getTracks().forEach((t) => t.stop());
      if (ownsContext && ctx.state !== 'closed') {
        ctx.close().catch(() => undefined);
      }
      throw new Error('Neither AudioWorklet nor ScriptProcessorNode is supported in this browser.');
    }

    scriptNode = createScriptProc(4096, 1, 1);
    const pending: number[] = [];

    scriptNode.onaudioprocess = (event: AudioProcessingEvent) => {
      const channelData = event.inputBuffer.getChannelData(0);
      if (!channelData || channelData.length === 0) return;
      const resampled = resampleFloat32(channelData, ctx.sampleRate, TARGET_PCM_SAMPLE_RATE);
      for (let i = 0; i < resampled.length; i++) {
        pending.push(resampled[i]);
      }
      while (pending.length >= PCM_CHUNK_SAMPLES) {
        const chunk = pending.splice(0, PCM_CHUNK_SAMPLES);
        options.onAudioChunk(encodePCM16LE(chunk));
      }
    };

    inputHead.connect(scriptNode);
    scriptNode.connect(muteGain);
    muteGain.connect(ctx.destination);
    mode = 'script-processor';
  }

  const cleanup = (cleanupOpts?: { closeContext?: boolean }) => {
    if (workletNode) {
      try {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      } catch {
        // ignore
      }
      workletNode = null;
    }
    if (scriptNode) {
      try {
        scriptNode.onaudioprocess = null;
        scriptNode.disconnect();
      } catch {
        // ignore
      }
      scriptNode = null;
    }
    try {
      source.disconnect();
    } catch {
      // ignore
    }
    if (compressor) {
      try {
        compressor.disconnect();
      } catch {
        // ignore
      }
      compressor = null;
    }
    try {
      muteGain.disconnect();
    } catch {
      // ignore
    }
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore
      }
    });
    if (blobUrl) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
      blobUrl = null;
    }
    const shouldClose = cleanupOpts?.closeContext ?? ownsContext;
    if (shouldClose && ctx.state !== 'closed') {
      ctx.close().catch(() => undefined);
    }
  };

  return { mode, audioContext: ctx, stream, cleanup };
}
