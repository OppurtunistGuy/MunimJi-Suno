import type { AppLang } from '../shared/toolsContract';
import {
  DEFAULT_WAKE_WORD,
  detectAbusiveLanguage,
  matchWakeOrStopPhrase,
  type AbuseCheckResult,
} from '../shared/voiceSafetyAndWake';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecCtor = new () => BrowserSpeechRecognitionInstance;

const BCP47_BY_LANG: Record<AppLang, string> = {
  hi: 'hi-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  te: 'te-IN',
  kn: 'kn-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  en: 'en-IN',
};

export function getSpeechRecognitionLocale(lang: AppLang): string {
  return BCP47_BY_LANG[lang] || 'hi-IN';
}

function getSpeechRecCtor(): BrowserSpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecCtor;
    webkitSpeechRecognition?: BrowserSpeechRecCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface WakeEngineOptions {
  mode: 'wake-only' | 'direct-command';
  lang: AppLang;
  wakeWord: string;
  stopKeywords: string[];
  onWakeTriggered?: (trailingCommand: string) => void;
  onStopTriggered?: (matchedPhrase: string) => void;
  onAbuseDetected?: (res: AbuseCheckResult) => void;
  onDirectTranscript?: (text: string) => void;
  onPermissionDenied?: (message: string) => void;
  /** Called when the browser speech engine is really listening. */
  onListening?: () => void;
  /** Called for speech errors other than permission. fatal=true means the engine gave up. */
  onSpeechError?: (code: string, fatal: boolean) => void;
}

export class WakeWordEngine {
  private recognition: BrowserSpeechRecognitionInstance | null = null;
  private active = false;
  private restartTimer: number | null = null;
  private sessionSeq = 0;
  private lastTriggeredAt = 0;
  private stopResolvers: Array<() => void> = [];
  private options: WakeEngineOptions | null = null;
  private errorStreak = 0;

  public static isSupported(): boolean {
    return Boolean(getSpeechRecCtor());
  }

  public isRunning(): boolean {
    return this.active;
  }

  public getActiveLocale(): string {
    return getSpeechRecognitionLocale(this.options?.lang || 'hi');
  }

  public updateConfig(patch: Partial<Pick<WakeEngineOptions, 'lang' | 'wakeWord' | 'stopKeywords'>>): void {
    if (!this.options) return;
    const langChanged = patch.lang && patch.lang !== this.options.lang;
    this.options = { ...this.options, ...patch };
    if (langChanged && this.active && this.recognition) {
      // Restart recognizer seamlessly so updated language takes effect
      try {
        this.recognition.abort();
      } catch {
        // ignore abort error
      }
    }
  }

  public start(options: WakeEngineOptions): boolean {
    const Ctor = getSpeechRecCtor();
    if (!Ctor) return false;

    this.options = options;
    this.sessionSeq += 1;
    const mySeq = this.sessionSeq;
    this.active = true;
    this.errorStreak = 0;
    this.clearRestartTimer();

    this.spawnRecognizer(Ctor, mySeq);
    return true;
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private resolveStopWaiters(): void {
    const resolvers = this.stopResolvers;
    this.stopResolvers = [];
    for (const r of resolvers) r();
  }

  private spawnRecognizer(Ctor: BrowserSpeechRecCtor, mySeq: number): void {
    if (!this.active || mySeq !== this.sessionSeq || !this.options) return;

    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onstart = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // ignore cleanup error
      }
      this.recognition = null;
    }

    const rec = new Ctor();
    rec.lang = BCP47_BY_LANG[this.options.lang] || 'hi-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (!this.active || mySeq !== this.sessionSeq) return;
      this.options?.onListening?.();
    };

    rec.onresult = (ev) => {
      if (!this.active || mySeq !== this.sessionSeq || !this.options) return;
      this.errorStreak = 0;
      const opts = this.options;
      let latestInterim = '';
      let latestFinal = '';

      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const piece = res?.[0]?.transcript || '';
        if (!piece) continue;
        if (res.isFinal) {
          latestFinal = `${latestFinal} ${piece}`.trim();
        } else {
          latestInterim = `${latestInterim} ${piece}`.trim();
        }
      }

      const candidate = (latestFinal || latestInterim).trim();
      if (!candidate) return;

      const abuse = detectAbusiveLanguage(candidate, opts.lang);
      if (abuse.blocked) {
        const now = Date.now();
        if (now - this.lastTriggeredAt > 1200) {
          this.lastTriggeredAt = now;
          opts.onAbuseDetected?.(abuse);
        }
        return;
      }

      const match = matchWakeOrStopPhrase(
        candidate,
        opts.wakeWord || DEFAULT_WAKE_WORD,
        opts.stopKeywords
      );

      if (match.type === 'stop') {
        const now = Date.now();
        if (now - this.lastTriggeredAt > 700) {
          this.lastTriggeredAt = now;
          opts.onStopTriggered?.(match.matchedPhrase || 'Stop');
        }
        return;
      }

      if (opts.mode === 'wake-only') {
        if (match.type === 'wake') {
          const now = Date.now();
          if (now - this.lastTriggeredAt > 900) {
            this.lastTriggeredAt = now;
            const trailing = match.trailingCommand;
            // Release Android Chrome audio hardware BEFORE invoking wake handler
            void this.stop().then(() => {
              opts.onWakeTriggered?.(trailing);
            });
          }
        }
        return;
      }

      // Direct-command mode (serverless fallback without WS)
      if (latestFinal) {
        const cleanCmd =
          match.type === 'wake' ? match.trailingCommand.trim() : latestFinal;
        if (cleanCmd) {
          opts.onDirectTranscript?.(cleanCmd);
        } else if (match.type === 'wake') {
          opts.onWakeTriggered?.('');
        }
      }
    };

    rec.onerror = (ev) => {
      if (mySeq !== this.sessionSeq) return;
      const code = ev?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
        this.active = false;
        this.recognition = null;
        this.resolveStopWaiters();
        this.options?.onPermissionDenied?.(
          'Microphone permission is required for Speak Now / "Ok Munim Ji" wake word.'
        );
        return;
      }
      // no-speech and aborted are normal pauses, not failures
      if (code === 'no-speech' || code === 'aborted' || !code) return;
      this.errorStreak += 1;
      const fatal = this.errorStreak >= 3 || code === 'language-not-supported';
      if (fatal) {
        this.active = false;
        this.recognition = null;
        this.clearRestartTimer();
        this.resolveStopWaiters();
      }
      this.options?.onSpeechError?.(code, fatal);
    };

    rec.onend = () => {
      if (this.recognition === rec) {
        this.recognition = null;
      }
      this.resolveStopWaiters();
      if (this.active && mySeq === this.sessionSeq) {
        this.clearRestartTimer();
        this.restartTimer = window.setTimeout(() => {
          this.spawnRecognizer(Ctor, mySeq);
        }, 320);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.recognition = null;
    }
  }

  public stop(): Promise<void> {
    this.sessionSeq += 1;
    this.active = false;
    this.clearRestartTimer();
    const rec = this.recognition;
    if (!rec) {
      this.resolveStopWaiters();
      return Promise.resolve();
    }
    this.recognition = null;
    return new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        resolve();
      };
      this.stopResolvers.push(done);
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = () => {
          done();
        };
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // ignore
        }
        done();
      }
      // Guarantee Android audio lock clears promptly even if onend stalls
      window.setTimeout(done, 110);
    });
  }
}
