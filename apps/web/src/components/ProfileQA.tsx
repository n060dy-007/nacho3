"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  analyzeProfileTranscript,
  EMPTY_ANSWERS,
  formatTranscriptMarkdown,
  PROFILE_QUESTIONS,
  SAMPLE_TRANSCRIPTS,
  stripTranscriptTimestamps,
  type ProfileQuestionId,
  type TranscriptSource,
  type UserProfilePriority,
} from "@/lib/profileInterview";
import {
  getActivePriorityServerSnapshot,
  getActivePrioritySnapshot,
  parseStoredPriority,
  saveActivePriority,
  subscribeActivePriority,
} from "@/lib/priorityStore";
import type { OccupationProfile, ScoreBenchmark } from "@/lib/scoring";

type VoiceSupport = "both" | "rec" | "tts" | "none";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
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

function getSpeechCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

const subscribeNoop = () => () => {};

function getVoiceSupportSnapshot(): VoiceSupport {
  if (typeof window === "undefined") return "none";
  const hasRec = Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);
  const hasTts = "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  if (hasRec && hasTts) return "both";
  if (hasRec) return "rec";
  if (hasTts) return "tts";
  return "none";
}

const getVoiceSupportServerSnapshot = (): VoiceSupport => "none";

const TIER_STYLE = {
  P1: "bg-accent text-paper font-semibold",
  P2: "bg-ink text-paper font-semibold",
  P3: "bg-paper text-muted shadow-border",
} as const;

