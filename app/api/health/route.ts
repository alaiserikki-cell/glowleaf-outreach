import { NextResponse } from "next/server";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({ ok: true, reminder_minutes: config.reminderMinutes, final_minutes: config.finalMinutes });
}
