// Does a reply get handled with NO polling (webhook only)?
import * as XLSX from "xlsx";
const BASE = "https://glowleaf-outreach-rk3854.vercel.app";
const IN = process.env.AGENTMAIL_INBOX, K = process.env.AGENTMAIL_API_KEY;
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id","name","email","niche","standard_fee","max_fee"],["C001","Webhook Test",IN,"Skincare",10000,14000]]), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"],["INV-001","C001","Glow Serum Launch","1 Reel","2026-12-15",IN]]), "Invitations");
const fd = new FormData();
fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "webhook_test.xlsx");
const up = await (await fetch(BASE + "/api/campaigns", { method: "POST", body: fd })).json();
const t = Date.now();
await fetch(`https://api.agentmail.to/v0/inboxes/${IN}/messages/send`, { method: "POST", headers: { authorization: `Bearer ${K}`, "content-type": "application/json" }, body: JSON.stringify({ to: IN, subject: "Re: [INV-001] Glowleaf collaboration: Glow Serum Launch", text: "Yes, I'm in!" }) });
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const s = (await (await fetch(`${BASE}/api/campaigns/${up.campaign_id}`)).json()).invitations[0];
  if (s.status) { console.log(`handled by webhook: ${s.status} after ${Math.round((Date.now() - t) / 1000)}s`); break; }
  if (i === 59) console.log("NOT handled within 2 min (webhook not firing)");
}
console.log(up.campaign_id);
