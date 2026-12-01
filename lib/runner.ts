import { analyzeReply, OPT_OUT } from "./classify";
import { config } from "./config";
import { decide, summaryLines, timerStep } from "./engine";
import { fetchReplies, fromAddress, sendMail } from "./mail";
import { store, withLock } from "./store";
import type { Campaign, EmailKind, Invitation, OutEmail } from "./types";
import { T } from "./templates";
import { parseRoster } from "./validate";

const nowIso = () => new Date().toISOString();
const rid = () => Math.random().toString(36).slice(2, 8);

function log(c: Campaign, invite_id: string | null, event: string) {
  c.log.push({ at: nowIso(), invite_id, event });
}

async function deliver(
  c: Campaign,
  to: string,
  kind: EmailKind,
  subject: string,
  body: string,
  invite_id: string | null,
  inReplyTo?: string | null,
  references?: string[],
) {
  const r = await sendMail({ to, subject, text: body, inReplyTo, references });
  c.emails.push({
    id: rid(),
    at: nowIso(),
    direction: "out",
    kind,
    invite_id,
    from: fromAddress(),
    to,
    subject,
    body,
    delivery: r.delivery,
    error: r.error,
  });
  if (r.delivery === "failed") log(c, invite_id, `Email to ${to} failed: ${r.error}`);
  // Remember our own outgoing message so it is never read back as a creator reply.
  if (r.messageId) await store.markProcessed(r.messageId).catch(() => {});
  return r;
}

async function sendOut(c: Campaign, inv: Invitation, emails: OutEmail[]) {
  for (const e of emails) {
    if (e.to === "creator") {
      if (inv.opted_out) continue; // hard guarantee: never email an opted-out creator
      const refs = [inv.thread_ref, inv.last_in_ref].filter((x): x is string => !!x);
      const r = await deliver(c, inv.creator.email, e.kind, e.subject, e.body, inv.invite_id, inv.last_in_ref || inv.thread_ref, refs);
      inv.last_out_at = nowIso();
      if (!inv.thread_ref && r.messageId) inv.thread_ref = r.messageId;
    } else {
      await deliver(c, inv.manager_email, e.kind, e.subject, e.body, inv.invite_id);
    }
  }
}

// ------------------------------------------------------------------ upload

export interface UploadResult {
  ok: boolean;
  campaign_id?: string;
  errors: string[];
  warnings: string[];
  invitations?: number;
  invites_sent?: number;
  invites_failed?: number;
  manager_notified?: string[];
  message: string;
}

