import { NextResponse } from "next/server";
import { tick } from "@/lib/runner";
import { BusyError } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Check the inbox for creator replies, run reminder / no-response timers, send summaries. */
async function run() {
  try {
    return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(await tick()) });
  } catch (e) {
    if (e instanceof BusyError)
      return NextResponse.json({ ok: true, busy: true, replies: 0, reminders: 0, closed: 0, summaries: 0, errors: [], note: "A check is already running." });
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 503 });
  }
}
export const GET = run;
export const POST = run;
