import { NextResponse } from "next/server";
import { tick } from "@/lib/runner";
import { BusyError } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Webhook: the mail inbox calls this the moment a creator's email arrives,
 * so the reply is read and answered within seconds instead of waiting for the next scheduled check.
 * It only triggers a normal inbox check (which reads mail from the inbox itself), so the payload is not trusted.
 */
export async function POST() {
  try {
    // If a scheduled check is mid-run, wait for it, then run again so this new email is read now.
    const r = await tick({ waitMs: 45000 });
    return NextResponse.json({ ok: true, replies: r.replies });
  } catch (e) {
    if (e instanceof BusyError) return NextResponse.json({ ok: true, busy: true });
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 200 });
  }
}
export const GET = () => NextResponse.json({ ok: true, note: "POST here when a new email arrives." });
