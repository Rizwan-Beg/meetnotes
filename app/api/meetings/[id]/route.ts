import { db } from "@/lib/supabase";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { data: meeting, error } = await db
    .from("meetings")
    .select("id,title,started_at,share_token,notes")
    .eq("id", id)
    .single();

  if (error || !meeting) {
    return Response.json(
      { error: error?.message ?? "Meeting not found" },
      { status: 404 }
    );
  }

  const { data: segments, error: segErr } = await db
    .from("segments")
    .select("speaker,start_ms,text")
    .eq("meeting_id", id)
    .order("start_ms");

  if (segErr) {
    return Response.json({ error: segErr.message }, { status: 500 });
  }

  return Response.json({ meeting, segments: segments ?? [] });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  if (!body) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (typeof body.title === "string" && body.title.trim()) {
    const { error } = await db
      .from("meetings")
      .update({ title: body.title.trim() })
      .eq("id", id);
    if (error) return Response.json({ error: error.message }, { status: 500 });
  }

  if (
    body.rename_speaker &&
    typeof body.rename_speaker.from === "string" &&
    typeof body.rename_speaker.to === "string" &&
    body.rename_speaker.to.trim()
  ) {
    const { error } = await db
      .from("segments")
      .update({ speaker: body.rename_speaker.to.trim() })
      .eq("meeting_id", id)
      .eq("speaker", body.rename_speaker.from);
    if (error) return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  // Delete segments first in case foreign key does not cascade
  const { error: segErr } = await db
    .from("segments")
    .delete()
    .eq("meeting_id", id);
  if (segErr) return Response.json({ error: segErr.message }, { status: 500 });

  const { error } = await db.from("meetings").delete().eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({ ok: true });
}
