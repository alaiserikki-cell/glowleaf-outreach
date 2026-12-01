import { NextRequest, NextResponse } from "next/server";
import { createCampaign } from "@/lib/runner";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload a roster. Accepts multipart/form-data (any file field, e.g. "file"), a raw .xlsx body, or JSON { file_base64, file_name }. */
export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get("content-type") || "";
    let buf: Buffer | null = null;
    let name = "roster.xlsx";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = (form.get("file") as File | null) || ([...form.values()].find((v) => typeof v === "object") as File | undefined) || null;
      if (file && typeof file === "object") {
        buf = Buffer.from(await file.arrayBuffer());
        name = file.name || name;
      }
    } else if (ct.includes("application/json")) {
      const j = await req.json().catch(() => ({}));
      const b64 = j.file_base64 || j.file || j.data;
      if (typeof b64 === "string" && b64) buf = Buffer.from(b64.replace(/^data:.*?;base64,/, ""), "base64");
      if (typeof j.file_name === "string") name = j.file_name;
    } else {
      const ab = await req.arrayBuffer();
      if (ab.byteLength) buf = Buffer.from(ab);
      name = req.headers.get("x-file-name") || name;
    }

    if (!buf || !buf.length)
      return NextResponse.json({ ok: false, errors: ["No file received. Upload the roster .xlsx as form field \"file\"."], warnings: [], message: "No file uploaded. Nothing was sent to creators." }, { status: 400 });
    if (buf.length > MAX_BYTES)
      return NextResponse.json({ ok: false, errors: ["File is larger than 5 MB."], warnings: [], message: "File too large. Nothing was sent to creators." }, { status: 400 });

    const result = await createCampaign(buf, name);
    return NextResponse.json(
      { ...result, status_url: result.campaign_id ? `/api/campaigns/${result.campaign_id}` : undefined },
      { status: result.ok ? 200 : 400 },
    );
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false, errors: [`Server error: ${(e as Error).message}`], warnings: [], message: "Something went wrong. Nothing was sent to creators." }, { status: 500 });
  }
}

export async function GET() {
  try {
    const list = await store.list();
    return NextResponse.json({
      campaigns: list.map((c) => ({
        id: c.id,
        created_at: c.created_at,
        file_name: c.file_name,
        invitations: c.invitations.length,
        done: c.invitations.filter((i) => i.stage === "DONE").length,
        counts: Object.fromEntries(["CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE"].map((s) => [s, c.invitations.filter((i) => i.status === s).length])),
        summary_sent_at: c.summary_sent_at,
      })),
    });
  } catch (e) {
    return NextResponse.json({ campaigns: [], error: (e as Error).message }, { status: 500 });
  }
}
