// Demo driver. node --env-file=.env.local scripts/demo-step.mjs <step>
import * as XLSX from "xlsx";
import fs from "fs";
XLSX.set_fs(fs);
const BASE = "https://glowleaf-outreach-rk3854.vercel.app";
const IN = process.env.AGENTMAIL_INBOX, K = process.env.AGENTMAIL_API_KEY;
const step = process.argv[2];
const reply = (inv, text) =>
  fetch(`https://api.agentmail.to/v0/inboxes/${IN}/messages/send`, {
    method: "POST",
    headers: { authorization: `Bearer ${K}`, "content-type": "application/json" },
    body: JSON.stringify({ to: IN, subject: `Re: [${inv}] Glowleaf collaboration: Glow Serum Launch`, text }),
  }).then((r) => r.json());
if (step === "roster") {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"],
    ["C001", "Riya Kapoor", IN, "Skincare", 10000, 14000],
    ["C002", "Aarav Mehta", IN, "Grooming", 8000, 11000],
    ["C003", "Sana Sheikh", IN, "Beauty", 12000, 15000],
    ["C004", "Kabir Rao", IN, "Lifestyle", 9000, 12000],
    ["C005", "Meera Iyer", IN, "Skincare", 15000, 15000],
  ]), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"],
    ...["C001", "C002", "C003", "C004", "C005"].map((c, i) => [`INV-00${i + 1}`, c, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", IN]),
  ]), "Invitations");
  XLSX.writeFile(wb, "samples/Glow_Serum_Launch_roster.xlsx");
  console.log("written");
}
if (step === "replies1") {
  await reply("INV-001", "Hi! Yes, happy to do it. Count me in.");
  await reply("INV-002", "Love Glowleaf. I'd do it for 10,500.");
  await reply("INV-003", "My rate is 25k for a reel plus stories. I have 200k followers and another brand offered more.");
  await reply("INV-004", "Sounds fun! But I'd need brand exclusivity in skincare for 3 months.");
  console.log("4 replies sent");
}
if (step === "replies2") {
  await reply("INV-003", "Okay, 15,000 works for me. I'm in!");
  console.log("sent");
}
if (step === "state") {
  const l = await (await fetch(BASE + "/api/campaigns")).json();
  const c = await (await fetch(`${BASE}/api/campaigns/${l.campaigns[0].id}`)).json();
  console.log(c.id); console.log(c.summary);
}
if (step === "advance") {
  const l = await (await fetch(BASE + "/api/campaigns")).json();
  console.log(JSON.stringify(await (await fetch(`${BASE}/api/campaigns/${l.campaigns[0].id}/advance`, { method: "POST" })).json()));
}
