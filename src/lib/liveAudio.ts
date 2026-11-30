// Browser PCM 16kHz input capture & gapless 24kHz PCM playback for Gemini Live API
// Keeps MediaStream and AudioContexts warm across taps (mute/unmute) to eliminate cold-start lag.

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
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

export class LiveAudioController {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentSink: GainNode | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recorderMimeType = '';
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private sessionSeq = 0;
  private speaking = false;
  private capturing = false;
  private onSpeakingChange?: (speaking: boolean) => void;
  private frameHandler: ((base64Pcm: string, rmsLevel: number) => void) | null = null;
  private vadThreshold = 0.008;
  private vadHangoverFrames = 0;
  private handsFreeMode = false;

  public setOnSpeakingChange(cb?: (speaking: boolean) => void): void {
    this.onSpeakingChange = cb;
  }

  private updateSpeakingState(): void {
    const next = this.activeSources.size > 0;
    if (next !== this.speaking) {
      this.speaking = next;
      this.onSpeakingChange?.(next);
    }
  }

  private hasWarmMic(): boolean {
    if (!this.mediaStream || !this.inputCtx || !this.processor || !this.sourceNode) {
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
    try {
      const buf = this.outputCtx.createBuffer(1, pcm16k.length, 16000);
      buf.copyToChannel(pcm16k as Float32Array<ArrayBuffer>, 0);
      const src = this.outputCtx.createBufferSource();
      src.buffer = buf;
      // Connected ONLY to mixDest (never outputCtx.destination) to prevent acoustic echo
      src.connect(this.mixDest);
      src.start();
    } catch {
      // ignore mix forwarding error
    }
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

  private async cleanupMediaAndContexts(): Promise<void> {
    this.capturing = false;
    this.frameHandler = null;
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
      this.processor?.disconnect();
      this.sourceNode?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.processor = null;
    this.sourceNode = null;
    this.silentSink = null;

    const inCtx = this.inputCtx;
    const outCtx = this.outputCtx;
    this.inputCtx = null;
    this.outputCtx = null;

    if (inCtx && inCtx.state !== 'closed') {
      await inCtx.close().catch(() => {});
    }
    if (outCtx && outCtx.state !== 'closed') {
      await outCtx.close().catch(() => {});
    }
  }

  public async startMic(
    onAudioFrame: (base64Pcm: string, rmsLevel: number) => void,
    vadThreshold = 0.008,
    handsFreeMode = false
  ): Promise<boolean> {
    const mySeq = ++this.sessionSeq;
    this.frameHandler = onAudioFrame;
    this.vadThreshold = vadThreshold;
    this.vadHangoverFrames = 0;
    this.handsFreeMode = handsFreeMode;

    // Fast path: reuse warm AudioContext + MediaStream (mute/unmute instead of cold getUserMedia)
    if (this.hasWarmMic() && this.inputCtx && this.mediaStream) {
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => {});
      }
      if (!this.outputCtx || this.outputCtx.state === 'closed') {
        this.outputCtx = createAudioContext(24000);
        this.teardownMixNodes();
      }
      if (this.outputCtx.state === 'suspended') {
        await this.outputCtx.resume().catch(() => {});
      }
      if (mySeq !== this.sessionSeq) return false;
      this.nextStartTime = this.outputCtx.currentTime;
      this.mediaStream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      this.ensureMixDestination();
      this.capturing = true;
      return true;
    }

    await this.cleanupMediaAndContexts();
    if (mySeq !== this.sessionSeq) {
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or a supported browser.');
    }

    // Create & resume AudioContexts inside user gesture before awaiting getUserMedia
    const inputCtx = createAudioContext(16000);
    const outputCtx = createAudioContext(24000);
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
      await outputCtx.close().catch(() => {});
      throw err;
    }

    if (mySeq !== this.sessionSeq) {
      stream.getTracks().forEach((t) => t.stop());
      await inputCtx.close().catch(() => {});
      await outputCtx.close().catch(() => {});
      return false;
    }

    this.inputCtx = inputCtx;
    this.outputCtx = outputCtx;
    this.mediaStream = stream;
    this.nextStartTime = outputCtx.currentTime;
    this.capturing = true;
    this.frameHandler = onAudioFrame;
    this.ensureMixDestination();

    const sourceNode = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(1024, 1, 1);
    const silentSink = inputCtx.createGain();
    silentSink.gain.value = 0;
    this.sourceNode = sourceNode;
    this.processor = processor;
    this.silentSink = silentSink;

    processor.onaudioprocess = (event) => {
      if (!this.capturing || !this.frameHandler) return;
      const rawChannel = event.inputBuffer.getChannelData(0);
      const pcmChannel = downsampleTo16k(rawChannel, inputCtx.sampleRate);
      this.forwardMicToMixDest(pcmChannel);

      let sum = 0;
      for (let i = 0; i < pcmChannel.length; i++) {
        sum += pcmChannel[i] * pcmChannel[i];
      }
      const rms = Math.sqrt(sum / pcmChannel.length);

      if (!this.handsFreeMode) {
        this.frameHandler(float32ToPcm16Base64(pcmChannel), rms);
      } else if (rms >= this.vadThreshold) {
        // Keep ~1.15s of trailing quiet frames flowing after speech so Gemini VAD triggers end-of-turn immediately
        this.vadHangoverFrames = 18;
        this.frameHandler(float32ToPcm16Base64(pcmChannel), rms);
      } else if (this.vadHangoverFrames > 0) {
        this.vadHangoverFrames -= 1;
        this.frameHandler(float32ToPcm16Base64(pcmChannel), rms);
      } else {
        this.frameHandler('', rms);
      }
    };

    sourceNode.connect(processor);
    processor.connect(silentSink);
    silentSink.connect(inputCtx.destination);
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

  public playPcm24kChunk(base64Pcm: string): void {
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = createAudioContext(24000);
      this.teardownMixNodes();
    }
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }
    this.ensureMixDestination();

    const floatData = pcm16Base64ToFloat32(base64Pcm);
    if (floatData.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, floatData.length, 24000);
    buffer.copyToChannel(floatData as Float32Array<ArrayBuffer>, 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);
    if (this.mixDest) {
      src.connect(this.mixDest);
    }

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.updateSpeakingState();
    src.onended = () => {
      this.activeSources.delete(src);
      this.updateSpeakingState();
    };
  }

  // Immediate <300ms barge-in queue flush (EC-03)
  public stopPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore already stopped sources
      }
    }
    this.activeSources.clear();
    this.updateSpeakingState();
    if (this.outputCtx && this.outputCtx.state !== 'closed') {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public async stopAll(): Promise<void> {
    this.sessionSeq += 1;
    await this.cleanupMediaAndContexts();
  }
}
