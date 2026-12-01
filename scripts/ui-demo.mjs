// Small real-email campaign (all creators = the AgentMail inbox) to exercise the UI.
import * as XLSX from "xlsx";
const BASE = process.argv[2] || "http://localhost:3500";
const IN = process.env.AGENTMAIL_INBOX, K = process.env.AGENTMAIL_API_KEY;
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id","name","email","niche","standard_fee","max_fee"],["C001","Riya Kapoor",IN,"Skincare",10000,14000],["C002","Aarav Mehta",IN,"Grooming",8000,11000],["C003","Sana Sheikh",IN,"Beauty",12000,15000]]), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"],["INV-001","C001","Glow Serum Launch","1 Reel and 2 Stories","2026-12-15",IN],["INV-002","C002","Glow Serum Launch","1 Reel and 2 Stories","2026-12-15",IN],["INV-003","C003","Glow Serum Launch","1 Reel and 2 Stories","2026-12-15",IN]]), "Invitations");
const fd = new FormData();
fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "Glow_Serum_Launch_roster.xlsx");
const up = await (await fetch(BASE + "/api/campaigns", { method: "POST", body: fd })).json();
console.log(up.message);
const send = (subject, text) => fetch(`https://api.agentmail.to/v0/inboxes/${IN}/messages/send`, { method: "POST", headers: { authorization: `Bearer ${K}`, "content-type": "application/json" }, body: JSON.stringify({ to: IN, subject, text }) });
await send("Re: [INV-001] Glowleaf collaboration invite: Glow Serum Launch", "Yes, happy to do it! Count me in.");
await send("Re: [INV-002] Glowleaf collaboration invite: Glow Serum Launch", "Love it. I'd need category exclusivity for 2 months though.");
await new Promise((r) => setTimeout(r, 8000));
console.log(JSON.stringify(await (await fetch(BASE + "/api/tick", { method: "POST" })).json()));
