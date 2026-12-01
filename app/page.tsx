"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Campaign, Invitation } from "@/lib/types";

type Modes = { ai: string; mail: string; store: string; reminder_minutes: number; final_minutes: number };
type ListItem = { id: string; created_at: string; file_name: string; invitations: number; done: number; summary_sent_at: string | null };
type UploadRes = {
  ok: boolean;
  campaign_id?: string;
  errors: string[];
  warnings: string[];
  message: string;
  manager_notified?: string[];
  invites_sent?: number;
};
type Detail = Campaign & { complete: boolean; summary: string };

const inr = (n: number | null | undefined) => (n == null ? "-" : `₹${Math.round(n).toLocaleString("en-IN")}`);
const time = (s: string) => new Date(s).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const QUICK = [
  "Yes, happy to do it!",
  "I'd do it for 13,000.",
  "My rate is 25k for this.",
  "Ok, the best offer works. I'm in.",
  "I'd want brand exclusivity for 3 months.",
  "Can you also use my reel in paid ads? Then 20000.",
  "Not interested, thanks.",
  "Please stop emailing me.",
  "Hmm, maybe. What's the vibe?",
];

const stageLabel: Record<string, string> = { INVITED: "Invited", COUNTERED: "Max offered", CLARIFYING: "Clarifying", DONE: "Done" };

