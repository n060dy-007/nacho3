export type VoiceSupport = "both" | "rec" | "tts" | "none";

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export function getSpeechCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export const subscribeNoop = () => () => {};

export function getVoiceSupportSnapshot(): VoiceSupport {
  if (typeof window === "undefined") return "none";
  const hasRec = Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);
  const hasTts = "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  if (hasRec && hasTts) return "both";
  if (hasRec) return "rec";
  if (hasTts) return "tts";
  return "none";
}

export const getVoiceSupportServerSnapshot = (): VoiceSupport => "none";