export async function createCampaign(buf: Buffer, fileName: string): Promise<UploadResult> {
  const parsed = parseRoster(buf);

  if (!parsed.ok) {
    // Nothing goes to creators. Tell the manager clearly what is wrong.
    const body = `Your creator roster "${fileName}" was NOT processed and no emails were sent to any creator.

Please fix the following and upload it again:
${parsed.errors.map((e) => `- ${e}`).join("\n")}${parsed.warnings.length ? `\n\nAlso worth checking:\n${parsed.warnings.map((w) => `- ${w}`).join("\n")}` : ""}`;
    const notified: string[] = [];
    for (const m of parsed.manager_emails) {
      const r = await sendMail({ to: m, subject: "Creator outreach: roster rejected, nothing sent to creators", text: body });
      if (r.delivery !== "failed") notified.push(m);
    }
    return {
      ok: false,
      errors: parsed.errors,
      warnings: parsed.warnings,
      manager_notified: notified,
      message: "Roster rejected. Nothing was sent to creators.",
    };
  }

  const byId = new Map(parsed.creators.map((c) => [c.creator_id.toUpperCase(), c]));
  const c: Campaign = {
    id: `CMP-${Date.now().toString(36).toUpperCase()}-${rid().toUpperCase()}`,
    created_at: nowIso(),
    file_name: fileName,
    invitations: parsed.invitations.map((p) => {
      const creator = byId.get(p.creator_id)!;
      return {
        invite_id: p.invite_id,
        creator,
        campaign: p.campaign,
        deliverables: p.deliverables,
        post_deadline: p.post_deadline,
        manager_email: p.manager_email,
        stage: "INVITED",
        status: null,
        fee: null,
        current_offer: creator.standard_fee,
        countered: false,
        clarification_asked: false,
        reminded: false,
        opted_out: false,
        last_out_at: null,
        escalation_reason: null,
        reason: null,
        thread_ref: null,
      } satisfies Invitation;
    }),
    emails: [],
    log: [],
    summary_sent_at: null,
    summary_text: null,
  };
  log(c, null, `Roster "${fileName}" accepted: ${c.invitations.length} invitation(s).`);
  parsed.warnings.forEach((w) => log(c, null, `Warning: ${w}`));

  let sent = 0;
  let failed = 0;
  await withLock(async () => {
    await store.save(c);
    for (const inv of c.invitations) {
      await sendOut(c, inv, [{ to: "creator", kind: "invite", ...T.invite(inv) }]);
      const last = c.emails[c.emails.length - 1];
      if (last?.delivery === "failed") log(c, inv.invite_id, `Invite to ${inv.creator.email} could NOT be delivered; see the email log.`);
      else log(c, inv.invite_id, `Invite sent to ${inv.creator.email} at standard fee ${inv.current_offer}.`);
      if (last?.delivery === "failed") failed++;
      else sent++;
    }
    await store.save(c);
  });

  return {
    ok: true,
    campaign_id: c.id,
    errors: [],
    warnings: parsed.warnings,
    invitations: c.invitations.length,
    invites_sent: sent,
    invites_failed: failed,
    message: failed
      ? `Campaign started, but ${failed} of ${sent + failed} invitation email(s) could not be delivered (email sending limit reached or address rejected). See the email log.`
      : `Campaign started. ${sent} invitation email(s) sent.`,
  };
}

// ------------------------------------------------------------------ replies

async function processReply(c: Campaign, inv: Invitation, text: string, from: string, subject: string, messageId?: string) {
  if (messageId && messageId.startsWith("<")) inv.last_in_ref = messageId;
  c.emails.push({
    id: rid(),
    at: nowIso(),
    direction: "in",
    kind: "inbound",
    invite_id: inv.invite_id,
    from,
    to: fromAddress(),
    subject,
    body: text,
    delivery: "received",
  });
  if (inv.stage === "DONE") {
    // A "don't email me again" is always honoured, even after the invitation has closed.
    const firstLines = text.split("\n").slice(0, 3).join("\n");
    if (!inv.opted_out && OPT_OUT.test(firstLines)) {
      inv.opted_out = true;
      log(c, inv.invite_id, `Creator asked not to be emailed again; recorded. Status stays ${inv.status}.`);
    } else {
      log(c, inv.invite_id, `Reply received after invitation closed (${inv.status}); no further action.`);
    }
    return;
  }
  const a = await analyzeReply(inv, text);
  log(c, inv.invite_id, `Reply received: ${a.summary}`);
  const { emails, event } = decide(inv, a, text);
  log(c, inv.invite_id, event);
  await sendOut(c, inv, emails);
}

async function maybeSummarise(c: Campaign) {
  if (c.summary_sent_at || c.invitations.some((i) => i.stage !== "DONE")) return;
  const managers = [...new Set(c.invitations.map((i) => i.manager_email))];
  for (const m of managers) {
    const lines = summaryLines(c.invitations.filter((i) => i.manager_email === m));
    await deliver(c, m, "summary", "Creator outreach summary", lines, null);
  }
  c.summary_text = summaryLines(c.invitations);
  c.summary_sent_at = nowIso();
  log(c, null, `All invitations dealt with. Summary sent to ${managers.join(", ")}.`);
}

