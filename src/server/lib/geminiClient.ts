import { GoogleGenAI } from '@google/genai';
import { isConfiguredEnvValue } from '../../shared/envConfig.ts';

let _ai: GoogleGenAI | null = null;
let _aiLive: GoogleGenAI | null = null;
let _aiTts: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return isConfiguredEnvValue(process.env.GEMINI_API_KEY);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!isConfiguredEnvValue(apiKey)) {
    throw new Error('GEMINI_API_KEY key not set');
  }
  if (!_ai) {
    _ai = new GoogleGenAI({
      apiKey: apiKey!.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return _ai;
}

export function getGeminiLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!isConfiguredEnvValue(apiKey)) {
    throw new Error('GEMINI_API_KEY key not set');
  }
  if (!_aiLive) {
    _aiLive = new GoogleGenAI({
      apiKey: apiKey!.trim(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return _aiLive;
}

export function getGeminiTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!isConfiguredEnvValue(apiKey)) {
    throw new Error('GEMINI_API_KEY key not set');
  }
  if (!_aiTts) {
    _aiTts = new GoogleGenAI({
      apiKey: apiKey!.trim(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return _aiTts;
}
