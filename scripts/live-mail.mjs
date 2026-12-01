// Real email round trip via AgentMail: inbox acts as creator + manager. node --env-file=.env.local scripts/live-mail.mjs [base]
import * as XLSX from "xlsx";
const BASE = process.argv[2] || "http://localhost:3500";
const IN = process.env.AGENTMAIL_INBOX, K = process.env.AGENTMAIL_API_KEY;
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id","name","email","niche","standard_fee","max_fee"],["C001","Live Tester",IN,"Skincare",10000,14000]]), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"],["INV-001","C001","Glow Serum Launch","1 Reel and 2 Stories","2026-12-15",IN]]), "Invitations");
const fd = new FormData();
fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "live_mail_test.xlsx");
const up = await (await fetch(BASE + "/api/campaigns", { method: "POST", body: fd })).json();
console.log("upload:", up.message);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(4000);
// creator replies by real email
const am = (p, b) => fetch(`https://api.agentmail.to/v0/inboxes/${IN}${p}`, { method: b ? "POST" : "GET", headers: { authorization: `Bearer ${K}`, "content-type": "application/json" }, body: b && JSON.stringify(b) }).then((r) => r.json());
const r = await am("/messages/send", { to: IN, subject: "Re: [INV-001] Glowleaf collaboration invite: Glow Serum Launch", text: "Hi! I'd love to, but my rate is 12,500 for a reel plus stories.\n\nOn Mon, Glowleaf wrote:\n> Fee: 10000" });
console.log("creator reply sent:", !!r.message_id);
for (let i = 0; i < 6; i++) {
  await sleep(5000);
  const t = await (await fetch(BASE + "/api/tick", { method: "POST" })).json();
  console.log("tick:", JSON.stringify({ replies: t.replies, summaries: t.summaries, errors: t.errors }));
  if (t.summaries) break;
}
const c = await (await fetch(`${BASE}/api/campaigns/${up.campaign_id}`)).json();
for (const e of c.emails) console.log(`${e.direction.toUpperCase().padEnd(3)} ${e.delivery.padEnd(8)} ${e.subject}`);
console.log("\nsummary:\n" + c.summary);
