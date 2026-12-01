// End-to-end check against a running app: node scripts/e2e.mjs [baseUrl]
import fs from "fs";
const BASE = process.argv[2] || "http://localhost:3500";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
async function upload(file, path = "/api/campaigns") {
  const fd = new FormData();
  fd.append("file", new Blob([fs.readFileSync(`samples/${file}`)]), file);
  const r = await fetch(BASE + path, { method: "POST", body: fd });
  return { status: r.status, j: await r.json() };
}
const reply = async (id, inv, message) =>
  (await fetch(`${BASE}/api/campaigns/${id}/reply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invite_id: inv, message }) })).json();
const get = async (id) => (await fetch(`${BASE}/api/campaigns/${id}`)).json();
const advance = async (id) => (await fetch(`${BASE}/api/campaigns/${id}/advance`, { method: "POST" })).json();

// ---- invalid files
for (const [f, needle] of [
  ["02_missing_invitations_sheet.xlsx", "Missing sheet \"Invitations\""],
  ["03_unknown_creator.xlsx", "C099 is not on the Creators sheet"],
  ["04_creator_no_email.xlsx", "no email"],
  ["05_no_manager_email.xlsx", "no manager email"],
  ["06_empty_invitations.xlsx", "no invitations"],
  ["07_bad_fees.xlsx", "not a positive number"],
  ["08_not_excel.xlsx", ""],
]) {
  const { status, j } = await upload(f);
  ok(status === 400 && !j.ok && !j.campaign_id && j.errors.some((e) => e.includes(needle)), `${f} rejected -> ${j.errors?.[0]}`);
}
const empty = await fetch(BASE + "/api/campaigns", { method: "POST" });
ok(empty.status === 400, "empty POST rejected");

// ---- valid file, posted to site root
const { status, j } = await upload("01_valid_8_creators.xlsx", "/");
ok(status === 200 && j.ok && j.invites_sent + (j.invites_failed || 0) === 8, `valid upload via POST / -> ${j.message}`);
const id = j.campaign_id;
let c = await get(id);
ok(c.emails.filter((e) => e.kind === "invite").every((e) => /^\[INV-\d+\]/.test(e.subject)), "invite subjects start with [INV-xxx]");

const s = async (inv, msg) => (await reply(id, inv, msg)).invitation;
let r;
r = await s("INV-001", "Yes, happy to do it!"); ok(r.status === "CONFIRMED" && r.fee === 10000, `INV-001 yes -> ${r.status} ${r.fee}`);
r = await s("INV-002", "I'd do it for 10,000."); ok(r.status === "CONFIRMED" && r.fee === 10000, `INV-002 ask within max -> ${r.status} ${r.fee}`);
r = await s("INV-003", "My rate is 25k for this, I have 200k followers."); ok(r.stage === "COUNTERED" && r.current_offer === 15000, `INV-003 above max -> countered at ${r.current_offer}`);
r = await s("INV-003", "Another brand offered me 30k, I need at least 20k."); ok(r.status === "DECLINED", `INV-003 still above max -> ${r.status}`);
r = await s("INV-004", "Sounds fun! But I'd want brand exclusivity for 3 months."); ok(r.status === "ESCALATED", `INV-004 exclusivity -> ${r.status}`);
r = await s("INV-005", "I need 18000 for this."); ok(r.status === "DECLINED", `INV-005 std==max, asks more -> ${r.status}`);
r = await s("INV-006", "Hmm, maybe. What's the vibe?"); ok(r.stage === "CLARIFYING", `INV-006 unclear -> ${r.stage}`);
r = await s("INV-006", "Let me think about it, not sure."); ok(r.status === "DECLINED", `INV-006 still unclear -> ${r.status}`);
r = await s("INV-007", "Please stop emailing me."); ok(r.status === "DECLINED" && r.opted_out, `INV-007 opt-out -> ${r.status}`);
const bad = await reply(id, "INV-999", "yes"); ok(bad.ok === false, "unknown invite id rejected");
const late = await s("INV-001", "Actually I want 50000"); ok(late.status === "CONFIRMED" && late.fee === 10000, "reply after close is ignored");

await advance(id); c = await get(id);
ok(c.emails.some((e) => e.kind === "reminder" && e.invite_id === "INV-008"), "INV-008 silent -> one reminder");
ok(!c.emails.some((e) => e.invite_id === "INV-007" && e.direction === "out" && e.at > c.emails.find((x) => x.invite_id === "INV-007" && x.direction === "in").at), "opted-out INV-007 never emailed again");
await advance(id); c = await get(id);
const i8 = c.invitations.find((i) => i.invite_id === "INV-008");
ok(i8.status === "NO_RESPONSE", `INV-008 -> ${i8.status}`);
ok(c.emails.filter((e) => e.kind === "reminder").length === 1, "exactly one reminder sent");
const esc = c.emails.find((e) => e.kind === "escalation_manager");
ok(esc && esc.subject.startsWith("ESCALATION [INV-004]"), `escalation subject: ${esc?.subject}`);
const sum = c.emails.filter((e) => e.kind === "summary");
ok(sum.length === 1 && sum[0].subject === "Creator outreach summary", "one summary email");
console.log("\n" + sum[0]?.body + "\n");
ok(sum[0]?.body === ["INV-001 | CONFIRMED | 10000","INV-002 | CONFIRMED | 10000","INV-003 | DECLINED | -","INV-004 | ESCALATED | -","INV-005 | DECLINED | -","INV-006 | DECLINED | -","INV-007 | DECLINED | -","INV-008 | NO_RESPONSE | -"].join("\n"), "summary lines exact");
ok(c.emails.filter((e) => e.direction === "out" && e.kind !== "summary").every((e) => /^(ESCALATION )?\[INV-/.test(e.subject)), "every per-invite email subject carries [INV-xxx]");
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
