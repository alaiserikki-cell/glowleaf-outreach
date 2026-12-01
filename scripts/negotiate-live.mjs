// Live negotiation by real email: ask above max -> best offer -> accept -> confirmed.
import * as XLSX from "xlsx";
const BASE = process.argv[2] || "https://glowleaf-outreach-rk3854.vercel.app";
const IN = process.env.AGENTMAIL_INBOX, K = process.env.AGENTMAIL_API_KEY;
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id","name","email","niche","standard_fee","max_fee"],["C001","Negotiation Test",IN,"Skincare",10000,14000]]), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"],["INV-001","C001","Glow Serum Launch","1 Reel and 2 Stories","2026-12-15",IN]]), "Invitations");
const fd = new FormData();
fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "negotiation_test.xlsx");
const up = await (await fetch(BASE + "/api/campaigns", { method: "POST", body: fd })).json();
console.log(up.message);
const send = (text) => fetch(`https://api.agentmail.to/v0/inboxes/${IN}/messages/send`, { method: "POST", headers: { authorization: `Bearer ${K}`, "content-type": "application/json" }, body: JSON.stringify({ to: IN, subject: "Re: [INV-001] Glowleaf collaboration invite: Glow Serum Launch", text }) });
const state = async () => (await (await fetch(`${BASE}/api/campaigns/${up.campaign_id}`)).json()).invitations[0];
async function waitFor(pred, label) {
  const t = Date.now();
  for (let i = 0; i < 12; i++) {
    const r = await (await fetch(BASE + "/api/tick", { method: "POST" })).json();
    const s = await state();
    if (pred(s)) return console.log(`${label}: ${s.status ?? s.stage} offer=${s.current_offer} fee=${s.fee} after ${Math.round((Date.now() - t) / 1000)}s`), s;
    if (!r.ok) console.log("tick error", r.error);
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`${label}: NOT REACHED`, JSON.stringify(await state()).slice(0, 200));
}
await send("I want 18000 for this.");
await waitFor((s) => s.stage === "COUNTERED", "after asking 18000");
await send("Okay, 14000 works. I'm in.");
await waitFor((s) => s.status === "CONFIRMED", "after accepting");
console.log("campaign", up.campaign_id);
