"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Campaign, FinalStatus } from "@/lib/types";

type ListItem = { id: string; created_at: string; file_name: string; invitations: number; done: number; summary_sent_at: string | null; counts?: Record<string, number> };
type UploadRes = {
  ok: boolean;
  campaign_id?: string;
  errors: string[];
  warnings: string[];
  message: string;
  manager_notified?: string[];
};
type Detail = Campaign & { complete: boolean; summary: string };

const inr = (n: number | null | undefined) => (n == null ? "-" : `₹${Math.round(n).toLocaleString("en-IN")}`);
const time = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const mins = (a: string, b: string) => {
  const m = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const stageLabel:Record<string, string> = { INVITED: "Awaiting reply", COUNTERED: "Best offer sent", CLARIFYING: "Asked to clarify", DONE: "Done" };
const KIND: Record<string, string> = {
  invite: "Invite", reminder: "Reminder", counter: "Best offer", clarify: "Clarification", confirm: "Confirmation",
  decline: "Polite no", close: "Closed", escalation_creator: "Passed to manager", escalation_manager: "Escalation",
  summary: "Summary", inbound: "Creator reply",
};
const STATUSES: FinalStatus[] = ["CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE"];
const statusLabel: Record<string, string> = { CONFIRMED: "Confirmed", ESCALATED: "Needs your call", DECLINED: "Declined", NO_RESPONSE: "No response" };

export default function Home() {
  const [list, setList] = useState<ListItem[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadRes | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [sender, setSender] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async () => {
    try {
      const j = await (await fetch("/api/campaigns", { cache: "no-store" })).json();
      setList(j.campaigns || []);
      setSel((s) => s ?? j.campaigns?.[0]?.id ?? null);
    } catch {}
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const r = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
      if (r.ok) setDetail(await r.json());
    } catch {}
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((j) => setSender(j.sender || null)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!sel) return;
    loadDetail(sel);
    const t = setInterval(() => {
      loadDetail(sel);
      loadList();
    }, 15000);
    return () => clearInterval(t);
  }, [sel, loadDetail]);

  // While the page is open, check for creator replies and due reminders every 20 s,
  // and straight away when the manager comes back to the tab.
  // Set up once; read the latest list/selection through refs so refreshing data never restarts the timer.
  const hasActive = list.some((c) => !c.summary_sent_at);
  const activeRef = useRef(hasActive);
  const selRef = useRef(sel);
  activeRef.current = hasActive;
  selRef.current = sel;
  useEffect(() => {
    let running = false;
    let last = 0;
    const check = async () => {
      if (running || document.hidden || !activeRef.current || Date.now() - last < 15000) return;
      running = true;
      last = Date.now();
      try {
        await fetch("/api/tick", { method: "POST" }).catch(() => {});
        loadList();
        if (selRef.current) loadDetail(selRef.current);
      } finally {
        running = false;
      }
    };
    const t = setInterval(check, 20000);
    const onVis = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [loadList, loadDetail]);

  async function doUpload() {
    if (!file) return;
    setBusy("upload");
    setUpload(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/campaigns", { method: "POST", body: fd });
      const j: UploadRes = await r
        .json()
        .catch(() => ({ ok: false, errors: [`Unexpected response (HTTP ${r.status})`], warnings: [], message: "Upload failed." }));
      setUpload(j);
      if (j.ok && j.campaign_id) {
        setSel(j.campaign_id);
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
        setTimeout(() => document.getElementById("campaign")?.scrollIntoView({ behavior: "smooth" }), 300);
      }
      loadList();
    } catch (e) {
      setUpload({ ok: false, errors: [(e as Error).message], warnings: [], message: "Upload failed." });
    } finally {
      setBusy(null);
    }
  }

  async function refresh() {
    if (!sel) return;
    setBusy("tick");
    setNote(null);
    try {
      const j = await (await fetch("/api/tick", { method: "POST" })).json();
      if (!j.ok) setNote(j.error || "Couldn't check right now. Please try again in a moment.");
      else {
        const bits = [
          `${j.replies ?? 0} new repl${j.replies === 1 ? "y" : "ies"}`,
          j.reminders ? `${j.reminders} reminder${j.reminders === 1 ? "" : "s"} sent` : "",
          j.closed ? `${j.closed} marked no response` : "",
          j.summaries ? "summary emailed" : "",
        ].filter(Boolean);
        setNote(`Inbox checked: ${bits.join(", ")}.`);
      }
      await loadDetail(sel);
      loadList();
    } finally {
      setBusy(null);
    }
  }

  // Headline numbers add up every campaign, so nobody is missed across uploads.
  const total_ = (s: FinalStatus) => list.reduce((n, c) => n + (c.counts?.[s] ?? 0), 0);
  const allCreators = list.reduce((n, c) => n + c.invitations, 0);
  const allOpen = list.reduce((n, c) => n + c.invitations - c.done, 0);
  const open = detail?.invitations.filter((i) => i.stage !== "DONE").length ?? 0;
  const total = detail?.invitations.length ?? 0;
  const activeCampaigns = list.filter((c) => !c.summary_sent_at);
  const escalated = detail?.invitations.filter((i) => i.status === "ESCALATED") ?? [];

  return (
    <>
      <nav className="nav">
        <div className="nav-in">
          <div className="logo">
            <svg className="logo-mark" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 4C11 4 5 9 5 16c0 1.4.3 2.7.8 3.8C8 14 12 10.5 16 9c-3.4 2.2-6.4 5.6-8.3 10.5 1.2.6 2.6.9 4 .9C18 20.4 20 13 20 4z" fill="var(--accent)" />
            </svg>
            glowleaf
          </div>
          <span className="nav-tag">Creator collaborations</span>
        </div>
      </nav>

      <div className="wrap">
        <section className="hero">
          <div>
            <span className="pill"><span className="dot" /> Glowleaf Skincare · Mumbai</span>
            <h1>
              Lock every creator collaboration <em>in a day.</em>
            </h1>
            <p className="lead">
              Upload the creator list for a campaign. Every creator is emailed the brief, fees are agreed only within the limits
              you approved, anything outside the brief comes to you, and you hear back once with every creator accounted for.
            </p>
            <div className="compare">
              <div><span className="was">~9 days</span><span className="now">1 day</span><small>to lock a campaign</small></div>
              <div><span className="was">1 in 4</span><span className="now">0</span><small>deals above the approved rate</small></div>
              <div><span className="was">Every fee</span><span className="now">Only exceptions</span><small>reach the brand manager</small></div>
            </div>
            <div className="rules">
              <span className="on">Standard fee offered first</span>
              <span>Never above approved max</span>
              <span>One reminder, then closed</span>
              <span>Exclusivity &amp; ad usage escalated</span>
              <span>One summary email</span>
            </div>
          </div>

          <div className="card">
            <div className="icon">↑</div>
            <h2>Start a campaign</h2>
            <p className="sub">Upload the roster with the <b>Creators</b> and <b>Invitations</b> sheets.</p>
            <label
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
              style={{ display: "block" }}
            >
              {file ? <b>{file.name}</b> : <b>Drop the .xlsx roster here</b>}
              <small>{file ? "Ready to upload" : "or click to choose a file"}</small>
              <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <button className="btn primary block" disabled={!file || busy === "upload"} onClick={doUpload}>
              {busy === "upload" ? "Checking roster & emailing creators…" : "Upload & invite creators →"}
            </button>
            <p className="hint">
              Need the format? <a href="/api/template">Download the roster template</a>
            </p>
            <div className="delivery">
              <b>✉ About email delivery</b>
              <p>
                Invites go out from <b>{sender || "Glowleaf's outreach inbox"}</b>. As a new sending address, the first email can land in
                <b> Spam</b> or <b>Promotions</b>, so ask creators to look there, mark it <i>Not spam</i> and add the address to contacts.
                Every follow-up stays in the same conversation, so after that it arrives normally.
              </p>
              <p>
                Escalations and the summary go to the <b>manager_email</b> in your roster, so use an inbox you read. In production these
                emails would come from Glowleaf&apos;s own verified domain, which keeps them out of spam.
              </p>
            </div>

            {upload && !upload.ok && (
              <div className="alert err">
                <b>{upload.message}</b>
                <ul>{upload.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                {upload.manager_notified && (
                  <div style={{ marginTop: 8 }}>
                    {upload.manager_notified.length
                      ? `These problems were also emailed to ${upload.manager_notified.join(", ")}.`
                      : "No valid manager email was found in the file, so the problems are shown here only."}
                  </div>
                )}
              </div>
            )}
            {upload?.ok && <div className="alert ok"><b>{upload.message}</b>You&apos;ll get one summary email when every creator is accounted for.</div>}
            {upload && upload.warnings?.length > 0 && (
              <div className="alert warn">
                <b>Worth checking</b>
                <ul>{upload.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </div>
            )}
          </div>
        </section>

        {!detail && (
          <>
            <h2 className="section-title">How a campaign runs.</h2>
            <p className="section-sub">From upload to a single summary, with you only pulled in when a decision is yours.</p>
            <div className="steps">
              <div className="step"><span className="k">01</span><h3>Invite</h3><p>Each creator gets the brief, deliverables, deadline and their standard fee, subject tagged with the invite ID.</p></div>
              <div className="step"><span className="k">02</span><h3>Agree</h3><p>Asks up to the approved max are agreed. Above it, one best offer at the max, then a polite no. A deal needs a clear yes.</p></div>
              <div className="step"><span className="k">03</span><h3>Report</h3><p>Exclusivity or ad-usage asks are escalated to you. When all are settled you get one summary, line by line.</p></div>
            </div>
          </>
        )}

        {detail && (
          <section id="campaign">
            <h2 className="section-title">Campaign status.</h2>
            <p className="section-sub">Every creator is either confirmed or clearly accounted for. Nobody is left being chased.</p>

            {list.length > 1 && (
              <>
                {activeCampaigns.length > 1 && (
                  <div className="alert info" style={{ marginTop: 0, marginBottom: 14 }}>
                    <b>
                      {activeCampaigns.length} campaigns in progress · {activeCampaigns.reduce((n, c) => n + c.invitations - c.done, 0)} creators awaiting a final answer in total
                    </b>
                    Each upload is its own campaign with its own summary. To track several creators together, list them all in one roster file. Pick a campaign below to see it.
                  </div>
                )}
                <div className="campaign-bar">
                  {list.map((c, n) => (
                    <button key={c.id} className={`chip ${sel === c.id ? "sel" : ""}`} onClick={() => setSel(c.id)}>
                      Campaign {list.length - n}
                      <small>
                        {new Date(c.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {c.invitations} creator{c.invitations === 1 ? "" : "s"} ·{" "}
                        {c.summary_sent_at ? "done" : `${c.invitations - c.done} open`}
                      </small>
                    </button>
                  ))}
                </div>
              </>
            )}

            <p className="label" style={{ margin: "4px 0 10px" }}>
              {list.length > 1 ? `Across all ${list.length} campaigns · ${allCreators} creators` : `This campaign · ${allCreators} creator${allCreators === 1 ? "" : "s"}`}
            </p>
            <div className="stats">
              {STATUSES.map((s) => (
                <div key={s} className={`stat ${s}`}>
                  <div className="n">{total_(s)}</div>
                  <div className="l">{statusLabel[s]}</div>
                </div>
              ))}
              <div className="stat">
                <div className="n">{allOpen}</div>
                <div className="l">In progress</div>
              </div>
            </div>

            <div className="card">
              <div className="head-row">
                <div>
                  <h2>{detail.invitations[0]?.campaign || detail.file_name}</h2>
                  <div className="meta">
                    {detail.file_name} · uploaded {new Date(detail.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
                {!detail.complete && (
                  <button className="btn" disabled={!!busy} onClick={refresh}>
                    {busy === "tick" ? "Checking…" : "Check for replies"}
                  </button>
                )}
              </div>
              <div className="progress"><div style={{ width: `${((total - open) / Math.max(1, total)) * 100}%` }} /></div>
              <div className="meta">
                {total - open} of {total} creators accounted for ·{" "}
                {detail.summary_sent_at
                  ? `all settled in ${mins(detail.created_at, detail.summary_sent_at)} (target: within 2 hours)`
                  : `${mins(detail.created_at, new Date().toISOString())} since upload (target: within 2 hours)`}
              </div>

              {escalated.length > 0 && (
                <div className="decide">
                  <p className="label" style={{ marginTop: 0 }}>Waiting on your decision</p>
                  {escalated.map((i) => (
                    <div key={i.invite_id} className="decide-row">
                      <span className="badge b-ESCALATED">ESCALATION [{i.invite_id}]</span>
                      <span><b>{i.creator.name}</b> asked about {i.escalation_reason}. Nothing was agreed or refused; it&apos;s your call. Details are in the escalation email to {i.manager_email}.</span>
                    </div>
                  ))}
                </div>
              )}
              {note && <div className="alert info">{note}</div>}

              <p className="label">Creator outreach summary {detail.summary_sent_at ? `· emailed ${time(detail.summary_sent_at)}` : "· emailed once every creator is accounted for"}</p>
              <div className="summary">{detail.summary}</div>

              <p className="label">Invitations</p>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr><th>Invite</th><th>Creator</th><th>Standard / max</th><th>Agreed fee</th><th>Status</th><th>Detail</th></tr>
                  </thead>
                  <tbody>
                    {detail.invitations.map((i) => (
                      <tr key={i.invite_id}>
                        <td><b>{i.invite_id}</b><div className="m">{i.deliverables}</div></td>
                        <td>{i.creator.name}<div className="m">{i.creator.email}</div></td>
                        <td className="num">{inr(i.creator.standard_fee)} / {inr(i.creator.max_fee)}</td>
                        <td className="num">{i.status === "CONFIRMED" ? <b>{inr(i.fee)}</b> : i.stage === "DONE" ? "-" : <span className="m">offered {inr(i.current_offer)}</span>}</td>
                        <td>
                          {i.status ? <span className={`badge b-${i.status}`}>{statusLabel[i.status]}</span> : <span className="badge b-open">{stageLabel[i.stage]}</span>}
                          {i.reminded && i.stage !== "DONE" && <div className="m">reminder sent</div>}
                        </td>
                        <td className="m">{i.reason || (i.reminded ? "Reminder sent, awaiting reply" : "Awaiting reply")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h2>Email threads</h2>
              <p className="sub">Every email sent and received for this campaign. Subjects carry the invite ID so each thread is easy to find.</p>
              {[...detail.emails].reverse().map((m) => (
                <details key={m.id} className="mail">
                  <summary>
                    <span className={`dir ${m.delivery === "failed" ? "fail" : m.direction === "in" ? "in" : m.kind === "escalation_manager" || m.kind === "summary" ? "esc" : "out"}`}>
                      {m.direction === "in" ? "RECEIVED" : m.delivery === "failed" ? "NOT DELIVERED" : "SENT"}
                    </span>
                    {KIND[m.kind] && <span className="kind">{KIND[m.kind]}</span>}
                    <b>{m.subject}</b>
                    <span className="m" style={{ color: "var(--muted)", fontSize: 13 }}>{m.direction === "in" ? `from ${m.from}` : `to ${m.to}`} · {time(m.at)}</span>
                  </summary>
                  <pre>{m.body}{m.error ? `\n\nDelivery problem: ${m.error}` : ""}</pre>
                </details>
              ))}
            </div>

            <div className="card">
              <h2>Activity</h2>
              <div className="log">
                {[...detail.log].reverse().map((l, i) => (
                  <div key={i}>
                    <span className="t">{time(l.at)}</span>
                    <span>{l.invite_id ? <b>{l.invite_id} </b> : null}{l.event}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <footer>Glowleaf Skincare · Creator collaborations</footer>
      </div>
    </>
  );
}
