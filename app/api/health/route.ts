import { NextResponse } from "next/server";
import { modes } from "@/lib/config";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({ ok: true, ...modes() });
}
