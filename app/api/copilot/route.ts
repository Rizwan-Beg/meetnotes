import { db } from "@/lib/supabase";
import {
  GEMINI_FAST_MODELS,
  formatTimestamp,
  generateWithFallback,
} from "@/lib/gemini";

export const maxDuration = 60;

type TranscriptItem = {
  speaker: string;
  start_ms: number;
  text: string;
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question: string = body?.question ?? "";
  const mode: "ask" | "catch_up" =
    body?.mode === "catch_up" ? "catch_up" : "ask";
  const transcript: TranscriptItem[] = Array.isArray(body?.transcript)
    ? body.transcript
    : [];
  const historyIds: string[] = Array.isArray(body?.history_meeting_ids)
    ? body.history_meeting_ids.filter((id: unknown) => typeof id === "string")
    : [];

  if (transcript.length === 0 && historyIds.length === 0) {
    return Response.json(
      {
        error:
          "No transcript or selected history meetings available yet to analyze.",
      },
      { status: 400 }
    );
  }
  if (mode === "ask" && !question.trim()) {
    return Response.json({ error: "Please enter a question." }, { status: 400 });
  }

  const sections: string[] = [];

  if (transcript.length > 0) {
    const recent = mode === "catch_up" ? transcript.slice(-25) : transcript;
    const formatted = recent
      .map((s) => `[${formatTimestamp(s.start_ms)}] ${s.speaker}: ${s.text}`)
      .join("\n");
    sections.push(`=== CURRENT MEETING TRANSCRIPT ===\n${formatted}`);
  }

  if (historyIds.length > 0 && mode === "ask") {
    const { data: meetings } = await db
      .from("meetings")
      .select("id,title,started_at,notes")
      .in("id", historyIds);

    const { data: segs } = await db
      .from("segments")
      .select("meeting_id,speaker,start_ms,text")
      .in("meeting_id", historyIds)
      .order("start_ms");

    const segsByMeeting = new Map<string, TranscriptItem[]>();
    for (const s of segs ?? []) {
      const list = segsByMeeting.get(s.meeting_id) ?? [];
      list.push(s);
      segsByMeeting.set(s.meeting_id, list);
    }

    const historyBlocks = (meetings ?? []).map((m) => {
      const mSegs = segsByMeeting.get(m.id) ?? [];
      const lines = mSegs
        .slice(0, 120)
        .map((s) => `[${formatTimestamp(s.start_ms)}] ${s.speaker}: ${s.text}`)
        .join("\n");
      const summary = m.notes?.summary ? `Summary: ${m.notes.summary}\n` : "";
      const speakerSummaries = Array.isArray(m.notes?.speaker_summaries) && m.notes.speaker_summaries.length > 0
        ? `Speaker Breakdown:\n${m.notes.speaker_summaries
            .map(
              (sp: { speaker: string; role_or_focus?: string; summary: string }) =>
                `- ${sp.speaker}${sp.role_or_focus ? ` (${sp.role_or_focus})` : ""}: ${sp.summary}`
            )
            .join("\n")}\n`
        : "";
      const dateStr = new Date(m.started_at).toLocaleString();
      return `--- Meeting: "${m.title || "Untitled Meeting"}" (${dateStr}) ---\n${summary}${speakerSummaries}${lines ? `Transcript:\n${lines}` : "(No transcript segments)"}`;
    });

    if (historyBlocks.length > 0) {
      sections.push(
        `=== SELECTED HISTORY MEETINGS ===\n${historyBlocks.join("\n\n")}`
      );
    }
  }

  const contextText = sections.join("\n\n");

  const prompt =
    mode === "catch_up"
      ? `You are a live meeting co-pilot. Give a crisp 3-bullet "Catch me up" recap of what was just discussed in these recent transcript lines. Cite [mm:ss] timestamps and speaker names. Be concise.\n\n${contextText}`
      : `You are an AI meeting co-pilot. Answer the user's question using the meeting context below (current meeting and/or selected history meetings). Always identify and name the exact speaker(s) (e.g., "Speaker 3", "You", or their name) who discussed the topic, raised the point, or owns the task, along with the meeting title and [mm:ss] timestamp. If the answer isn't in any of the provided meetings, say so clearly.\n\nQuestion: ${question.trim()}\n\n${contextText}`;

  try {
    const answer = await generateWithFallback({
      prompt,
      models: GEMINI_FAST_MODELS,
      timeoutMs: 45_000,
    });
    return Response.json({ answer });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Co-pilot request failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