export default function ProfileQA({
  mode,
  occupations,
  benchmarks,
  onApplyPriority,
  onAddTopToSuite,
}: {
  mode: "occupations" | "benchmarks";
  occupations: OccupationProfile[];
  benchmarks: ScoreBenchmark[];
  onApplyPriority?: (priority: UserProfilePriority) => void;
  onAddTopToSuite?: (priority: UserProfilePriority) => void;
}) {
  const storedRaw = useSyncExternalStore(
    subscribeActivePriority,
    getActivePrioritySnapshot,
    getActivePriorityServerSnapshot,
  );
  const voiceSupport = useSyncExternalStore(
    subscribeNoop,
    getVoiceSupportSnapshot,
    getVoiceSupportServerSnapshot,
  );

  const storedSession = useMemo(() => parseStoredPriority(storedRaw), [storedRaw]);

  const [tab, setTab] = useState<"qa" | "transcript">("qa");
  const [stepIdx, setStepIdx] = useState(0);
  const [localDraft, setLocalDraft] = useState<{
    forRaw: string;
    answers: Record<ProfileQuestionId, string>;
    freeform: string;
    sources: Partial<Record<ProfileQuestionId | "freeform", TranscriptSource>>;
  } | null>(null);
  const [showTranscriptLog, setShowTranscriptLog] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptFileRef = useRef<HTMLInputElement | null>(null);

  const answers = useMemo(
    () =>
      localDraft && localDraft.forRaw === storedRaw
        ? localDraft.answers
        : (storedSession?.answers ?? EMPTY_ANSWERS),
    [localDraft, storedRaw, storedSession],
  );

  const freeform = useMemo(
    () =>
      localDraft && localDraft.forRaw === storedRaw
        ? localDraft.freeform
        : (storedSession?.freeformTranscript ?? ""),
    [localDraft, storedRaw, storedSession],
  );

  const sources = useMemo(
    () =>
      localDraft && localDraft.forRaw === storedRaw
        ? localDraft.sources
        : (storedSession?.sources ?? {}),
    [localDraft, storedRaw, storedSession],
  );

  const currentQuestion = PROFILE_QUESTIONS[stepIdx] ?? PROFILE_QUESTIONS[0];

  const derivedPriority = useMemo(
    () =>
      analyzeProfileTranscript(
        {
          answers,
          freeformTranscript: freeform,
        },
        occupations,
        benchmarks,
      ),
    [answers, freeform, occupations, benchmarks],
  );

  function persistDraft(
    nextAnswers: Record<ProfileQuestionId, string>,
    nextFreeform: string,
    nextSources: Partial<Record<ProfileQuestionId | "freeform", TranscriptSource>>,
    persistToGlobal = false,
  ) {
    setCopiedTranscript(false);
    setLocalDraft({
      forRaw: storedRaw,
      answers: nextAnswers,
      freeform: nextFreeform,
      sources: nextSources,
    });
    if (persistToGlobal) {
      const priority = analyzeProfileTranscript(
        { answers: nextAnswers, freeformTranscript: nextFreeform },
        occupations,
        benchmarks,
      );
      if (priority.hasSignals) {
        saveActivePriority({
          version: 1,
          updatedAt: new Date().toISOString(),
          answers: nextAnswers,
          freeformTranscript: nextFreeform,
          sources: nextSources,
          priority,
        });
      }
      return priority;
    }
    return derivedPriority;
  }

  function updateAnswer(qId: ProfileQuestionId, text: string, source: TranscriptSource) {
    const nextAnswers = { ...answers, [qId]: text };
    const nextSources = { ...sources, [qId]: source };
    persistDraft(nextAnswers, freeform, nextSources, false);
  }

  function speakPrompt(text: string) {
    if (voiceSupport !== "both" && voiceSupport !== "tts") return;
    try {
      window.speechSynthesis.cancel();
      const utter = new window.SpeechSynthesisUtterance(text);
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis failures in headless or restricted contexts.
    }
  }

  function stopSpeaking() {
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {
      // Ignore.
    }
  }

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setInterimText("");
  }

  function startListening() {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicStatus("Speech recognition is not supported in this browser. Type or upload a transcript instead.");
      return;
    }
    stopSpeaking();
    stopListening();

    const targetTab = tab;
    const targetQid = currentQuestion.id;

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";

      rec.onresult = (ev) => {
        let interim = "";
        let finalized = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const item = ev.results[i];
          const text = item[0]?.transcript ?? "";
          if (item.isFinal) finalized += text;
          else interim += text;
        }
        setInterimText(interim.trim());
        const cleanFinal = finalized.trim();
        if (cleanFinal) {
          if (targetTab === "transcript") {
            const updated = freeform ? `${freeform.trimEnd()} ${cleanFinal}` : cleanFinal;
            persistDraft(answers, updated, { ...sources, freeform: "voice" }, false);
          } else {
            const existing = answers[targetQid] ?? "";
            const updated = existing ? `${existing.trimEnd()} ${cleanFinal}` : cleanFinal;
            updateAnswer(targetQid, updated, "voice");
          }
        }
      };

      rec.onerror = (ev) => {
        setMicStatus(`Microphone error (${ev.error}). You can edit the transcript directly.`);
        setListening(false);
        setInterimText("");
      };

      rec.onend = () => {
        setListening(false);
        setInterimText("");
      };

      recognitionRef.current = rec;
      rec.start();
      setMicStatus(null);
      setListening(true);
    } catch {
      setMicStatus("Could not start microphone capture. Check browser permissions or edit text directly.");
      setListening(false);
    }
  }

  function goToStep(nextIdx: number) {
    stopListening();
    const bounded = Math.max(0, Math.min(PROFILE_QUESTIONS.length - 1, nextIdx));
    setStepIdx(bounded);
    if (autoSpeak) {
      speakPrompt(PROFILE_QUESTIONS[bounded].prompt);
    }
  }

  function loadSample(sampleAnswers: Record<ProfileQuestionId, string>) {
    stopListening();
    const sampleSources: Partial<Record<ProfileQuestionId | "freeform", TranscriptSource>> = {
      role: "sample",
      failure: "sample",
      inputs: "sample",
      privacy: "sample",
      budget: "sample",
    };
    const nextPriority = persistDraft(sampleAnswers, "", sampleSources, true);
    onApplyPriority?.(nextPriority);
  }

  async function handleTranscriptUpload(file: File | undefined) {
    if (!file) return;
    try {
      const raw = await file.text();
      const cleaned = stripTranscriptTimestamps(raw);
      setUploadedName(file.name);
      persistDraft(answers, cleaned, { ...sources, freeform: "upload" }, false);
      setTab("transcript");
    } catch {
      setMicStatus("Unable to read the selected transcript file.");
    }
  }

  function commitPriorityAction() {
    stopListening();
    const saved = persistDraft(answers, freeform, sources, true);
    onApplyPriority?.(saved);
    const targetId = mode === "occupations" ? "scores" : "directory";
    document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function commitAddSuiteAction() {
    stopListening();
    const saved = persistDraft(answers, freeform, sources, true);
    onAddTopToSuite?.(saved);
    document.getElementById("directory")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearSession() {
    stopListening();
    stopSpeaking();
    setUploadedName(null);
    setMicStatus(null);
    setLocalDraft(null);
    saveActivePriority(null);
  }

  async function copyTranscript() {
    const md = formatTranscriptMarkdown(answers, freeform, derivedPriority);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  function downloadTranscriptMd() {
    const md = formatTranscriptMarkdown(answers, freeform, derivedPriority);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "profile-qa-transcript.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  const canRecord = voiceSupport === "both" || voiceSupport === "rec";
  const canSpeak = voiceSupport === "both" || voiceSupport === "tts";
  const answeredCount = PROFILE_QUESTIONS.filter((q) => (answers[q.id] ?? "").trim().length > 0).length;

  return (
    <section id="profile-qa" className="mx-auto max-w-7xl scroll-mt-4 border-b border-line px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            {mode === "occupations"
              ? "1. Profile Q&A (Voice & transcripts) -> User profile priority"
              : "1. Start with Profile Q&A (Voice & transcripts)"}
          </h2>
          <p className="text-sm text-muted">
            Speak or type five quick answers about your work. Your transcript stays in your browser and sets your
            benchmark priority stack.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {SAMPLE_TRANSCRIPTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => loadSample(s.answers)}
              className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-muted shadow-border hover:text-ink"
            >
              {s.label}
            </button>
          ))}
          {derivedPriority.hasSignals && (
            <button
              type="button"
              onClick={clearSession}
              className="h-8 cursor-pointer rounded-md px-2 text-quiet hover:text-error"
            >
              Clear Q&amp;A
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="inline-flex rounded-md bg-paper p-1 text-xs shadow-border" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "qa"}
                onClick={() => {
                  stopListening();
                  setTab("qa");
                }}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  tab === "qa" ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                Guided Q&amp;A ({answeredCount}/{PROFILE_QUESTIONS.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "transcript"}
                onClick={() => {
                  stopListening();
                  setTab("transcript");
                }}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  tab === "transcript" ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                Paste / Upload Transcript
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => (listening ? stopListening() : startListening())}
                aria-pressed={listening}
                className={`h-8 cursor-pointer rounded-md px-3 font-medium shadow-border ${
                  listening
                    ? "bg-warn text-paper"
                    : canRecord
                      ? "bg-accent text-paper hover:opacity-90"
                      : "bg-paper text-muted"
                }`}
              >
                {listening ? "Stop mic" : "Speak answer"}
              </button>
              {canSpeak && tab === "qa" && (
                <button
                  type="button"
                  onClick={() => speakPrompt(currentQuestion.prompt)}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
                >
                  Read question
                </button>
              )}
            </div>
          </div>

          {!canRecord && (
            <p className="mt-3 text-xs text-quiet">
              Browser speech recognition is unavailable here. Edit answers directly, load a sample, or upload a `.vtt`
              / `.srt` / `.txt` transcript.
            </p>
          )}
          {micStatus && (
            <p role="alert" className="mt-3 rounded border border-warn/40 px-3 py-1.5 text-xs text-warn">
              {micStatus}
            </p>
          )}

          {tab === "qa" ? (
            <div className="mt-4">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Profile interview questions">
                {PROFILE_QUESTIONS.map((q, idx) => {
                  const hasAns = (answers[q.id] ?? "").trim().length > 0;
                  const active = idx === stepIdx;
                  return (
                    <button
                      type="button"
                      key={q.id}
                      onClick={() => goToStep(idx)}
                      aria-current={active ? "step" : undefined}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 text-xs shadow-border ${
                        active ? "bg-ink text-paper" : "bg-paper text-muted hover:text-ink"
                      }`}
                    >
                      <span>{q.shortLabel}</span>
                      {hasAns && (
                        <span
                          aria-label="Answered"
                          className={`inline-block h-1.5 w-1.5 rounded-full ${active ? "bg-accent" : "bg-accent"}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor={`qa-${currentQuestion.id}`} className="text-sm font-semibold text-ink">
                    {currentQuestion.prompt}
                  </label>
                  {sources[currentQuestion.id] && (
                    <span className="text-[11px] text-quiet">Source: {sources[currentQuestion.id]}</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted">{currentQuestion.hint}</p>

                <textarea
                  id={`qa-${currentQuestion.id}`}
                  rows={4}
                  value={answers[currentQuestion.id] ?? ""}
                  onChange={(e) => updateAnswer(currentQuestion.id, e.target.value, "typed")}
                  placeholder={currentQuestion.placeholder}
                  className="mt-3 w-full min-w-0 max-w-full rounded-md bg-paper p-3 text-sm text-ink shadow-border outline-none focus:shadow-border-hover"
                />

                {listening && (
                  <p aria-live="polite" className="mt-2 text-xs text-warn">
                    Listening: {interimText || "speak your answer cleanly into the microphone..."}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
                    <input
                      type="checkbox"
                      checked={autoSpeak}
                      onChange={(e) => {
                        setAutoSpeak(e.target.checked);
                        if (!e.target.checked) stopSpeaking();
                      }}
                      className="accent-[var(--accent)]"
                    />
                    <span>Auto-read prompts aloud</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={stepIdx === 0}
                      onClick={() => goToStep(stepIdx - 1)}
                      className="h-8 cursor-pointer rounded-md bg-paper px-3 text-muted shadow-border hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx === PROFILE_QUESTIONS.length - 1}
                      onClick={() => goToStep(stepIdx + 1)}
                      className="h-8 cursor-pointer rounded-md bg-paper px-3 text-ink shadow-border hover:shadow-border-hover disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next question
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="qa-freeform" className="text-sm font-semibold text-ink">
                  Paste or dictate a continuous voice transcript
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    ref={transcriptFileRef}
                    type="file"
                    accept=".txt,.md,.vtt,.srt,text/plain"
                    className="hidden"
                    aria-label="Upload transcript file"
                    onChange={(e) => {
                      void handleTranscriptUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => transcriptFileRef.current?.click()}
                    className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-accent shadow-border hover:shadow-border-hover"
                  >
                    Upload .vtt / .srt / .txt
                  </button>
                </div>
              </div>
              {uploadedName && (
                <p className="mt-1 text-xs text-accent">Loaded &amp; stripped timestamps from {uploadedName}</p>
              )}
              <textarea
                id="qa-freeform"
                rows={6}
                value={freeform}
                onChange={(e) => persistDraft(answers, e.target.value, { ...sources, freeform: "typed" }, false)}
                placeholder="Paste a call transcript, meeting notes, or dictate continuously about your daily AI tasks, costliest mistakes, context length, privacy, and budget..."
                className="mt-3 w-full min-w-0 max-w-full rounded-md bg-paper p-3 text-sm text-ink shadow-border outline-none focus:shadow-border-hover"
              />
              {listening && (
                <p aria-live="polite" className="mt-2 text-xs text-warn">
                  Listening: {interimText || "speaking..."}
                </p>
              )}
            </div>
          )}

          <div className="mt-4 border-t border-line pt-3 text-xs">
            <button
              type="button"
              onClick={() => setShowTranscriptLog((v) => !v)}
              aria-expanded={showTranscriptLog}
              className="cursor-pointer text-muted hover:text-ink"
            >
              {showTranscriptLog ? "Hide full Q&A transcript" : "Inspect full Q&A transcript"} ({answeredCount}/
              {PROFILE_QUESTIONS.length} answered)
            </button>
            {showTranscriptLog && (
              <div className="mt-3 space-y-2 rounded-md bg-paper p-3 shadow-border">
                {PROFILE_QUESTIONS.map((q) => (
                  <div key={q.id}>
                    <div className="font-semibold text-ink">{q.shortLabel}</div>
                    <div className="text-muted">{(answers[q.id] ?? "").trim() || "(empty)"}</div>
                  </div>
                ))}
                {freeform.trim() && (
                  <div>
                    <div className="font-semibold text-ink">Transcript Notes</div>
                    <div className="text-muted">{stripTranscriptTimestamps(freeform)}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <aside aria-label="Derived User Profile Priority" className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
            <div>
              <h3 className="font-semibold">User profile priority</h3>
              <p className="text-xs text-muted">
                {derivedPriority.hasSignals
                  ? derivedPriority.blendRoleTitle
                    ? `${100 - derivedPriority.blendPct}% ${derivedPriority.primaryRoleTitle} + ${derivedPriority.blendPct}% ${derivedPriority.blendRoleTitle}`
                    : `Matched role: ${derivedPriority.primaryRoleTitle}`
                  : "Waiting for your voice or text answers"}
              </p>
            </div>
            {derivedPriority.hasSignals && (
              <span className="text-xs font-semibold text-accent">
                {derivedPriority.priorities.length} priority axes
              </span>
            )}
          </div>

          {!derivedPriority.hasSignals ? (
            <div className="mt-4 space-y-3 text-xs text-muted">
              <p>
                Speak or type into the Profile Q&amp;A, paste a `.vtt`/`.txt` transcript, or pick one of the sample roles
                above to compute your personal benchmark priority stack.
              </p>
              <p>
                Once set, your profile priority automatically organizes benchmarks in both{" "}
                <Link href="/benchmarks" className="text-accent hover:underline">
                  /benchmarks
                </Link>{" "}
                and{" "}
                <Link href="/occupations" className="text-accent hover:underline">
                  /occupations
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
                  Access: {derivedPriority.constraints.access}
                </span>
                {derivedPriority.constraints.minContext && (
                  <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
                    Context &gt;= {derivedPriority.constraints.minContext >= 1_000_000 ? "1M" : "200K"}
                  </span>
                )}
                <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
                  Cost: {derivedPriority.constraints.costPriority}
                  {derivedPriority.constraints.maxPrice !== null ? ` <= $${derivedPriority.constraints.maxPrice}/1M` : ""}
                </span>
              </div>

              <ul className="mt-4 space-y-2.5 text-xs">
                {derivedPriority.priorities.slice(0, 6).map((item) => (
                  <li key={item.benchmarkId} className="rounded-md bg-paper px-3 py-2 shadow-border">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] ${TIER_STYLE[item.tier]}`}>
                          {item.tier}
                        </span>
                        <span className="font-semibold text-ink">{item.name}</span>
                      </div>
                      <span className="font-semibold tabular-nums text-accent">{item.sharePct}%</span>
                    </div>
                    {item.evidence.length > 0 && (
                      <p className="mt-1 text-[11px] text-muted">
                        From transcript: &ldquo;{item.evidence.join('", "')}&rdquo;
                      </p>
                    )}
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {mode === "occupations" ? (
                  <button
                    type="button"
                    onClick={commitPriorityAction}
                    className="h-9 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
                  >
                    Apply priority to model scores
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={commitPriorityAction}
                      className="h-9 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
                    >
                      Organize directory by priority
                    </button>
                    {onAddTopToSuite && (
                      <button
                        type="button"
                        onClick={commitAddSuiteAction}
                        className="h-9 cursor-pointer rounded-md bg-paper px-3 font-medium text-ink shadow-border hover:shadow-border-hover"
                      >
                        Load priorities into suite.json
                      </button>
                    )}
                    <Link
                      href="/occupations"
                      onClick={commitPriorityAction}
                      className="inline-flex h-9 items-center rounded-md bg-paper px-3 text-accent shadow-border hover:shadow-border-hover"
                    >
                      Score models for this priority →
                    </Link>
                  </>
                )}

                <button
                  type="button"
                  onClick={copyTranscript}
                  className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                >
                  {copiedTranscript ? "Copied transcript" : "Copy transcript"}
                </button>
                <button
                  type="button"
                  onClick={downloadTranscriptMd}
                  className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                >
                  Download .md
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
