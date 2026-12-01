// Generates sample rosters (valid + broken) into ./samples for testing and the demo.
import * as XLSX from "xlsx";
import fs from "fs";
XLSX.set_fs(fs);
fs.mkdirSync("samples", { recursive: true });
const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const M = process.env.MANAGER || "manager@example.com";
const creators = [
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Aarav Mehta", "aarav.mehta@example.com", "Grooming", 8000, 11000],
  ["C003", "Sana Sheikh", "sana.sheikh@example.com", "Beauty", 12000, 15000],
  ["C004", "Kabir Rao", "kabir.rao@example.com", "Lifestyle", 9000, 12000],
  ["C005", "Meera Iyer", "meera.iyer@example.com", "Skincare", 15000, 15000],
  ["C006", "Dev Nair", "dev.nair@example.com", "Wellness", 7000, 9500],
  ["C007", "Ishita Bose", "ishita.bose@example.com", "Beauty", 11000, 13000],
  ["C008", "Tara Singh", "tara.singh@example.com", "Skincare", 6000, 8000],
];
const inv = creators.map((c, i) => [`INV-00${i + 1}`, c[0], "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", M]);
function book(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return wb;
}
const save = (f, wb) => XLSX.writeFile(wb, `samples/${f}`);
save("01_valid_8_creators.xlsx", book([["Creators", [CH, ...creators]], ["Invitations", [IH, ...inv]]]));
save("02_missing_invitations_sheet.xlsx", book([["Creators", [CH, ...creators]]]));
save("03_unknown_creator.xlsx", book([["Creators", [CH, ...creators]], ["Invitations", [IH, ...inv, ["INV-009", "C099", "Glow Serum Launch", "1 Reel", "2026-12-15", M]]]]));
save("04_creator_no_email.xlsx", book([["Creators", [CH, ...creators.map((c) => (c[0] === "C002" ? [...c.slice(0, 2), "", ...c.slice(3)] : c))]], ["Invitations", [IH, ...inv]]]));
save("05_no_manager_email.xlsx", book([["Creators", [CH, ...creators]], ["Invitations", [IH, ...inv.map((r) => (r[0] === "INV-003" ? [...r.slice(0, 5), ""] : r))]]]));
save("06_empty_invitations.xlsx", book([["Creators", [CH, ...creators]], ["Invitations", [IH]]]));
save("07_bad_fees.xlsx", book([["Creators", [CH, ["C001", "Riya Kapoor", "riya@example.com", "Skincare", "abc", 9000], ["C002", "Aarav", "aarav@example.com", "x", 12000, 10000]]], ["Invitations", [IH, ["INV-001", "C001", "X", "1 Reel", "2026-12-15", M], ["INV-002", "C002", "X", "1 Reel", "2026-12-15", M]]]]));
fs.writeFileSync("samples/08_not_excel.xlsx", "this is not a spreadsheet");
console.log("samples written");
