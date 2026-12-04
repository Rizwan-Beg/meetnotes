"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { startSource, type Segment } from "@/lib/stt";
import {
  LENS_OPTIONS,
  mmss,
  speakerBadgeClass,
  type MeetingLens,
  type MeetingListItem,
  type Notes,
  type Pin,
} from "@/lib/types";
import { NotesPanel } from "@/app/components/NotesPanel";
import { CopilotPanel } from "@/app/components/CopilotPanel";
import { HistoryDrawer } from "@/app/components/HistoryDrawer";

type Phase =
  | "idle"
  | "starting"
  | "recording"
  | "generating"
  | "done"
  | "error";

export default function Home() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [phase, setPhase] = useState<Phase>("idle");
  const [title, setTitle] = useState("Untitled Meeting");
  const [lens, setLens] = useState<MeetingLens>("general");
  const [finals, setFinals] = useState<Segment[]>([]);
  const [interim, setInterim] = useState<Record<string, string>>({});
  const [pins, setPins] = useState<Pin[]>([]);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Notes | null>(null);
  const [rightTab, setRightTab] = useState<"notes" | "copilot">("copilot");

  const [micLevel, setMicLevel] = useState(0);
  const [tabLevel, setTabLevel] = useState(0);
  const [micDeviceLabel, setMicDeviceLabel] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [search, setSearch] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);

  const [renamingSpeaker, setRenamingSpeaker] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyList, setHistoryList] = useState<MeetingListItem[]>([]);
  const [selectedContextIds, setSelectedContextIds] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const stops = useRef<(() => void)[]>([]);
  const streams = useRef<MediaStream[]>([]);
  const ctxRef = useRef<AudioContext | null>(null);
  const activeRef = useRef(false);
  const meetingRef = useRef<string | null>(null);
  const startTsRef = useRef<number>(0);
  const countRef = useRef(0);
  const savesRef = useRef<Set<Promise<unknown>>>(new Set());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const recording = phase === "recording";

  // Initialize theme from localStorage or system preference
  useEffect(() => {
    const saved = localStorage.getItem("meetnotes-theme");
    const initial: "light" | "dark" =
      saved === "dark" || saved === "light"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("meetnotes-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  }

  // Live recording timer
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      setElapsedMs(Date.now() - startTsRef.current);
    }, 500);
    return () => clearInterval(id);
  }, [recording]);

  // Auto-scroll transcript
  useEffect(() => {
    if (autoScroll) {
      transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [finals.length, interim, autoScroll]);

  // Keyboard shortcut: press 'M' while recording to pin a moment
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        pinMoment();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recording]);

  function pinMoment() {
    if (!activeRef.current) return;
    const ms = Math.max(0, Date.now() - startTsRef.current);
    setPins((p) => [...p, { start_ms: ms }]);
  }

  async function start() {
    if (phase === "starting" || phase === "recording" || phase === "generating") {
      return;
    }
    setPhase("starting");
    setError("");
    setNotes(null);
    setFinals([]);
    setInterim({});
    setPins([]);
    setElapsedMs(0);
    setTitle("Untitled Meeting");
    setRightTab("copilot");
    countRef.current = 0;
    meetingRef.current = null;

    try {
      const ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      ctxRef.current = ctx;

      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error("Meeting create failed: " + body.error);
      const meetingId: string = body.id;
      meetingRef.current = meetingId;

      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      setMicDeviceLabel(mic.getAudioTracks()[0]?.label || "Microphone");
      streams.current = [mic];

      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      streams.current = [mic, display];

      if (display.getAudioTracks().length === 0) {
        throw new Error(
          'No tab audio captured. Pick a Chrome tab and tick "Share tab audio".'
        );
      }
      const tabAudio = new MediaStream(display.getAudioTracks());
      const startTs = Date.now();
      startTsRef.current = startTs;

      const handle = (s: Segment) => {
        if (s.is_final) {
          countRef.current += 1;
          setFinals((f) => [...f, s].sort((a, b) => a.start_ms - b.start_ms));
          setInterim((i) => ({ ...i, [s.speaker]: "" }));
          const p: Promise<unknown> = fetch("/api/segments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              meeting_id: meetingId,
              speaker: s.speaker,
              start_ms: s.start_ms,
              text: s.text,
            }),
          })
            .catch(console.error)
            .finally(() => savesRef.current.delete(p));
          savesRef.current.add(p);
        } else {
          setInterim((i) => ({ ...i, [s.speaker]: s.text }));
        }
      };

      const [stopMic, stopTab] = await Promise.all([
        startSource({
          stream: mic,
          label: "You",
          recordingStart: startTs,
          ctx,
          onSegment: handle,
          onLevel: setMicLevel,
        }),
        startSource({
          stream: tabAudio,
          label: "Remote",
          recordingStart: startTs,
          ctx,
          onSegment: handle,
          onLevel: setTabLevel,
        }),
      ]);

      stops.current = [stopMic, stopTab];
      display.getTracks().forEach((t) => t.addEventListener("ended", stop));

      activeRef.current = true;
      setPhase("recording");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to start");
      teardown();
      setPhase("error");
    }
  }

  function teardown() {
    stops.current.forEach((s) => {
      try {
        s();
      } catch {}
    });
    streams.current.forEach((st) => st.getTracks().forEach((t) => t.stop()));
    ctxRef.current?.close().catch(() => {});
    stops.current = [];
    streams.current = [];
    ctxRef.current = null;
    activeRef.current = false;
    setMicLevel(0);
    setTabLevel(0);
  }

  async function stop() {
    if (!activeRef.current) return;
    activeRef.current = false;
    teardown();
    setInterim({});
    setPhase("generating");
    await new Promise((r) => setTimeout(r, 1800));
    await Promise.allSettled([...savesRef.current]);
    await generate(lens);
  }

  async function generate(targetLens: MeetingLens = lens) {
    const id = meetingRef.current;
    if (!id) return;
    if (countRef.current === 0 && finals.length === 0) {
      setError("No speech was captured, so there is nothing to summarize.");
      setPhase("idle");
      return;
    }
    setError("");
    setPhase("generating");
    try {
      const r = await fetch(`/api/meetings/${id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lens: targetLens,
          pins,
          title: title !== "Untitled Meeting" ? title : undefined,
        }),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data) {
        throw new Error(data?.error ?? "Notes generation failed");
      }
      setNotes(data);
      if (data.title) setTitle(data.title);
      setRightTab("notes");
      setPhase("done");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Notes generation failed");
      setPhase("error");
    }
  }

  async function commitTitle(nextTitle: string) {
    const clean = nextTitle.trim() || "Untitled Meeting";
    setTitle(clean);
    if (meetingRef.current) {
      fetch(`/api/meetings/${meetingRef.current}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: clean }),
      }).catch(() => {});
    }
  }

  async function commitSpeakerRename(oldName: string) {
    const next = renameDraft.trim();
    setRenamingSpeaker(null);
    if (!next || next === oldName) return;

    setFinals((prev) =>
      prev.map((s) => (s.speaker === oldName ? { ...s, speaker: next } : s))
    );
    if (meetingRef.current) {
      await fetch(`/api/meetings/${meetingRef.current}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rename_speaker: { from: oldName, to: next },
        }),
      }).catch(console.error);
    }
  }

  async function openHistory() {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const r = await fetch("/api/meetings");
      const data = await r.json();
      setHistoryList(data.meetings ?? []);
    } catch {
      setHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handleDeleteMeeting(id: string) {
    setDeletingId(id);
    setError("");
    try {
      const r = await fetch(`/api/meetings/${id}`, { method: "DELETE" });
      if (!r.ok) {
        const data = await r.json().catch(() => null);
        throw new Error(data?.error ?? "Failed to delete meeting");
      }
      setHistoryList((prev) => prev.filter((m) => m.id !== id));
      setSelectedContextIds((prev) => prev.filter((x) => x !== id));
      if (meetingRef.current === id) {
        meetingRef.current = null;
        setFinals([]);
        setInterim({});
        setPins([]);
        setNotes(null);
        setTitle("Untitled Meeting");
        setPhase("idle");
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete meeting");
    } finally {
      setDeletingId(null);
    }
  }

  async function loadMeeting(id: string) {
    if (recording) return;
    setError("");
    try {
      const r = await fetch(`/api/meetings/${id}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error ?? "Failed to load meeting");
      meetingRef.current = data.meeting.id;
      setTitle(data.meeting.title || "Untitled Meeting");
      const segs: Segment[] = (data.segments ?? []).map(
        (s: { speaker: string; start_ms: number; text: string }) => ({
          ...s,
          is_final: true,
        })
      );
      setFinals(segs);
      countRef.current = segs.length;
      setInterim({});
      setPins(data.meeting.notes?.pins ?? []);
      if (data.meeting.notes?.lens) setLens(data.meeting.notes.lens);
      if (data.meeting.notes) {
        setNotes({
          ...data.meeting.notes,
          share_token: data.meeting.share_token,
        });
        setRightTab("notes");
        setPhase("done");
      } else {
        setNotes(null);
        setPhase("idle");
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load meeting");
    }
  }

  const filteredFinals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return finals;
    return finals.filter(
      (s) =>
        s.text.toLowerCase().includes(q) ||
        s.speaker.toLowerCase().includes(q)
    );
  }, [finals, search]);

  const shareUrl =
    notes?.share_token && typeof window !== "undefined"
      ? `${window.location.origin}/n/${notes.share_token}`
      : "";

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] transition-colors">
      {/* Minimal Editorial Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {/* Minimal waveform mark */}
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2.5 6.5v3M5.5 3.5v9M8.5 5v6M11.5 2.5v11M14 6.5v3"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={(e) => commitTitle(e.target.value)}
                className="bg-transparent text-sm font-semibold tracking-tight text-[var(--text-primary)] outline-none focus:underline sm:w-64"
                aria-label="Meeting title"
              />
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <span>MeetNotes</span>
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {mmss(elapsedMs)}
                </span>
                {recording && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                    Recording
                  </span>
                )}
                {phase === "generating" && (
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Generating notes…
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={lens}
              onChange={(e) => setLens(e.target.value as MeetingLens)}
              disabled={recording || phase === "generating"}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)] disabled:opacity-50"
              title="Choose Meeting Lens"
            >
              {LENS_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>

            <button
              onClick={openHistory}
              disabled={recording}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <span>History</span>
              {selectedContextIds.length > 0 && (
                <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                  {selectedContextIds.length}
                </span>
              )}
            </button>

            {recording && (
              <button
                onClick={pinMoment}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)]"
                title="Pin this moment (Shortcut: M)"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4 2.5h8a.5.5 0 0 1 .5.5v10.5L8 10.5l-4.5 3V3a.5.5 0 0 1 .5-.5Z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Pin ({pins.length})</span>
              </button>
            )}

            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              {theme === "dark" ? (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                  <circle
                    cx="8"
                    cy="8"
                    r="3.25"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  <path
                    d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3Z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>

            <button
              onClick={recording ? stop : start}
              disabled={phase === "starting" || phase === "generating"}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                recording
                  ? "bg-rose-600 text-white hover:bg-rose-500"
                  : "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              {recording
                ? "Stop & Summarize"
                : phase === "starting"
                  ? "Connecting…"
                  : phase === "done"
                    ? "New Meeting"
                    : "Record"}
            </button>
          </div>
        </div>

        {/* Subtle Audio Telemetry Strip */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-1.5 text-xs sm:px-6">
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-secondary)]">
                  Mic{micDeviceLabel ? ` (${micDeviceLabel})` : ""}
                </span>
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-75"
                    style={{ width: `${Math.round(micLevel * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-secondary)]">Tab Audio</span>
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-75"
                    style={{ width: `${Math.round(tabLevel * 100)}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {recording
                ? "Press M to pin a moment · Click any speaker badge to rename"
                : "Dual-stream capture · Real-time diarization"}
            </div>
          </div>
        </div>
      </header>

      {/* Error Banner */}
      {error && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            <span>{error}</span>
            {phase === "error" && meetingRef.current && finals.length > 0 && (
              <button
                onClick={() => generate(lens)}
                className="rounded-md border border-rose-500/30 bg-[var(--bg-surface)] px-3 py-1 font-medium hover:bg-[var(--bg-subtle)]"
              >
                Retry Notes
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left: Transcript */}
        <section className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Transcript
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {finals.length} segments
                {pins.length > 0 ? ` · ${pins.length} pinned` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter transcript…"
                className="w-40 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--border-strong)] sm:w-48"
              />
              <button
                onClick={() => setAutoScroll((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  autoScroll
                    ? "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                }`}
              >
                Auto-scroll
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-[440px] max-h-[68vh]">
            {filteredFinals.length === 0 &&
            Object.values(interim).every((v) => !v) ? (
              <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No active transcript
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-muted)]">
                  Click <strong>Record</strong>, allow microphone access, and
                  select your meeting tab with <strong>Share tab audio</strong>{" "}
                  enabled.
                </p>
              </div>
            ) : (
              <>
                {filteredFinals.map((s, i) => {
                  const isPinned = pins.some(
                    (p) => Math.abs(p.start_ms - s.start_ms) <= 5000
                  );
                  return (
                    <div
                      key={`${s.start_ms}-${i}`}
                      className={`rounded-xl border p-3.5 transition ${
                        isPinned
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/40"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {mmss(s.start_ms)}
                        </span>
                        {renamingSpeaker === s.speaker ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitSpeakerRename(s.speaker);
                            }}
                            className="inline-flex items-center"
                          >
                            <input
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitSpeakerRename(s.speaker)}
                              className="w-28 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs text-[var(--text-primary)] outline-none"
                            />
                          </form>
                        ) : (
                          <button
                            onClick={() => {
                              setRenamingSpeaker(s.speaker);
                              setRenameDraft(s.speaker);
                            }}
                            title="Click to rename speaker"
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition hover:opacity-80 ${speakerBadgeClass(
                              s.speaker
                            )}`}
                          >
                            {s.speaker}
                          </button>
                        )}
                        {isPinned && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            Pinned
                          </span>
                        )}
                      </div>
                      <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                        {s.text}
                      </p>
                    </div>
                  );
                })}

                {Object.entries(interim).map(
                  ([spk, text]) =>
                    text && (
                      <div
                        key={spk}
                        className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3.5 opacity-75"
                      >
                        <div className="mb-1 flex items-center gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${speakerBadgeClass(
                              spk
                            )}`}
                          >
                            {spk}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            speaking…
                          </span>
                        </div>
                        <p className="text-[13.5px] italic text-[var(--text-secondary)]">
                          {text}
                        </p>
                      </div>
                    )
                )}
                <div ref={transcriptEndRef} />
              </>
            )}
          </div>
        </section>

        {/* Right: Notes & Assistant */}
        <aside className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          <div className="mb-4 flex gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
            <button
              onClick={() => setRightTab("notes")}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                rightTab === "notes"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Notes
            </button>
            <button
              onClick={() => setRightTab("copilot")}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                rightTab === "copilot"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Assistant
            </button>
          </div>

          {rightTab === "copilot" ? (
            <CopilotPanel
              segments={finals}
              selectedContextIds={selectedContextIds}
              onOpenHistory={openHistory}
              onClearContext={() => setSelectedContextIds([])}
            />
          ) : notes ? (
            <NotesPanel
              notes={notes}
              segments={finals}
              title={title}
              lens={lens}
              onChangeLens={setLens}
              onRegenerate={(nextLens) => generate(nextLens)}
              regenerating={phase === "generating"}
              shareUrl={shareUrl}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
              <p className="max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
                {phase === "generating"
                  ? "Generating executive summary, decisions, action items, and follow-up drafts…"
                  : "Structured notes, speaker analytics, and follow-up drafts will appear here once the recording stops."}
              </p>
            </div>
          )}
        </aside>
      </main>

      <HistoryDrawer
        open={historyOpen}
        loading={historyLoading}
        meetings={historyList}
        activeId={meetingRef.current}
        selectedContextIds={selectedContextIds}
        deletingId={deletingId}
        onToggleContext={(id) =>
          setSelectedContextIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onSelectAllContext={() =>
          setSelectedContextIds(historyList.map((m) => m.id))
        }
        onClearContext={() => setSelectedContextIds([])}
        onDelete={handleDeleteMeeting}
        onClose={() => setHistoryOpen(false)}
        onSelect={loadMeeting}
      />
    </div>
  );
}
