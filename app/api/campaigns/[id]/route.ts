import { NextRequest, NextResponse } from "next/server";
import { summaryLines } from "@/lib/engine";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const c = await store.get(id);
    if (!c) return NextResponse.json({ ok: false, error: `Campaign ${id} not found.` }, { status: 404 });
    return NextResponse.json({
      ok: true,
      ...c,
      complete: c.invitations.every((i) => i.stage === "DONE"),
      summary: summaryLines(c.invitations),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
