"use client";
import { useState } from "react";
import type { Segment } from "@/lib/stt";

type Message = {
  role: "user" | "assistant";
  text: string;
};

type Props = {
  segments: Segment[];
  selectedContextIds: string[];
  onOpenHistory: () => void;
  onClearContext: () => void;
};

export function CopilotPanel({
  segments,
  selectedContextIds,
  onOpenHistory,
  onClearContext,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const hasContext = segments.length > 0 || selectedContextIds.length > 0;

  async function ask(mode: "ask" | "catch_up", customQuestion?: string) {
    const q = (customQuestion ?? input).trim();
    if (mode === "ask" && !q) return;
    if (!hasContext) {
      setError(
        "Start recording or select meetings from History to provide context."
      );
      return;
    }

    setError("");
    setLoading(true);
    const label = mode === "catch_up" ? "Catch me up on what I just missed" : q;
    setMessages((m) => [...m, { role: "user", text: label }]);
    if (mode === "ask" && !customQuestion) setInput("");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 50_000);

    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          question: q,
          transcript: segments.map((s) => ({
            speaker: s.speaker,
            start_ms: s.start_ms,
            text: s.text,
          })),
          history_meeting_ids: selectedContextIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Co-pilot failed");
      setMessages((m) => [...m, { role: "assistant", text: data.answer }]);
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") {
        setError("Request timed out. Please try again.");
      } else {
        setError(e instanceof Error ? e.message : "Co-pilot failed");
      }
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }

  const presets =
    selectedContextIds.length > 0
      ? [
          "Who talked about what across these meetings?",
          "Which meeting covered this tech stack?",
          "Compare action items across meetings",
        ]
      : [
          "Who talked about what so far?",
          "Any action items & owners so far?",
          "Key numbers or dates mentioned",
        ];

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Assistant
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Grounded in current &amp; selected history meetings
          </p>
        </div>
        <button
          onClick={() => ask("catch_up")}
          disabled={loading || segments.length === 0}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)] disabled:opacity-40"
        >
          Catch me up
        </button>
      </div>

      {/* Multi-Meeting Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs">
        <span className="text-[var(--text-secondary)]">
          Scope:{" "}
          <strong className="font-medium text-[var(--text-primary)]">
            {segments.length > 0 ? "Current meeting" : "No live call"}
          </strong>
          {selectedContextIds.length > 0 && (
            <span className="ml-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
              +{selectedContextIds.length} history
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {selectedContextIds.length > 0 && (
            <button
              onClick={onClearContext}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          )}
          <button
            onClick={onOpenHistory}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)]"
          >
            + History
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset}
            onClick={() => ask("ask", preset)}
            disabled={loading || !hasContext}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            {preset}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 min-h-[240px] max-h-[400px]">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[200px] items-center justify-center text-center text-xs text-[var(--text-muted)]">
            {selectedContextIds.length > 0
              ? "Ask a question across your selected history meetings."
              : "Record a meeting or select past meetings via + History."}
          </div>
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-lg px-3 py-2 text-[13px] leading-relaxed ${
                m.role === "user"
                  ? "ml-8 bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "mr-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] whitespace-pre-wrap"
              }`}
            >
              {m.text}
            </div>
          ))
        )}
        {loading && (
          <div className="text-xs text-[var(--text-muted)]">
            Analyzing transcript…
          </div>
        )}
      </div>

      {error && <p className="text-xs text-rose-500">{error}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask("ask");
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            selectedContextIds.length > 0
              ? "Ask across selected meetings…"
              : "Ask about this meeting…"
          }
          className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || !hasContext}
          className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          Ask
        </button>
      </form>
    </div>
  );
}
