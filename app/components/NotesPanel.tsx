"use client";
import { useState } from "react";
import {
  LENS_OPTIONS,
  mmss,
  speakerBadgeClass,
  type MeetingLens,
  type Notes,
} from "@/lib/types";
import type { Segment } from "@/lib/stt";

type Props = {
  notes: Notes;
  segments: Segment[];
  title: string;
  lens: MeetingLens;
  onChangeLens: (l: MeetingLens) => void;
  onRegenerate: (l: MeetingLens) => void;
  regenerating: boolean;
  shareUrl: string;
};

export function NotesPanel({
  notes,
  segments,
  title,
  lens,
  onChangeLens,
  onRegenerate,
  regenerating,
  shareUrl,
}: Props) {
  const [tab, setTab] = useState<"brief" | "followup" | "analytics">("brief");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function copy(key: string, text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    });
  }

  function downloadMarkdown() {
    const lines: string[] = [
      `# ${title || "Meeting Notes"}`,
      "",
      `## Summary`,
      notes.summary,
      "",
    ];
    if (notes.highlights?.length) {
      lines.push("## Key Highlights");
      notes.highlights.forEach((h) => lines.push(`- ${h}`));
      lines.push("");
    }
    if (notes.speaker_summaries?.length) {
      lines.push("## Speaker Breakdown");
      notes.speaker_summaries.forEach((sp) => {
        lines.push(
          `### ${sp.speaker}${sp.role_or_focus ? ` (${sp.role_or_focus})` : ""}`
        );
        lines.push(sp.summary);
        sp.key_points?.forEach((kp) => lines.push(`- ${kp}`));
        lines.push("");
      });
    }
    lines.push("## Decisions");
    if (notes.decisions?.length) {
      notes.decisions.forEach((d) =>
        lines.push(`- ${d.text}${d.at ? ` (${d.at})` : ""}`)
      );
    } else {
      lines.push("_None recorded._");
    }
    lines.push("", "## Action Items");
    if (notes.action_items?.length) {
      notes.action_items.forEach((a) =>
        lines.push(
          `- [ ] ${a.task} — **${a.owner || "Unassigned"}**${a.due ? ` (Due: ${a.due})` : ""}`
        )
      );
    } else {
      lines.push("_None recorded._");
    }
    lines.push("", "## Transcript");
    segments.forEach((s) =>
      lines.push(`- **[${mmss(s.start_ms)}] ${s.speaker}:** ${s.text}`)
    );

    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title || "meetnotes").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const speakerStats = (() => {
    const map = new Map<string, { words: number; turns: number }>();
    let totalWords = 0;
    for (const s of segments) {
      const w = s.text.trim().split(/\s+/).filter(Boolean).length;
      totalWords += w;
      const prev = map.get(s.speaker) ?? { words: 0, turns: 0 };
      map.set(s.speaker, { words: prev.words + w, turns: prev.turns + 1 });
    }
    return [...map.entries()]
      .map(([speaker, st]) => ({
        speaker,
        words: st.words,
        turns: st.turns,
        pct: totalWords > 0 ? Math.round((st.words / totalWords) * 100) : 0,
      }))
      .sort((a, b) => b.words - a.words);
  })();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex gap-1 rounded-lg bg-[var(--bg-subtle)] p-0.5">
          {(
            [
              ["brief", "Brief"],
              ["followup", "Follow-ups"],
              ["analytics", "Speakers"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                tab === id
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={lens}
            onChange={(e) => {
              const next = e.target.value as MeetingLens;
              onChangeLens(next);
              onRegenerate(next);
            }}
            disabled={regenerating}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            title="Switch AI Lens & regenerate"
          >
            {LENS_OPTIONS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            onClick={downloadMarkdown}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            Export .md
          </button>
        </div>
      </div>

      {tab === "brief" && (
        <div className="space-y-4">
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-4">
            <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Executive Summary
            </h3>
            <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)]">
              {notes.summary}
            </p>
          </section>

          {notes.highlights && notes.highlights.length > 0 && (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Key Highlights
              </h3>
              <ul className="space-y-2 text-[13.5px] text-[var(--text-primary)]">
                {notes.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
                    <span className="leading-relaxed">{h}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notes.speaker_summaries && notes.speaker_summaries.length > 0 && (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Speaker Breakdown
              </h3>
              <div className="space-y-3">
                {notes.speaker_summaries.map((sp, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${speakerBadgeClass(
                          sp.speaker
                        )}`}
                      >
                        {sp.speaker}
                      </span>
                      {sp.role_or_focus && (
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {sp.role_or_focus}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
                      {sp.summary}
                    </p>
                    {sp.key_points && sp.key_points.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
                        {sp.key_points.map((kp, j) => (
                          <li key={j} className="flex gap-2">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--text-muted)]" />
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Decisions ({notes.decisions?.length ?? 0})
            </h3>
            {notes.decisions?.length ? (
              <ul className="divide-y divide-[var(--border-subtle)] text-[13.5px] text-[var(--text-primary)]">
                {notes.decisions.map((d, i) => (
                  <li
                    key={i}
                    className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"
                  >
                    <span className="leading-relaxed">{d.text}</span>
                    {d.at && (
                      <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {d.at}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                No explicit decisions recorded.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Action Items ({notes.action_items?.length ?? 0})
            </h3>
            {notes.action_items?.length ? (
              <ul className="space-y-2">
                {notes.action_items.map((a, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3"
                  >
                    <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                      {a.task}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium">
                        {a.owner || "Unassigned"}
                      </span>
                      {a.due && <span>Due {a.due}</span>}
                      {a.at && (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {a.at}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                No action items recorded.
              </p>
            )}
          </section>

          {shareUrl && (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3.5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Shareable Report
              </div>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none"
                />
                <button
                  onClick={() => copy("share", shareUrl)}
                  className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
                >
                  {copiedKey === "share" ? "Copied" : "Copy"}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
                >
                  Open
                </a>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "followup" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Follow-Up Email
              </h3>
              <button
                onClick={() =>
                  copy(
                    "email",
                    `Subject: ${notes.follow_ups?.email_subject ?? title}\n\n${notes.follow_ups?.email_body ?? notes.summary}`
                  )
                }
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {copiedKey === "email" ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="mb-2 border-b border-[var(--border-subtle)] pb-2 text-xs font-medium text-[var(--text-primary)]">
              Subject: {notes.follow_ups?.email_subject || `Follow-up: ${title}`}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {notes.follow_ups?.email_body || notes.summary}
            </pre>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Slack / Teams Recap
              </h3>
              <button
                onClick={() =>
                  copy("slack", notes.follow_ups?.slack_recap ?? notes.summary)
                }
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {copiedKey === "slack" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {notes.follow_ups?.slack_recap || notes.summary}
            </pre>
          </div>
        </div>
      )}

      {tab === "analytics" && (
        <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Speaker Talk-Time Balance
          </h3>
          {speakerStats.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No speaker data yet.
            </p>
          ) : (
            <div className="space-y-3.5">
              {speakerStats.map((st) => (
                <div key={st.speaker} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`rounded-md border px-2 py-0.5 font-medium ${speakerBadgeClass(
                        st.speaker
                      )}`}
                    >
                      {st.speaker}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {st.pct}% · {st.words}w · {st.turns} turns
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--text-primary)] transition-all"
                      style={{ width: `${st.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
