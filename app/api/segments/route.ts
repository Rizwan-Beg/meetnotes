import { db } from "@/lib/supabase";

export async function POST(req: Request) {
  const { meeting_id, speaker, start_ms, text } = await req.json();
  const { error } = await db.from("segments").insert({ meeting_id, speaker, start_ms, text });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}