export default function Home() {
  const [modes, setModes] = useState<Modes | null>(null);
  const [list, setList] = useState<ListItem[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadRes | null>(null);
  const [replyInv, setReplyInv] = useState("");
  const [replyText, setReplyText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async () => {
    try {
      const r = await fetch("/api/campaigns", { cache: "no-store" });
      const j = await r.json();
      setList(j.campaigns || []);
    } catch {}
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const r = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
      if (r.ok) setDetail(await r.json());
    } catch {}
  }, []);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then(setModes).catch(() => {});
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!sel) return;
    loadDetail(sel);
    const t = setInterval(() => loadDetail(sel), 10000);
    return () => clearInterval(t);
  }, [sel, loadDetail]);

  // While the page is open, check the inbox and timers every minute.
  useEffect(() => {
    const t = setInterval(async () => {
      if (!list.some((c) => !c.summary_sent_at)) return;
      await fetch("/api/tick", { method: "POST" }).catch(() => {});
      loadList();
      if (sel) loadDetail(sel);
    }, 60000);
    return () => clearInterval(t);
  }, [list, sel, loadList, loadDetail]);

  async function doUpload() {
    if (!file) return;
    setBusy("upload");
    setUpload(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/campaigns", { method: "POST", body: fd });
      const j: UploadRes = await r.json().catch(() => ({ ok: false, errors: [`Unexpected response (HTTP ${r.status})`], warnings: [], message: "Upload failed." }));
      setUpload(j);
      if (j.ok && j.campaign_id) {
        setSel(j.campaign_id);
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
      }
      loadList();
    } catch (e) {
      setUpload({ ok: false, errors: [(e as Error).message], warnings: [], message: "Upload failed." });
    } finally {
      setBusy(null);
    }
  }

  async function action(kind: "tick" | "advance") {
    if (!sel) return;
    setBusy(kind);
    setNote(null);
    try {
      const r = await fetch(kind === "tick" ? "/api/tick" : `/api/campaigns/${sel}/advance`, { method: "POST" });
      const j = await r.json();
      if (!j.ok) setNote(j.error || "Something went wrong.");
      else
        setNote(
          `${kind === "tick" ? "Checked inbox & timers" : "Timers fast-forwarded"}: ${j.replies ?? 0} repl${j.replies === 1 ? "y" : "ies"}, ${j.reminders} reminder(s), ${j.closed} closed as no response${j.summaries ? ", summary sent" : ""}.${j.errors?.length ? " " + j.errors.join(" ") : ""}`,
        );
      await loadDetail(sel);
      loadList();
    } finally {
      setBusy(null);
    }
  }

  async function sendReply() {
    if (!sel || !replyInv || !replyText.trim()) return;
    setBusy("reply");
    setNote(null);
    try {
      const r = await fetch(`/api/campaigns/${sel}/reply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invite_id: replyInv, message: replyText }),
      });
      const j = await r.json();
      if (!j.ok) setNote(j.error || "Reply failed.");
      else {
        const inv: Invitation = j.invitation;
        setNote(`${inv.invite_id} is now ${inv.status ?? stageLabel[inv.stage]}${inv.status === "CONFIRMED" ? ` at ${inr(inv.fee)}` : ""}.`);
        setReplyText("");
      }
      await loadDetail(sel);
      loadList();
    } finally {
      setBusy(null);
    }
  }

  const open = detail?.invitations.filter((i) => i.stage !== "DONE") ?? [];
  const doneCount = detail ? detail.invitations.length - open.length : 0;

  return (
    <div className="wrap">
      <header className="top">
        <div>
          <h1>🌿 Glowleaf · Creator Outreach</h1>
          <p>
            Upload a campaign roster. Every creator is invited at their standard fee, negotiated within the approved maximum,
            escalated to you when they ask for something outside the brief, and you get one summary when all are dealt with.
          </p>
        </div>
        {modes && (
          <div className="modes">
            <span className="mode">AI: <b>{modes.ai}</b></span>
            <span className="mode">Email: <b>{modes.mail}</b></span>
            <span className="mode">Store: <b>{modes.store}</b></span>
            <span className="mode">Reminder <b>{modes.reminder_minutes}m</b> · No-response <b>+{modes.final_minutes}m</b></span>
          </div>
        )}
      </header>

      <div className="grid">
        <aside>
          <div className="card">
            <h2>1 · Upload roster</h2>
            <div
              className={`drop ${over ? "over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
              }}
            >
              {file ? <b style={{ color: "var(--ink)" }}>{file.name}</b> : "Drop the .xlsx here or choose a file"}
              <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="primary" disabled={!file || busy === "upload"} onClick={doUpload}>
                {busy === "upload" ? "Validating & sending…" : "Upload & start outreach"}
              </button>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              Needs sheets <b>Creators</b> and <b>Invitations</b>. <a href="/api/template">Download template</a>
            </p>
            {upload && !upload.ok && (
              <div className="err">
                <b>{upload.message}</b>
                <ul>{upload.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                {upload.manager_notified && (
                  <div style={{ marginTop: 6, fontSize: 13 }}>
                    {upload.manager_notified.length
                      ? `Manager notified by email: ${upload.manager_notified.join(", ")}`
                      : "No valid manager email in the file, so the problems are shown here only."}
                  </div>
                )}
              </div>
            )}
            {upload && upload.ok && <div className="ok"><b>{upload.message}</b></div>}
            {upload && upload.warnings?.length > 0 && (
              <div className="warn">
                Warnings:<ul>{upload.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Campaigns</h2>
            {!list.length && <div className="muted">No campaigns yet.</div>}
            {list.map((c) => (
              <button key={c.id} className={`camp ${sel === c.id ? "sel" : ""}`} onClick={() => setSel(c.id)}>
                <b>{c.file_name}</b>
                <small>
                  {new Date(c.created_at).toLocaleString()} · {c.done}/{c.invitations} done{c.summary_sent_at ? " · summary sent" : ""}
                </small>
              </button>
            ))}
          </div>
        </aside>

        <main>
          {!detail && (
            <div className="card empty">
              Upload a roster to start a campaign, or pick one from the list.
            </div>
          )}
          {detail && (
            <>
              <div className="card">
                <div className="row spread">
                  <h2 style={{ margin: 0 }}>{detail.file_name} <span className="muted">({detail.id})</span></h2>
                  <div className="row">
                    <button disabled={!!busy || detail.complete} onClick={() => action("tick")}>
                      {busy === "tick" ? "Checking…" : "Check inbox & timers"}
                    </button>
                    <button disabled={!!busy || detail.complete} onClick={() => action("advance")} title="Treat waiting time as elapsed: sends the one reminder, then marks NO_RESPONSE">
                      {busy === "advance" ? "…" : "Fast-forward timers ⏩"}
                    </button>
                  </div>
                </div>
                <div className="row" style={{ marginTop: 12 }}>
                  <div className="progress"><div style={{ width: `${(doneCount / Math.max(1, detail.invitations.length)) * 100}%` }} /></div>
                  <span className="muted">{doneCount} of {detail.invitations.length} accounted for</span>
                </div>
                {note && <div className="warn" style={{ background: "var(--blue-soft)", borderColor: "#c9d9f2", color: "#173e72" }}>{note}</div>}

                <h3>Creator outreach summary {detail.summary_sent_at ? `· emailed ${time(detail.summary_sent_at)}` : "· sent when every invite is resolved"}</h3>
                <div className="summary">{detail.summary}</div>

                <h3>Invitations</h3>
                <div style={{ overflowX: "auto" }}>
                  <table>
                    <thead>
                      <tr><th>Invite</th><th>Creator</th><th>Std / Max</th><th>On table</th><th>Status</th><th>Why</th></tr>
                    </thead>
                    <tbody>
                      {detail.invitations.map((i) => (
                        <tr key={i.invite_id}>
                          <td><b>{i.invite_id}</b><div className="muted">{i.campaign}</div></td>
                          <td>{i.creator.name}<div className="muted">{i.creator.email}</div></td>
                          <td className="num">{inr(i.creator.standard_fee)} / {inr(i.creator.max_fee)}</td>
                          <td className="num">{i.status === "CONFIRMED" ? <b>{inr(i.fee)}</b> : i.stage === "DONE" ? "-" : inr(i.current_offer)}</td>
                          <td>
                            {i.status ? <span className={`badge b-${i.status}`}>{i.status}</span> : <span className="badge b-open">{stageLabel[i.stage]}</span>}
                            {i.reminded && i.stage !== "DONE" && <div className="muted">reminded</div>}
                            {i.opted_out && <div className="muted">opted out</div>}
                          </td>
                          <td className="muted">{i.reason || (i.clarification_asked ? "Asked for clarification" : i.countered ? "Max offered once" : "Waiting for reply")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {!detail.complete && (
                <div className="card">
                  <h2>Creator reply (enter manually)</h2>
                  <p className="muted" style={{ marginTop: -6 }}>
                    Real email replies are picked up from the inbox automatically. Use this to paste a reply received elsewhere, or to test.
                  </p>
                  <div className="row" style={{ alignItems: "stretch" }}>
                    <select value={replyInv} onChange={(e) => setReplyInv(e.target.value)} style={{ maxWidth: 260 }}>
                      <option value="">Choose invitation…</option>
                      {open.map((i) => (
                        <option key={i.invite_id} value={i.invite_id}>{i.invite_id} · {i.creator.name}</option>
                      ))}
                    </select>
                  </div>
                  <textarea rows={3} style={{ marginTop: 8 }} placeholder="Creator's reply, in their words" value={replyText} onChange={(e) => setReplyText(e.target.value)} />
                  <div className="row" style={{ marginTop: 6 }}>
                    {QUICK.map((q) => <button key={q} className="chip" onClick={() => setReplyText(q)}>{q}</button>)}
                  </div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="primary" disabled={!replyInv || !replyText.trim() || !!busy} onClick={sendReply}>
                      {busy === "reply" ? "AI reading reply…" : "Process reply"}
                    </button>
                  </div>
                </div>
              )}

              <div className="card">
                <h2>Emails ({detail.emails.length})</h2>
                {[...detail.emails].reverse().map((m) => (
                  <details key={m.id} className="mail">
                    <summary>
                      <span className={`dir ${m.delivery === "failed" ? "fail" : m.direction === "in" ? "in" : m.kind === "escalation_manager" || m.kind === "summary" ? "esc" : "out"}`}>
                        {m.direction === "in" ? "IN" : m.delivery === "failed" ? "FAILED" : m.delivery === "simulated" ? "OUT (sim)" : "OUT"}
                      </span>
                      <b>{m.subject}</b>
                      <span className="muted">{m.direction === "in" ? `from ${m.from}` : `to ${m.to}`} · {time(m.at)}</span>
                    </summary>
                    <pre>{m.body}{m.error ? `\n\n[delivery error] ${m.error}` : ""}</pre>
                  </details>
                ))}
              </div>

              <div className="card">
                <h2>Activity log</h2>
                <div className="log">
                  {[...detail.log].reverse().map((l, i) => (
                    <div key={i}>
                      <span className="muted">{time(l.at)}</span> {l.invite_id ? <b>{l.invite_id}</b> : null} {l.event}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
