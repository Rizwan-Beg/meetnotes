import { db } from "@/lib/supabase";

export async function GET() {
  const { data, error } = await db
    .from("meetings")
    .select("id,title,started_at,share_token,notes")
    .order("started_at", { ascending: false })
    .limit(25);

  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ meetings: data ?? [] });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const payload: Record<string, unknown> = {};
  if (typeof body?.title === "string" && body.title.trim()) {
    payload.title = body.title.trim();
  }

  const { data, error } = await db
    .from("meetings")
    .insert(payload)
    .select("id")
    .single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ id: data.id });
}
