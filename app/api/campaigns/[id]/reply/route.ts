import { NextRequest, NextResponse } from "next/server";
import { submitReply } from "@/lib/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Feed a creator reply in through the app/API: { invite_id, message }. Same path as a real email reply. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const ct = req.headers.get("content-type") || "";
    let body: Record<string, unknown> = {};
    if (ct.includes("application/json")) body = await req.json().catch(() => ({}));
    else if (ct.includes("form")) body = Object.fromEntries((await req.formData()).entries());
    const invite = String(body.invite_id ?? body.inviteId ?? "").trim();
    const message = String(body.message ?? body.reply ?? body.text ?? "");
    if (!invite) return NextResponse.json({ ok: false, error: "invite_id is required." }, { status: 400 });
    const r = await submitReply(id, invite, message);
    if (!r.ok) return NextResponse.json(r, { status: r.status });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
