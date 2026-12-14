// Browser PCM 16kHz input capture & gapless 24kHz PCM playback for Gemini Live API
// Keeps MediaStream and AudioContexts warm across taps (mute/unmute) to eliminate cold-start lag.

function arrayBufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return arrayBufferToBase64(buf);
}

export function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const len = Math.floor(bytes.length / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, len * 2);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const normalized = base64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const len = Math.floor(bytes.length / 2);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000 || inputSampleRate <= 0) {
    return input;
  }
  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function createAudioContext(preferredRate: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  try {
    return new AudioCtx({ sampleRate: preferredRate });
  } catch {
    return new AudioCtx();
  }
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported query
    }
  }
  return '';
}

function blobToCompactDataUrl(blob: Blob, maxLength = 420000): Promise<string | null> {
  return new Promise((resolve) => {
    if (!blob || blob.size === 0 || blob.size > 310000) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : null;
      if (res && res.length <= maxLength) {
        resolve(res);
      } else {
        resolve(null);
      }
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/**
 * Generates an authentic-sounding short WAV preview clip (tone cadence simulating IVR prompt + speech pauses)
 * for seeded sample IVR logs that have no live MediaRecorder WebM recording.
 */
export function createSynthesizedVoiceSampleWavUrl(durationSeconds: number, seed = 1): string {
  const sampleRate = 8000;
  const clampedSec = Math.max(4, Math.min(18, Math.round(durationSeconds || 8)));
  const numSamples = sampleRate * clampedSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const baseFreq = 165 + (seed % 5) * 22;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 0.35) {
      // Soft IVR chime start
      sample = Math.sin(2 * Math.PI * 587.33 * t) * Math.exp(-t * 6) * 0.22;
    } else {
      // Alternating conversational syllables & natural pauses
      const block = Math.floor((t - 0.35) / 0.28);
      const localT = (t - 0.35) % 0.28;
      const isPause = block % 7 === 3 || block % 11 === 8;
      const speakerShift = block >= Math.floor((clampedSec * 0.45) / 0.28) ? 1.28 : 1.0;
      if (!isPause && localT < 0.21) {
        const env = Math.sin((localT / 0.21) * Math.PI);
        const f = baseFreq * speakerShift * (1 + 0.12 * Math.sin(block * 2.1 + seed));
        sample =
          (0.55 * Math.sin(2 * Math.PI * f * t) +
            0.25 * Math.sin(2 * Math.PI * f * 2.02 * t)) *
          env *
          0.16;
      }
    }
    const pcm = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, pcm < 0 ? pcm * 0x8000 : pcm * 0x7fff, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export type AudioNoiseProfile = 'quiet' | 'noisy';

export class LiveAudioController {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private loadedWorkletCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highPassFilter: BiquadFilterNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private silentSink: GainNode | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recorderMimeType = '';
  private mixBatchQueue: Float32Array[] = [];
  private mixBatchSamples = 0;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeStreamAbort: AbortController | null = null;
  private pendingPcmQueue: string[] = [];
  private drainingPcmQueue = false;
  private playbackEpoch = 0;
  private ackEpoch = 0;
  private activePlaybackKind: 'none' | 'live_ws' | 'tts_stream' | 'tts_wav' = 'none';
  private sessionSeq = 0;
  private speaking = false;
  private capturing = false;
  private onSpeakingChange?: (speaking: boolean) => void;
  private onPlaybackBlocked?: () => void;
  private onRmsLevel?: (rms: number) => void;
  private onSpeechBargeIn?: () => void;
  private onLiveAudioTakeover?: () => void;
  private playbackBlockedNotified = false;
  private frameHandler: ((base64Pcm: string, rmsLevel: number) => void) | null = null;
  private vadThreshold = 0.008;
  private vadHangoverFrames = 0;
  private bargeInConsecutiveFrames = 0;
  private handsFreeMode = false;
  private noiseProfile: AudioNoiseProfile = 'quiet';

  public setNoiseProfile(profile: AudioNoiseProfile): void {
    this.noiseProfile = profile === 'noisy' ? 'noisy' : 'quiet';
    this.vadThreshold = this.noiseProfile === 'noisy' ? 0.022 : 0.008;
    if (this.highPassFilter && this.inputCtx && this.inputCtx.state !== 'closed') {
      try {
        this.highPassFilter.frequency.setValueAtTime(
          this.noiseProfile === 'noisy' ? 85 : 25,
          this.inputCtx.currentTime
        );
      } catch {
        // ignore audio param update errors
      }
    }
    if (this.compressorNode && this.inputCtx && this.inputCtx.state !== 'closed') {
      try {
        const t = this.inputCtx.currentTime;
        this.compressorNode.threshold.setValueAtTime(this.noiseProfile === 'noisy' ? -24 : 0, t);
        this.compressorNode.ratio.setValueAtTime(this.noiseProfile === 'noisy' ? 4 : 1, t);
      } catch {
        // ignore audio param update errors
      }
    }
  }

  public setOnSpeakingChange(cb?: (speaking: boolean) => void): void {
    this.onSpeakingChange = cb;
  }

  public setOnPlaybackBlocked(cb?: () => void): void {
    this.onPlaybackBlocked = cb;
  }

  public setOnRmsLevel(cb?: (rms: number) => void): void {
    this.onRmsLevel = cb;
  }

  public setOnSpeechBargeIn(cb?: () => void): void {
    this.onSpeechBargeIn = cb;
  }

  public setOnLiveAudioTakeover(cb?: () => void): void {
    this.onLiveAudioTakeover = cb;
  }

  public getPlaybackEpoch(): number {
    return this.playbackEpoch;
  }

  public getActivePlaybackKind(): 'none' | 'live_ws' | 'tts_stream' | 'tts_wav' {
    return this.activePlaybackKind;
  }

  public isSpeaking(): boolean {
    return this.speaking || this.activeSources.size > 0 || Boolean(this.activeHtmlAudio);
  }

  private ensureOutputPipeline(): AudioContext {
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = createAudioContext(24000);
      this.outputGain = null;
      this.mixDest = null;
    }
    if (!this.outputGain) {
      const gain = this.outputCtx.createGain();
      gain.gain.value = 1.0;
      gain.connect(this.outputCtx.destination);
      this.outputGain = gain;
    }
    return this.outputCtx;
  }

  // Must be invoked synchronously inside the user's click/tap handler before any `await`
  // so Chrome/Safari/iOS autoplay policy unlocks Web Audio playback for future WS chunks.
  public unlockOutputSynchronously(): void {
    try {
      const ctx = this.ensureOutputPipeline();
      this.playbackBlockedNotified = false;
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            this.flushPendingPcmQueue();
          })
          .catch(() => {});
      }
      const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 24000);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(this.outputGain || ctx.destination);
      src.start(0);
      if (ctx.state === 'running') {
        this.flushPendingPcmQueue();
      }
    } catch {
      // ignore unlock errors if browser blocks audio context creation
    }
  }

  public async resumeOutput(): Promise<boolean> {
    try {
      const ctx = this.ensureOutputPipeline();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        this.playbackBlockedNotified = false;
        this.flushPendingPcmQueue();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private updateSpeakingState(): void {
    const next = this.activeSources.size > 0 || Boolean(this.activeHtmlAudio);
    if (next !== this.speaking) {
      this.speaking = next;
      this.onSpeakingChange?.(next);
    }
  }

  private hasWarmMic(): boolean {
    if (
      !this.mediaStream ||
      !this.inputCtx ||
      (!this.processor && !this.workletNode) ||
      !this.sourceNode
    ) {
      return false;
    }
    if (this.inputCtx.state === 'closed') return false;
    return this.mediaStream.getAudioTracks().some((t) => t.readyState === 'live');
  }

  private ensureMixDestination(): void {
    if (!this.outputCtx || this.outputCtx.state === 'closed') return;
    if (!this.mixDest) {
      this.mixDest = this.outputCtx.createMediaStreamDestination();
    }
  }

  private flushMixBatch(): void {
    if (
      this.mixBatchSamples === 0 ||
      !this.mediaRecorder ||
      this.mediaRecorder.state !== 'recording' ||
      !this.outputCtx ||
      this.outputCtx.state !== 'running' ||
      !this.mixDest
    ) {
      this.mixBatchQueue = [];
      this.mixBatchSamples = 0;
      return;
    }
    try {
      const merged = new Float32Array(this.mixBatchSamples);
      let offset = 0;
      for (const part of this.mixBatchQueue) {
        merged.set(part, offset);
        offset += part.length;
      }
      this.mixBatchQueue = [];
      this.mixBatchSamples = 0;

      const buf = this.outputCtx.createBuffer(1, merged.length, 16000);
      buf.copyToChannel(merged as Float32Array<ArrayBuffer>, 0);
      const src = this.outputCtx.createBufferSource();
      src.buffer = buf;
      // Connected ONLY to mixDest (never outputCtx.destination) to prevent acoustic echo
      src.connect(this.mixDest);
      src.start();
    } catch {
      this.mixBatchQueue = [];
      this.mixBatchSamples = 0;
    }
  }

  private forwardMicToMixDest(pcm16k: Float32Array): void {
    if (
      !this.mediaRecorder ||
      this.mediaRecorder.state !== 'recording' ||
      !this.outputCtx ||
      this.outputCtx.state !== 'running' ||
      !this.mixDest ||
      pcm16k.length === 0
    ) {
      return;
    }
    // Batch ~240ms (3840 samples) before allocating a Web Audio buffer to eliminate GC jank
    this.mixBatchQueue.push(new Float32Array(pcm16k));
    this.mixBatchSamples += pcm16k.length;
    if (this.mixBatchSamples >= 3840) {
      this.flushMixBatch();
    }
  }

  private forwardPcm16BytesToMixDest(pcmBytes: Uint8Array): void {
    if (!this.mediaRecorder || this.mediaRecorder.state !== 'recording') return;
    this.forwardMicToMixDest(pcm16BytesToFloat32(pcmBytes));
  }

  public startSessionRecording(): void {
    this.recordedChunks = [];
    this.recorderMimeType = '';
    if (typeof MediaRecorder === 'undefined') return;
    this.ensureMixDestination();
    if (!this.mixDest) return;
    try {
      const mimeType = pickRecorderMimeType();
      this.recorderMimeType = mimeType;
      const recorder = new MediaRecorder(this.mixDest.stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 24000,
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };
      recorder.start(500);
      this.mediaRecorder = recorder;
    } catch {
      this.mediaRecorder = null;
      this.recordedChunks = [];
    }
  }

  public async stopSessionRecording(): Promise<string | null> {
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;
    if (!recorder) {
      this.recordedChunks = [];
      return null;
    }

    if (recorder.state === 'inactive') {
      const chunks = this.recordedChunks;
      this.recordedChunks = [];
      if (chunks.length === 0) return null;
      const blob = new Blob(chunks, { type: this.recorderMimeType || 'audio/webm' });
      return blobToCompactDataUrl(blob);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = async () => {
        if (settled) return;
        settled = true;
        const chunks = this.recordedChunks;
        this.recordedChunks = [];
        if (chunks.length === 0) {
          resolve(null);
          return;
        }
        const blob = new Blob(chunks, {
          type: recorder.mimeType || this.recorderMimeType || 'audio/webm',
        });
        resolve(await blobToCompactDataUrl(blob));
      };
      recorder.onstop = () => {
        void finish();
      };
      recorder.onerror = () => {
        void finish();
      };
      try {
        recorder.stop();
      } catch {
        void finish();
      }
      window.setTimeout(() => {
        void finish();
      }, 600);
    });
  }

  private teardownMixNodes(): void {
    this.mixDest = null;
  }

  private async cleanupMediaAndContexts(closeOutputCtx = true): Promise<void> {
    this.capturing = false;
    this.frameHandler = null;
    this.mixBatchQueue = [];
    this.mixBatchSamples = 0;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore stop error
      }
    }
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.stopPlayback();
    this.teardownMixNodes();
    try {
      if (this.workletNode) {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      }
      this.processor?.disconnect();
      this.highPassFilter?.disconnect();
      this.compressorNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.processor = null;
    this.workletNode = null;
    this.highPassFilter = null;
    this.compressorNode = null;
    this.sourceNode = null;
    this.silentSink = null;

    const inCtx = this.inputCtx;
    this.inputCtx = null;
    if (this.loadedWorkletCtx === inCtx) {
      this.loadedWorkletCtx = null;
    }
    if (inCtx && inCtx.state !== 'closed') {
      await inCtx.close().catch(() => {});
    }

    if (closeOutputCtx) {
      try {
        this.outputGain?.disconnect();
      } catch {
        // ignore
      }
      this.outputGain = null;
      const outCtx = this.outputCtx;
      this.outputCtx = null;
      if (outCtx && outCtx.state !== 'closed') {
        await outCtx.close().catch(() => {});
      }
    }
  }

  public async startMic(
    onAudioFrame: (base64Pcm: string, rmsLevel: number) => void,
    vadThreshold = 0.008,
    handsFreeMode = false,
    noiseProfile?: AudioNoiseProfile
  ): Promise<boolean> {
    const mySeq = ++this.sessionSeq;
    this.frameHandler = onAudioFrame;
    if (noiseProfile) {
      this.setNoiseProfile(noiseProfile);
    } else {
      this.vadThreshold = vadThreshold;
    }
    this.vadHangoverFrames = 0;
    this.handsFreeMode = handsFreeMode;

    // Fast path: reuse warm AudioContext + MediaStream (mute/unmute instead of cold getUserMedia)
    if (this.hasWarmMic() && this.inputCtx && this.mediaStream) {
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => {});
      }
      const outCtx = this.ensureOutputPipeline();
      if (outCtx.state === 'suspended') {
        await outCtx.resume().catch(() => {});
      }
      if (mySeq !== this.sessionSeq) return false;
      this.setNoiseProfile(noiseProfile || this.noiseProfile);
      this.nextStartTime = outCtx.currentTime;
      this.mediaStream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      this.ensureMixDestination();
      this.capturing = true;
      return true;
    }

    // Keep outputCtx unlocked across mic setup so user-gesture blessing is preserved
    await this.cleanupMediaAndContexts(false);
    if (mySeq !== this.sessionSeq) {
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or a supported browser.');
    }

    const inputCtx = createAudioContext(16000);
    const outputCtx = this.ensureOutputPipeline();
    if (inputCtx.state === 'suspended') {
      await inputCtx.resume().catch(() => {});
    }
    if (outputCtx.state === 'suspended') {
      await outputCtx.resume().catch(() => {});
    }

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        // Fallback for devices/browsers rejecting audio constraint dictionaries
        if (
          constraintErr instanceof DOMException &&
          (constraintErr.name === 'OverconstrainedError' || constraintErr.name === 'ConstraintNotSatisfiedError')
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }
    } catch (err) {
      await inputCtx.close().catch(() => {});
      throw err;
    }

    if (mySeq !== this.sessionSeq) {
      stream.getTracks().forEach((t) => t.stop());
      await inputCtx.close().catch(() => {});
      return false;
    }

    // Re-resume outputCtx after getUserMedia in case OS audio routing switched to PlayAndRecord
    if (outputCtx.state === 'suspended') {
      await outputCtx.resume().catch(() => {});
    }

    this.inputCtx = inputCtx;
    this.mediaStream = stream;
    this.nextStartTime = outputCtx.currentTime;
    this.capturing = true;
    this.frameHandler = onAudioFrame;
    this.ensureMixDestination();

    const sourceNode = inputCtx.createMediaStreamSource(stream);
    const highPass = inputCtx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = this.noiseProfile === 'noisy' ? 85 : 25;
    highPass.Q.value = 0.7;

    const compressor = inputCtx.createDynamicsCompressor();
    compressor.threshold.value = this.noiseProfile === 'noisy' ? -24 : 0;
    compressor.knee.value = 12;
    compressor.ratio.value = this.noiseProfile === 'noisy' ? 4 : 1;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    const silentSink = inputCtx.createGain();
    silentSink.gain.value = 0;
    this.sourceNode = sourceNode;
    this.highPassFilter = highPass;
    this.compressorNode = compressor;
    this.silentSink = silentSink;

    const dispatchVadFrame = (encodeAudio: () => string, rms: number, onSpeechActive?: () => void) => {
      if (!this.capturing || !this.frameHandler) return;
      this.onRmsLevel?.(rms);

      if (this.speaking) {
        // Responsive barge-in: require 2 consecutive strong speech frames (~80ms) above adaptive floor
        const bargeInThreshold = Math.max(this.vadThreshold * 2.4, 0.024);
        if (rms >= bargeInThreshold) {
          this.bargeInConsecutiveFrames += 1;
          this.vadHangoverFrames = 14;
          if (this.bargeInConsecutiveFrames >= 2) {
            this.bargeInConsecutiveFrames = 0;
            this.stopPlayback();
            this.onSpeechBargeIn?.();
          }
          onSpeechActive?.();
          this.frameHandler(encodeAudio(), rms);
        } else if (this.vadHangoverFrames > 0) {
          this.bargeInConsecutiveFrames = 0;
          this.vadHangoverFrames -= 1;
          onSpeechActive?.();
          this.frameHandler(encodeAudio(), rms);
        } else {
          this.bargeInConsecutiveFrames = 0;
          this.frameHandler('', rms);
        }
        return;
      }

      this.bargeInConsecutiveFrames = 0;
      if (!this.handsFreeMode) {
        onSpeechActive?.();
        this.frameHandler(encodeAudio(), rms);
      } else if (rms >= this.vadThreshold) {
        this.vadHangoverFrames = 14;
        onSpeechActive?.();
        this.frameHandler(encodeAudio(), rms);
      } else if (this.vadHangoverFrames > 0) {
        this.vadHangoverFrames -= 1;
        onSpeechActive?.();
        this.frameHandler(encodeAudio(), rms);
      } else {
        this.frameHandler('', rms);
      }
    };

    let attachedWorklet = false;
    if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
      try {
        if (this.loadedWorkletCtx !== inputCtx) {
          await inputCtx.audioWorklet.addModule('/mic-worklet.js');
          this.loadedWorkletCtx = inputCtx;
        }
        if (mySeq !== this.sessionSeq || inputCtx.state === 'closed') {
          return false;
        }
        const workletNode = new AudioWorkletNode(inputCtx, 'munim-mic-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        });
        workletNode.port.onmessage = (ev: MessageEvent<{ pcm16: ArrayBuffer; rms: number }>) => {
          if (!this.capturing || !this.frameHandler) return;
          const payload = ev.data;
          if (!payload || !payload.pcm16) return;
          const bytes = new Uint8Array(payload.pcm16);
          dispatchVadFrame(
            () => arrayBufferToBase64(bytes),
            payload.rms || 0,
            () => this.forwardPcm16BytesToMixDest(bytes)
          );
        };
        this.workletNode = workletNode;
        sourceNode.connect(highPass);
        highPass.connect(compressor);
        compressor.connect(workletNode);
        workletNode.connect(silentSink);
        silentSink.connect(inputCtx.destination);
        attachedWorklet = true;
      } catch {
        attachedWorklet = false;
      }
    }

    if (!attachedWorklet) {
      const processor = inputCtx.createScriptProcessor(1024, 1, 1);
      this.processor = processor;
      processor.onaudioprocess = (event) => {
        if (!this.capturing || !this.frameHandler) return;
        const rawChannel = event.inputBuffer.getChannelData(0);
        const pcmChannel = downsampleTo16k(rawChannel, inputCtx.sampleRate);

        let sum = 0;
        for (let i = 0; i < pcmChannel.length; i++) {
          sum += pcmChannel[i] * pcmChannel[i];
        }
        const rms = Math.sqrt(sum / pcmChannel.length);
        dispatchVadFrame(
          () => float32ToPcm16Base64(pcmChannel),
          rms,
          () => this.forwardMicToMixDest(pcmChannel)
        );
      };

      sourceNode.connect(highPass);
      highPass.connect(compressor);
      compressor.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(inputCtx.destination);
    }

    return true;
  }

  // Mute mic & flush playback while keeping AudioContext + MediaStream warm for instant re-tap
  public pauseMic(): void {
    this.sessionSeq += 1;
    this.capturing = false;
    this.frameHandler = null;
    this.stopPlayback();
    this.mediaStream?.getAudioTracks().forEach((t) => {
      t.enabled = false;
    });
  }

  private schedulePcm24kNow(outCtx: AudioContext, base64Pcm: string): void {
    this.ensureMixDestination();
    const floatData = pcm16Base64ToFloat32(base64Pcm);
    if (floatData.length === 0) return;

    const buffer = outCtx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputGain || outCtx.destination);
    if (this.mixDest) {
      src.connect(this.mixDest);
    }

    const now = outCtx.currentTime;
    if (this.nextStartTime < now || this.nextStartTime - now > 15) {
      this.nextStartTime = now;
    }
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.updateSpeakingState();
    src.onended = () => {
      this.activeSources.delete(src);
      this.updateSpeakingState();
    };
  }

  private flushPendingPcmQueue(): void {
    if (this.drainingPcmQueue || this.pendingPcmQueue.length === 0) return;
    const outCtx = this.outputCtx;
    if (!outCtx || outCtx.state !== 'running') return;
    this.drainingPcmQueue = true;
    try {
      while (this.pendingPcmQueue.length > 0 && outCtx.state === 'running') {
        const chunk = this.pendingPcmQueue.shift()!;
        this.schedulePcm24kNow(outCtx, chunk);
      }
    } finally {
      this.drainingPcmQueue = false;
    }
  }

  public playPcm24kChunk(base64Pcm: string): void {
    if (!base64Pcm) return;
    this.cancelInstantAck();
    // Strict single-voice takeover: if Gemini TTS / WAV / HTML audio was playing, stop it before Live WS speaks
    if (this.activePlaybackKind !== 'live_ws') {
      if (
        this.activePlaybackKind !== 'none' ||
        this.activeSources.size > 0 ||
        Boolean(this.activeHtmlAudio) ||
        Boolean(this.activeStreamAbort)
      ) {
        this.stopPlayback();
      }
      this.activePlaybackKind = 'live_ws';
      this.onLiveAudioTakeover?.();
    }

    const myEpoch = this.playbackEpoch;
    const outCtx = this.ensureOutputPipeline();
    if (outCtx.state !== 'running') {
      if (this.pendingPcmQueue.length < 180) {
        this.pendingPcmQueue.push(base64Pcm);
      }
      void outCtx
        .resume()
        .then(() => {
          if (myEpoch !== this.playbackEpoch || this.activePlaybackKind !== 'live_ws') return;
          this.playbackBlockedNotified = false;
          this.flushPendingPcmQueue();
        })
        .catch(() => {});
      if (!this.playbackBlockedNotified) {
        this.playbackBlockedNotified = true;
        window.setTimeout(() => {
          if (
            myEpoch === this.playbackEpoch &&
            this.outputCtx &&
            this.outputCtx.state !== 'running' &&
            this.pendingPcmQueue.length > 0
          ) {
            this.onPlaybackBlocked?.();
          }
        }, 350);
      }
      return;
    }

    this.flushPendingPcmQueue();
    this.schedulePcm24kNow(outCtx, base64Pcm);
  }

  private static readonly ACK_LOCALE_BY_LANG: Record<string, string> = {
    hi: 'hi-IN',
    mr: 'mr-IN',
    gu: 'gu-IN',
    te: 'te-IN',
    kn: 'kn-IN',
    bn: 'bn-IN',
    ta: 'ta-IN',
    en: 'en-IN',
  };

  public cancelInstantAck(): void {
    this.ackEpoch += 1;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore speechSynthesis cancel errors
    }
  }

  public playInstantAck(_text: string, _langCode: string): void {
    this.cancelInstantAck();
  }

  public async playWavBase64(base64Wav: string, mimeType = 'audio/wav'): Promise<boolean> {
    if (!base64Wav) return false;
    this.stopPlayback();
    const myEpoch = this.playbackEpoch;
    this.activePlaybackKind = 'tts_wav';
    const outCtx = this.ensureOutputPipeline();
    try {
      if (outCtx.state === 'suspended') {
        await outCtx.resume().catch(() => {});
      }
      if (myEpoch !== this.playbackEpoch) return false;
      if (outCtx.state === 'running') {
        const normalized = base64Wav.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
        const binary = atob(normalized);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const audioBuf = await outCtx.decodeAudioData(bytes.buffer.slice(0));
        if (myEpoch !== this.playbackEpoch) return false;
        const src = outCtx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(this.outputGain || outCtx.destination);
        if (this.mixDest) {
          src.connect(this.mixDest);
        }
        const startAt = Math.max(outCtx.currentTime + 0.01, this.nextStartTime);
        this.activeSources.add(src);
        this.updateSpeakingState();
        return await new Promise<boolean>((resolve) => {
          src.onended = () => {
            this.activeSources.delete(src);
            if (myEpoch === this.playbackEpoch && this.activeSources.size === 0 && !this.activeHtmlAudio) {
              this.activePlaybackKind = 'none';
            }
            this.updateSpeakingState();
            resolve(myEpoch === this.playbackEpoch);
          };
          src.start(startAt);
          this.nextStartTime = startAt + audioBuf.duration;
        });
      }
    } catch {
      if (myEpoch !== this.playbackEpoch) return false;
      // Fall back to <audio> element below
    }

    if (myEpoch !== this.playbackEpoch) return false;
    return await new Promise<boolean>((resolve) => {
      try {
        const audioEl = new Audio(`data:${mimeType};base64,${base64Wav}`);
        this.activeHtmlAudio = audioEl;
        this.updateSpeakingState();
        const cleanup = (ok: boolean) => {
          if (this.activeHtmlAudio === audioEl) {
            this.activeHtmlAudio = null;
            if (myEpoch === this.playbackEpoch && this.activeSources.size === 0) {
              this.activePlaybackKind = 'none';
            }
            this.updateSpeakingState();
          }
          resolve(ok && myEpoch === this.playbackEpoch);
        };
        audioEl.onended = () => cleanup(true);
        audioEl.onerror = () => cleanup(false);
        void audioEl.play().catch(() => {
          this.onPlaybackBlocked?.();
          cleanup(false);
        });
      } catch {
        resolve(false);
      }
    });
  }

  public playCueChime(kind: 'wake' | 'stop' | 'blocked'): void {
    try {
      const ctx = this.ensureOutputPipeline();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime + 0.01;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(this.outputGain || ctx.destination);

      if (kind === 'wake') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.06);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
      } else if (kind === 'stop') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(440.0, now + 0.05);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.1, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.14);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(349.23, now);
        osc.frequency.setValueAtTime(293.66, now + 0.07);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.start(now);
        osc.stop(now + 0.2);
      }
    } catch {
      // ignore chime errors
    }
  }

  private scheduleFloat32Pcm24k(outCtx: AudioContext, floatData: Float32Array): Promise<void> {
    if (floatData.length === 0) return Promise.resolve();
    this.ensureMixDestination();
    const buffer = outCtx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputGain || outCtx.destination);
    if (this.mixDest) {
      src.connect(this.mixDest);
    }

    const now = outCtx.currentTime;
    if (this.nextStartTime < now || this.nextStartTime - now > 15) {
      this.nextStartTime = now;
    }
    const startAt = Math.max(now + 0.012, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.updateSpeakingState();
    return new Promise<void>((resolve) => {
      src.onended = () => {
        this.activeSources.delete(src);
        this.updateSpeakingState();
        resolve();
      };
    });
  }

  public async playPcm24kStream(
    response: Response,
    abortController?: AbortController,
    isStillCurrent?: () => boolean
  ): Promise<boolean> {
    if (!response.body) return false;
    this.stopPlayback();
    const myEpoch = this.playbackEpoch;
    this.activePlaybackKind = 'tts_stream';
    if (abortController) {
      this.activeStreamAbort = abortController;
    }
    const stillActive = () =>
      myEpoch === this.playbackEpoch && (!isStillCurrent || isStillCurrent());

    const outCtx = this.ensureOutputPipeline();
    if (outCtx.state === 'suspended') {
      await outCtx.resume().catch(() => {});
    }

    const reader = response.body.getReader();
    if (!stillActive()) {
      await reader.cancel().catch(() => {});
      return false;
    }

    let leftoverByte: number | null = null;
    let pendingBytes: Uint8Array[] = [];
    let pendingLength = 0;
    const drainWaits: Promise<void>[] = [];

    const flushPending = (force = false) => {
      if (!stillActive()) return;
      if (pendingLength === 0) return;
      if (!force && pendingLength < 4800) return; // ~100ms chunks for low-latency smooth scheduling

      const total = new Uint8Array(pendingLength);
      let offset = 0;
      for (const b of pendingBytes) {
        total.set(b, offset);
        offset += b.length;
      }
      pendingBytes = [];
      pendingLength = 0;

      const floatData = pcm16BytesToFloat32(total);
      drainWaits.push(this.scheduleFloat32Pcm24k(outCtx, floatData));
    };

    try {
      while (true) {
        if (!stillActive()) {
          await reader.cancel().catch(() => {});
          return false;
        }
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.length === 0) continue;

        let combined: Uint8Array;
        if (leftoverByte !== null) {
          combined = new Uint8Array(value.length + 1);
          combined[0] = leftoverByte;
          combined.set(value, 1);
          leftoverByte = null;
        } else {
          combined = value;
        }

        if (combined.length % 2 === 1) {
          leftoverByte = combined[combined.length - 1];
          combined = combined.subarray(0, combined.length - 1);
        }
        if (combined.length > 0) {
          pendingBytes.push(combined);
          pendingLength += combined.length;
          flushPending(false);
        }
      }

      if (!stillActive()) {
        return false;
      }
      flushPending(true);
      await Promise.all(drainWaits);
      const completed = stillActive();
      if (completed && this.activeSources.size === 0 && !this.activeHtmlAudio) {
        this.activePlaybackKind = 'none';
      }
      return completed;
    } catch {
      if (myEpoch === this.playbackEpoch) {
        this.stopPlayback();
      }
      return false;
    } finally {
      if (this.activeStreamAbort === abortController) {
        this.activeStreamAbort = null;
      }
    }
  }

  // Immediate <100ms barge-in queue flush
  public stopPlayback(): void {
    this.playbackEpoch += 1;
    this.activePlaybackKind = 'none';
    this.cancelInstantAck();
    this.pendingPcmQueue = [];
    this.bargeInConsecutiveFrames = 0;
    if (this.activeStreamAbort) {
      try {
        this.activeStreamAbort.abort();
      } catch {
        // ignore abort error
      }
      this.activeStreamAbort = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore already stopped sources
      }
    }
    this.activeSources.clear();
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.src = '';
      } catch {
        // ignore
      }
      this.activeHtmlAudio = null;
    }
    this.updateSpeakingState();
    if (this.outputCtx && this.outputCtx.state !== 'closed') {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public async stopAll(): Promise<void> {
    this.sessionSeq += 1;
    await this.cleanupMediaAndContexts(true);
  }

  public async measureAmbientNoise(durationMs = 1500): Promise<{
    avgRms: number;
    peakRms: number;
    approxDbLabel: string;
    recommendedProfile: AudioNoiseProfile;
  }> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or a supported browser.');
    }

    let tempStream: MediaStream | null = null;
    try {
      tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      tempStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      });
    }

    const tempCtx = createAudioContext(16000);
    if (tempCtx.state === 'suspended') {
      await tempCtx.resume().catch(() => {});
    }

    const src = tempCtx.createMediaStreamSource(tempStream);
    const proc = tempCtx.createScriptProcessor(1024, 1, 1);
    const sink = tempCtx.createGain();
    sink.gain.value = 0;

    let sumRms = 0;
    let frames = 0;
    let peakRms = 0;

    return new Promise((resolve) => {
      proc.onaudioprocess = (ev) => {
        const buf = ev.inputBuffer.getChannelData(0);
        let sq = 0;
        for (let i = 0; i < buf.length; i++) {
          sq += buf[i] * buf[i];
        }
        const rms = Math.sqrt(sq / Math.max(1, buf.length));
        sumRms += rms;
        frames += 1;
        if (rms > peakRms) peakRms = rms;
      };

      src.connect(proc);
      proc.connect(sink);
      sink.connect(tempCtx.destination);

      window.setTimeout(() => {
        try {
          proc.disconnect();
          src.disconnect();
          sink.disconnect();
        } catch {
          // ignore
        }
        tempStream?.getTracks().forEach((t) => t.stop());
        void tempCtx.close().catch(() => {});

        const avgRms = frames > 0 ? sumRms / frames : 0.005;
        const dbApprox = Math.max(32, Math.min(85, Math.round(90 + 20 * Math.log10(Math.max(0.001, avgRms)))));
        const recommendedProfile: AudioNoiseProfile =
          avgRms >= 0.015 || peakRms >= 0.038 ? 'noisy' : 'quiet';

        resolve({
          avgRms: Number(avgRms.toFixed(4)),
          peakRms: Number(peakRms.toFixed(4)),
          approxDbLabel: `~${dbApprox} dB`,
          recommendedProfile,
        });
      }, Math.max(500, Math.min(4000, durationMs)));
    });
  }
}
