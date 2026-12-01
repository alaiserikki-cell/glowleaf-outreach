import { T } from "./templates";
import type { Analysis, FinalStatus, Invitation, OutEmail } from "./types";

/**
 * Processing step: Glowleaf's negotiation rules. Deterministic, no AI.
 * Given what the creator said (Analysis), decide the next state and which emails go out.
 * Mutates `inv` and returns the emails to send plus a log line.
 */
export function decide(inv: Invitation, a: Analysis, rawReply: string): { emails: OutEmail[]; event: string } {
  if (inv.stage === "DONE" || inv.opted_out) {
    return { emails: [], event: `Reply ignored: invitation already closed (${inv.status}).` };
  }

  const emails: OutEmail[] = [];
  const close = (status: FinalStatus, reason: string, fee: number | null = null) => {
    inv.stage = "DONE";
    inv.status = status;
    inv.fee = fee;
    inv.reason = reason;
  };
  const toCreator = (m: { subject: string; body: string }, kind: OutEmail["kind"]) =>
    emails.push({ to: "creator", kind, ...m });

  // 1. Opt-out: never email again.
  if (a.intent === "opt_out") {
    inv.opted_out = true;
    close("DECLINED", "Creator asked not to be emailed again");
    return { emails, event: "Creator opted out. No further emails will be sent." };
  }

  // 2. Requests outside the brief go to the manager; system neither agrees nor refuses.
  const brief = inv.deliverables.toLowerCase();
  const asks: string[] = [];
  if (a.exclusivity && !/exclusiv/.test(brief)) asks.push("exclusivity");
  if (a.usage_rights && !/(usage|ads?\b|paid|whitelist|boost|reuse|repurpose|licens)/.test(brief))
    asks.push("using their content in ads (usage rights)");
  if (asks.length) {
    const what = asks.join(" and ");
    inv.escalation_reason = what;
    close("ESCALATED", `Asked for ${what}; manager to decide`);
    toCreator(T.escalationCreator(inv, what), "escalation_creator");
    emails.push({ to: "manager", kind: "escalation_manager", ...T.escalationManager(inv, what, rawReply) });
    return { emails, event: `Escalated to manager: ${what}.` };
  }

  // 3. Clear no.
  if (a.intent === "decline") {
    close("DECLINED", "Creator declined");
    toCreator(T.declined(inv), "decline");
    return { emails, event: "Creator declined." };
  }

  // 4. Fee logic.
  const offer = inv.current_offer;
  const max = inv.creator.max_fee;
  const wantsMore = a.intent === "counter" || (a.amount !== null && a.amount > offer);

  if (a.intent === "accept" && !wantsMore) {
    const fee = a.amount ?? offer; // a clear yes to a specific fee
    close("CONFIRMED", `Agreed at ${fee}`, fee);
    toCreator(T.confirm(inv, fee), "confirm");
    return { emails, event: `Confirmed at ${fee}.` };
  }

  if (wantsMore) {
    const asked = a.amount;
    if (asked !== null && asked <= max) {
      // Within the approved range: agree to the creator's figure.
      close("CONFIRMED", `Creator asked ${asked}; within approved max ${max}`, asked);
      toCreator(T.confirm(inv, asked), "confirm");
      return { emails, event: `Creator asked ${asked} (within max ${max}); agreed and confirmed.` };
    }
    if (!inv.countered && offer < max) {
      // Come back once with the maximum. Never above it.
      inv.countered = true;
      inv.current_offer = max;
      inv.stage = "COUNTERED";
      toCreator(T.counter(inv, asked), "counter");
      return { emails, event: `Creator asked ${asked ?? "for more"}; countered once at max ${max}.` };
    }
    // Already at the max (or countered once already): polite no.
    close("DECLINED", `Creator wanted ${asked ?? "more"}; above approved max ${max}`);
    toCreator(T.politeNo(inv), "decline");
    return { emails, event: `Creator still wants ${asked ?? "more"} (> max ${max}); polite no sent.` };
  }

  // 5. Unclear: ask once, then treat as no.
  if (!inv.clarification_asked) {
    inv.clarification_asked = true;
    inv.stage = "CLARIFYING";
    toCreator(T.clarify(inv), "clarify");
    return { emails, event: "Reply unclear; asked once for clarification." };
  }
  close("DECLINED", "Reply still unclear after one clarification; treated as no");
  toCreator(T.closeUnclear(inv), "close");
  return { emails, event: "Still unclear after clarification; treated as no." };
}

/** Timer rules: one reminder after silence, then NO_RESPONSE. `force` treats waits as expired (demo/testing). */
export function timerStep(
  inv: Invitation,
  now: Date,
  reminderMin: number,
  finalMin: number,
  force = false,
): { emails: OutEmail[]; event: string } | null {
  if (inv.stage === "DONE" || inv.opted_out || !inv.last_out_at) return null;
  const mins = (now.getTime() - new Date(inv.last_out_at).getTime()) / 60000;
  if (!inv.reminded) {
    if (!force && mins < reminderMin) return null;
    inv.reminded = true;
    return { emails: [{ to: "creator", kind: "reminder", ...T.reminder(inv) }], event: "No reply; sent the one reminder." };
  }
  if (!force && mins < finalMin) return null;
  inv.stage = "DONE";
  inv.status = "NO_RESPONSE";
  inv.fee = null;
  inv.reason = "No reply after one reminder";
  return { emails: [], event: "Still no reply after reminder; marked NO_RESPONSE. Will not be contacted again." };
}

export function summaryLines(invs: Invitation[]) {
  return invs.map((i) => `${i.invite_id} | ${i.status ?? "PENDING"} | ${i.status === "CONFIRMED" && i.fee !== null ? i.fee : "-"}`).join("\n");
}
