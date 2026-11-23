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

export class LiveAudioController {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private sessionSeq = 0;
  private speaking = false;
  private capturing = false;
  private onSpeakingChange?: (speaking: boolean) => void;
  private frameHandler: ((base64Pcm: string, rmsLevel: number) => void) | null = null;
  private vadThreshold = 0.012;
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

  private async cleanupMediaAndContexts(): Promise<void> {
    this.capturing = false;
    this.frameHandler = null;
    this.stopPlayback();
    try {
      this.processor?.disconnect();
      this.sourceNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.processor = null;
    this.sourceNode = null;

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
    vadThreshold = 0.012,
    handsFreeMode = false
  ): Promise<boolean> {
    const mySeq = ++this.sessionSeq;
    this.frameHandler = onAudioFrame;
    this.vadThreshold = vadThreshold;
    this.handsFreeMode = handsFreeMode;

    // Fast path: reuse warm AudioContext + MediaStream (mute/unmute instead of cold getUserMedia)
    if (this.hasWarmMic() && this.inputCtx && this.mediaStream) {
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => {});
      }
      if (!this.outputCtx || this.outputCtx.state === 'closed') {
        this.outputCtx = createAudioContext(24000);
      }
      if (this.outputCtx.state === 'suspended') {
        await this.outputCtx.resume().catch(() => {});
      }
      if (mySeq !== this.sessionSeq) return false;
      this.nextStartTime = this.outputCtx.currentTime;
      this.mediaStream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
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
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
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

    const sourceNode = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(2048, 1, 1);
    this.sourceNode = sourceNode;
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

      if (!this.handsFreeMode || rms >= this.vadThreshold) {
        this.frameHandler(float32ToPcm16Base64(pcmChannel), rms);
      } else {
        this.frameHandler('', rms);
      }
    };

    sourceNode.connect(processor);
    processor.connect(inputCtx.destination);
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
    }
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const floatData = pcm16Base64ToFloat32(base64Pcm);
    if (floatData.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, floatData.length, 24000);
    buffer.copyToChannel(floatData as Float32Array<ArrayBuffer>, 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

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
