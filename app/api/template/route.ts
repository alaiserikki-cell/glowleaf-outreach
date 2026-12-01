import * as XLSX from "xlsx";

export const runtime = "nodejs";

/** Download the roster template (same columns as the brief's template). */
export function GET() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"],
    ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ]), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"],
    ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"],
  ]), "Invitations");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new Response(buf, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="Glowleaf_Input_Template.xlsx"',
    },
  });
}
