import { NextRequest, NextResponse } from "next/server";
import { tick } from "@/lib/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Demo/testing helper: treat every waiting timer in this campaign as expired (reminder, then NO_RESPONSE). */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    return NextResponse.json({ ok: true, ...(await tick({ force: true, campaignId: id })) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
