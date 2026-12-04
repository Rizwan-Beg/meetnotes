"use client";
import { useState } from "react";
import type { MeetingListItem } from "@/lib/types";

type Props = {
  open: boolean;
  loading: boolean;
  meetings: MeetingListItem[];
  activeId: string | null;
  selectedContextIds: string[];
  deletingId: string | null;
  onToggleContext: (id: string) => void;
  onSelectAllContext: () => void;
  onClearContext: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  onSelect: (id: string) => void;
};

export function HistoryDrawer({
  open,
  loading,
  meetings,
  activeId,
  selectedContextIds,
  deletingId,
  onToggleContext,
  onSelectAllContext,
  onClearContext,
  onDelete,
  onClose,
  onSelect,
}: Props) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Meeting History
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Check meetings to include in Assistant context
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Close
          </button>
        </div>

        {meetings.length > 0 && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
            <span className="text-[var(--text-secondary)]">
              {selectedContextIds.length} selected for Assistant
            </span>
            <div className="flex gap-3">
              <button
                onClick={onSelectAllContext}
                className="font-medium text-[var(--text-primary)] hover:underline"
              >
                Select all
              </button>
              {selectedContextIds.length > 0 && (
                <button
                  onClick={onClearContext}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <p className="text-xs text-[var(--text-muted)]">
              Loading meetings…
            </p>
          ) : meetings.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No past meetings found.
            </p>
          ) : (
            meetings.map((m) => {
              const checked = selectedContextIds.includes(m.id);
              const isConfirming = confirmId === m.id;
              const isDeleting = deletingId === m.id;
              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                    m.id === activeId
                      ? "border-[var(--border-strong)] bg-[var(--bg-subtle)]"
                      : checked
                        ? "border-[var(--border-strong)] bg-[var(--bg-subtle)]/60"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]/50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleContext(m.id)}
                    aria-label={`Include ${m.title || "Untitled Meeting"} in Assistant`}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                  />
                  <button
                    onClick={() => {
                      onSelect(m.id);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {m.title || "Untitled Meeting"}
                      </span>
                      {m.notes && (
                        <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          Notes
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-muted)]">
                      {new Date(m.started_at).toLocaleString()}
                    </div>
                  </button>

                  {isConfirming ? (
                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      <button
                        onClick={() => {
                          setConfirmId(null);
                          onDelete(m.id);
                        }}
                        disabled={isDeleting}
                        className="rounded border border-rose-500/40 bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isDeleting ? "…" : "Delete"}
                      </button>
                      <button
                        onClick={() => setConfirmId(null)}
                        className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmId(m.id)}
                      disabled={isDeleting}
                      title="Delete meeting"
                      aria-label={`Delete ${m.title || "Untitled Meeting"}`}
                      className="mt-0.5 shrink-0 rounded-md p-1.5 text-[var(--text-muted)] transition hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-40"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.5 4h11M6 4V2.5h4V4M4.5 4l.6 9.2a1 1 0 0 0 1 .8h3.8a1 1 0 0 0 1-.8L11.5 4"
                          stroke="currentColor"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
