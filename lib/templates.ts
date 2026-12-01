import type { Invitation } from "./types";

export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const sign = `Warm regards,\nGlowleaf Partnerships\nGlowleaf Skincare, Mumbai`;

const brief = (inv: Invitation) =>
  `Campaign: ${inv.campaign}\nDeliverables: ${inv.deliverables}\nPosting deadline: ${inv.post_deadline}`;

export const T = {
  invite: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Glowleaf collaboration invite: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

We'd love to have you on Glowleaf's next campaign.

${brief(inv)}
Fee: ${inr(inv.current_offer)}

Just reply to this email with "Yes" to confirm at ${inr(inv.current_offer)}, or tell us if you can't take it on.
If you'd rather not hear from us again, reply "Stop" and we won't email you again.

${sign}`,
  }),

  reminder: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Reminder: Glowleaf collaboration - ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

A quick reminder about our offer below. We're locking the creator list soon, so a short reply either way helps a lot.

${brief(inv)}
Fee: ${inr(inv.current_offer)}

Reply "Yes" to confirm, or let us know if it's not for you.

${sign}`,
  }),

  counter: (inv: Invitation, asked: number | null) => ({
    subject: `[${inv.invite_id}] Our best offer: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thank you for coming back to us${asked ? ` with ${inr(asked)}` : ""}. We really value your work. The most we can offer for this campaign is ${inr(inv.current_offer)}, and this is our final figure.

${brief(inv)}
Fee: ${inr(inv.current_offer)}

Reply "Yes" to confirm at ${inr(inv.current_offer)}, or let us know if it doesn't work for you.

${sign}`,
  }),

  clarify: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Quick check: are you in? ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thanks for your reply. We just want to be sure we understood you correctly.

${brief(inv)}
Fee: ${inr(inv.current_offer)}

Could you reply with a clear "Yes" (you'll do it at ${inr(inv.current_offer)}) or "No"?

${sign}`,
  }),

  confirm: (inv: Invitation, fee: number) => ({
    subject: `[${inv.invite_id}] Confirmed: ${inv.campaign} at ${inr(fee)}`,
    body: `Hi ${inv.creator.name},

Wonderful, you're confirmed!

${brief(inv)}
Agreed fee: ${inr(fee)}

Our brand manager will follow up with product and posting details.

${sign}`,
  }),

  politeNo: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Thank you: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thank you for considering it. Unfortunately we aren't able to go above ${inr(inv.current_offer)} for this campaign, so we'll have to pass this time. We'd love to work together on a future campaign.

${sign}`,
  }),

  declined: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Thank you: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thanks for letting us know. No problem at all, and we hope to work with you on a future campaign.

${sign}`,
  }),

  closeUnclear: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Closing this invite: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thanks for getting back to us. As we couldn't get a clear confirmation, we'll close this invitation for now. We'd be glad to work with you on a future campaign.

${sign}`,
  }),

  escalationCreator: (inv: Invitation, what: string) => ({
    subject: `[${inv.invite_id}] Your request: ${inv.campaign}`,
    body: `Hi ${inv.creator.name},

Thanks for your reply. Your request about ${what} isn't something we can confirm on this thread, so we've passed it to our brand manager, who will get back to you directly.

${sign}`,
  }),

  escalationManager: (inv: Invitation, what: string, reply: string) => ({
    subject: `ESCALATION [${inv.invite_id}] ${inv.creator.name} asked about ${what}`,
    body: `An invitation needs your decision. The system has neither agreed to nor refused this request.

Invite: ${inv.invite_id}
Creator: ${inv.creator.name} (${inv.creator.creator_id}, ${inv.creator.email})
${brief(inv)}
Fee on the table: ${inr(inv.current_offer)} (standard ${inr(inv.creator.standard_fee)}, approved max ${inr(inv.creator.max_fee)})
Request outside the brief: ${what}

Creator's reply:
----------------
${reply.trim()}
----------------

The creator has been told you will get back to them directly. The system will not email them again on this invite.`,
  }),
};
