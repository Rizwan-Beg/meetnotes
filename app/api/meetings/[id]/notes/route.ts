import { db } from "@/lib/supabase";
import {
  LENS_CONFIG,
  Type,
  formatTimestamp,
  generateWithFallback,
  type MeetingLens,
} from "@/lib/gemini";

export const maxDuration = 60;

type PinInput = { start_ms: number; note?: string };

const schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
    speaker_summaries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: { type: Type.STRING },
          role_or_focus: { type: Type.STRING },
          summary: { type: Type.STRING },
          key_points: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
      },
    },
    decisions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { text: { type: Type.STRING }, at: { type: Type.STRING } },
      },
    },
    action_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          task: { type: Type.STRING },
          owner: { type: Type.STRING },
          due: { type: Type.STRING },
          at: { type: Type.STRING },
        },
      },
    },
    follow_ups: {
      type: Type.OBJECT,
      properties: {
        email_subject: { type: Type.STRING },
        email_body: { type: Type.STRING },
        slack_recap: { type: Type.STRING },
      },
    },
  },
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const lens: MeetingLens =
    body?.lens && body.lens in LENS_CONFIG ? body.lens : "general";
  const pins: PinInput[] = Array.isArray(body?.pins) ? body.pins : [];

  const { data: segs } = await db
    .from("segments")
    .select("speaker,start_ms,text")
    .eq("meeting_id", id)
    .order("start_ms");

  if (!segs || segs.length === 0) {
    return Response.json(
      { error: "No transcript segments for this meeting" },
      { status: 400 }
    );
  }

  const pinSet = pins.map((p) => ({
    ms: p.start_ms,
    at: formatTimestamp(p.start_ms),
    note: p.note,
  }));

  const transcript = segs
    .map((s) => {
      const nearPin = pinSet.some((p) => Math.abs(p.ms - s.start_ms) <= 8000);
      const tag = nearPin ? " [PINNED MOMENT]" : "";
      return `[${formatTimestamp(s.start_ms)}]${tag} ${s.speaker}: ${s.text}`;
    })
    .join("\n");

  const lensInfo = LENS_CONFIG[lens];
  const pinContext =
    pinSet.length > 0
      ? `\nThe user manually pinned moments at: ${pinSet
          .map((p) => (p.note ? `${p.at} (${p.note})` : p.at))
          .join(", ")}. Prioritize these moments in highlights, decisions, and action items.`
      : "";

  const prompt = `You are an expert AI meeting analyst.
Meeting Lens: ${lensInfo.label} — ${lensInfo.instruction}${pinContext}

Meeting transcript:
${transcript}

Write thorough, speaker-attributed notes:
1. In "summary", explicitly attribute key points, proposals, and concerns to the specific speakers (e.g., "You", "Speaker 1", "Speaker 3", etc.).
2. In "speaker_summaries", include an entry for EVERY distinct speaker in the transcript, explaining what topics they talked about, their perspective/role in the discussion, and their specific key_points.
3. Only include decisions and action items that are explicit in the transcript.
4. Also generate a short 4-7 word title, 3-5 crisp highlights, and ready-to-send follow-up drafts (email_subject, email_body, slack_recap).`;

  try {
    const raw = await generateWithFallback({ prompt, responseSchema: schema });
    const parsed = JSON.parse(raw);

    const { data: existing } = await db
      .from("meetings")
      .select("title")
      .eq("id", id)
      .single();

    const customTitle =
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim()
        : null;
    const finalTitle =
      customTitle ||
      (existing?.title && existing.title.toLowerCase() !== "untitled meeting"
        ? existing.title
        : null) ||
      parsed.title ||
      "Untitled Meeting";

    const notes = {
      summary: parsed.summary ?? "",
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
      speaker_summaries: Array.isArray(parsed.speaker_summaries)
        ? parsed.speaker_summaries
        : [],
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
      action_items: Array.isArray(parsed.action_items)
        ? parsed.action_items
        : [],
      follow_ups: parsed.follow_ups ?? {
        email_subject: `Follow-up: ${finalTitle}`,
        email_body: parsed.summary ?? "",
        slack_recap: parsed.summary ?? "",
      },
      lens,
      pins,
    };

    const { data: m, error: uErr } = await db
      .from("meetings")
      .update({
        title: finalTitle,
        notes,
        status: "done",
        ended_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("share_token,title")
      .single();

    if (uErr) {
      return Response.json({ error: uErr.message }, { status: 500 });
    }

    return Response.json({
      ...notes,
      title: m?.title ?? finalTitle,
      share_token: m?.share_token,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Notes generation failed";
    return Response.json({ error: msg }, { status: 500 });
  }
}
