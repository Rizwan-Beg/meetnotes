import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";
import { mmss, speakerBadgeClass, type Notes } from "@/lib/types";

export const metadata = { title: "Meeting Notes — MeetNotes" };

export default function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[var(--bg-app)] p-8 text-sm text-[var(--text-muted)]">
          Loading meeting notes…
        </main>
      }
    >
      <NotesView params={params} />
    </Suspense>
  );
}

async function NotesView({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const { data: m } = await db
    .from("meetings")
    .select("id,title,started_at,notes")
    .eq("share_token", token)
    .single();
  if (!m || !m.notes) notFound();

  const { data: segs } = await db
    .from("segments")
    .select("speaker,start_ms,text")
    .eq("meeting_id", m.id)
    .order("start_ms");

  const n = m.notes as Notes;
  const segments = segs ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
        <header className="border-b border-[var(--border-subtle)] pb-6">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            MeetNotes · Shared Report
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {m.title || "Meeting Notes"}
          </h1>
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            {new Date(m.started_at).toLocaleString()}
            {n.lens ? ` · ${n.lens}` : ""}
          </p>
        </header>

        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Executive Summary
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            {n.summary}
          </p>
        </section>

        {n.highlights && n.highlights.length > 0 && (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Key Highlights
            </h2>
            <ul className="space-y-2 text-sm text-[var(--text-primary)]">
              {n.highlights.map((h, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
                  <span className="leading-relaxed">{h}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {n.speaker_summaries && n.speaker_summaries.length > 0 && (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Speaker Breakdown
            </h2>
            <div className="space-y-3">
              {n.speaker_summaries.map((sp, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5"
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
                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">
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

        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Decisions
            </h2>
            {n.decisions?.length ? (
              <ul className="divide-y divide-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {n.decisions.map((d, i) => (
                  <li
                    key={i}
                    className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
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
              <p className="text-xs text-[var(--text-muted)]">None recorded.</p>
            )}
          </section>

          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Action Items
            </h2>
            {n.action_items?.length ? (
              <ul className="space-y-2">
                {n.action_items.map((a, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3"
                  >
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      {a.task}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
                      {a.owner && (
                        <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium">
                          {a.owner}
                        </span>
                      )}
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
              <p className="text-xs text-[var(--text-muted)]">None recorded.</p>
            )}
          </section>
        </div>

        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Transcript ({segments.length} segments)
          </h2>
          <div className="space-y-2 text-sm">
            {segments.map((s, i) => (
              <div
                key={i}
                className="rounded-lg border border-transparent p-2.5 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/30"
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {mmss(s.start_ms)}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${speakerBadgeClass(
                      s.speaker
                    )}`}
                  >
                    {s.speaker}
                  </span>
                </div>
                <p className="leading-relaxed text-[var(--text-primary)]">
                  {s.text}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