/** Simulated/inbound reply via the app or API (same path as a real email reply). */
export async function submitReply(campaignId: string, inviteId: string, text: string) {
  return withLock(async () => {
    const c = await store.get(campaignId);
    if (!c) return { ok: false as const, status: 404, error: `Campaign ${campaignId} not found.` };
    const inv = c.invitations.find((i) => i.invite_id.toUpperCase() === String(inviteId).trim().toUpperCase());
    if (!inv) return { ok: false as const, status: 404, error: `Invitation ${inviteId} is not in campaign ${campaignId}.` };
    if (typeof text !== "string" || !text.trim()) return { ok: false as const, status: 400, error: "Reply message is empty." };
    await processReply(c, inv, text.slice(0, 5000), inv.creator.email, `Re: [${inv.invite_id}] (entered in app)`);
    await maybeSummarise(c);
    await store.save(c);
    return { ok: true as const, invitation: inv, summary: c.summary_text };
  });
}

// ------------------------------------------------------------------ tick

/** Poll the inbox, run reminder/no-response timers, send summaries. Safe to call often. */
export async function tick(opts: { force?: boolean; campaignId?: string; waitMs?: number } = {}) {
  const t0 = Date.now();
  const lap = (what: string) => console.log(`[tick] ${what} +${Date.now() - t0}ms`);
  // A check already running covers this one: return straight away instead of queueing.
  return withLock(async () => {
    lap("lock");
    const all = await store.list();
    const active = all.filter((c) => !c.summary_sent_at && (!opts.campaignId || c.id === opts.campaignId));
    const report = { campaigns: active.length, replies: 0, reminders: 0, closed: 0, summaries: 0, errors: [] as string[] };
    if (!active.length) return report;
    const dirty = new Set<Campaign>();

    // 1. Inbound email
    if (!opts.force) {
      const open = active.flatMap((c) => c.invitations.filter((i) => i.stage !== "DONE").map((i) => ({ c, i })));
      const since = new Date(Math.min(...active.map((c) => Date.parse(c.created_at))));
      try {
        const started = Date.now();
        const mails = await fetchReplies([...new Set(open.map((o) => o.i.creator.email))], since, (ids) => store.processedAmong(ids));
        lap(`inbox fetched (${mails.length} new)`);
        for (const m of mails) {
          if (Date.now() - started > 30000) break; // leave the rest for the next check
          const idInSubject = m.subject.match(/\[?(INV-[A-Z0-9-]+?)\]?(?=[\s\]:]|$)/i)?.[1]?.toUpperCase();
          const mine = open.filter((o) => o.i.creator.email === m.from);
          const hit = (idInSubject && mine.find((o) => o.i.invite_id === idInSubject)) || mine[0];
          if (!hit) {
            await store.markProcessed(m.messageId);
            continue;
          }
          await processReply(hit.c, hit.i, m.text, m.from, m.subject, m.messageId);
          // Save first, then mark handled: if this run is cut off, the reply is retried, never lost.
          await store.save(hit.c);
          await store.markProcessed(m.messageId);
          dirty.add(hit.c);
          report.replies++;
          lap(`reply ${hit.i.invite_id} handled`);
        }
      } catch (e) {
        report.errors.push(`Inbox check failed: ${(e as Error).message}`);
      }
    }

    // 2. Timers
    const now = new Date();
    for (const c of active) {
      for (const inv of c.invitations) {
        const step = timerStep(inv, now, config.reminderMinutes, config.finalMinutes, !!opts.force);
        if (!step) continue;
        log(c, inv.invite_id, step.event + (opts.force ? " (timers fast-forwarded)" : ""));
        await sendOut(c, inv, step.emails);
        if (step.emails.length) report.reminders++;
        else report.closed++;
        dirty.add(c);
      }
    }

    // 3. Summaries
    for (const c of active) {
      const before = c.summary_sent_at;
      await maybeSummarise(c);
      if (!before && c.summary_sent_at) {
        report.summaries++;
        dirty.add(c);
      }
    }
    for (const c of dirty) await store.save(c);
    lap("done");
    return report;
  }, opts.waitMs ?? 0);
}
