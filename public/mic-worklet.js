// AudioWorkletProcessor running off the main thread for 16kHz Int16 PCM capture + RMS metering.
// Transfers ~40ms frames (640 samples @ 16kHz) zero-copy to the main thread.

class MunimMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 640;
    this.ring = new Float32Array(this.chunkSamples);
    this.ringPos = 0;
    this.ratio = sampleRate > 0 ? sampleRate / this.targetRate : 1;
    this.srcFrac = 0;
  }

  process(inputs) {
    const input = inputs && inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    if (Math.abs(this.ratio - 1) < 0.01) {
      for (let i = 0; i < channel.length; i++) {
        this.ring[this.ringPos++] = channel[i];
        if (this.ringPos >= this.chunkSamples) {
          this.flushChunk();
        }
      }
    } else {
      // Lightweight linear interpolation / box step to 16kHz off main thread
      while (this.srcFrac < channel.length) {
        const idx0 = Math.floor(this.srcFrac);
        const idx1 = Math.min(idx0 + 1, channel.length - 1);
        const frac = this.srcFrac - idx0;
        const sample = channel[idx0] * (1 - frac) + channel[idx1] * frac;
        this.ring[this.ringPos++] = sample;
        if (this.ringPos >= this.chunkSamples) {
          this.flushChunk();
        }
        this.srcFrac += this.ratio;
      }
      this.srcFrac -= channel.length;
    }

    return true;
  }

  flushChunk() {
    const buf = new ArrayBuffer(this.chunkSamples * 2);
    const view = new DataView(buf);
    let sqSum = 0;
    for (let i = 0; i < this.chunkSamples; i++) {
      const clamped = Math.max(-1, Math.min(1, this.ring[i]));
      sqSum += clamped * clamped;
      view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    }
    const rms = Math.sqrt(sqSum / this.chunkSamples);
    this.port.postMessage({ pcm16: buf, rms }, [buf]);
    this.ringPos = 0;
  }
}

registerProcessor('munim-mic-processor', MunimMicProcessor);
