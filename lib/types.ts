export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

/** Where the conversation with one creator currently stands. */
export type Stage =
  | "INVITED" // first offer (standard fee) sent, waiting
  | "COUNTERED" // came back once with the max fee, waiting
  | "CLARIFYING" // asked once for clarification, waiting
  | "DONE"; // final status reached, never contacted again

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface Invitation {
  invite_id: string;
  creator: Creator;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;

  stage: Stage;
  status: FinalStatus | null;
  fee: number | null; // agreed fee when CONFIRMED
  current_offer: number; // fee currently on the table
  countered: boolean; // already came back once with the max
  clarification_asked: boolean; // already asked once for clarification
  reminded: boolean; // the one reminder has been used
  opted_out: boolean; // creator asked not to be emailed again
  last_out_at: string | null; // when we last emailed this creator
  escalation_reason: string | null;
  reason: string | null; // short human explanation of the final status
  thread_ref: string | null; // Message-ID of the first email, for threading
  last_in_ref?: string | null; // Message-ID of the creator's latest reply
}

export type EmailKind =
  | "invite"
  | "reminder"
  | "counter"
  | "clarify"
  | "confirm"
  | "decline"
  | "close"
  | "escalation_creator"
  | "escalation_manager"
  | "summary"
  | "rejected"
  | "inbound";

export interface EmailRecord {
  id: string;
  at: string;
  direction: "out" | "in";
  kind: EmailKind;
  invite_id: string | null;
  from: string;
  to: string;
  subject: string;
  body: string;
  delivery: "sent" | "simulated" | "failed" | "received";
  error?: string;
}

export interface LogEntry {
  at: string;
  invite_id: string | null;
  event: string;
}

export interface Campaign {
  id: string;
  created_at: string;
  file_name: string;
  invitations: Invitation[];
  emails: EmailRecord[];
  log: LogEntry[];
  summary_sent_at: string | null;
  summary_text: string | null;
}

export type Intent = "accept" | "decline" | "counter" | "unclear" | "opt_out";

export interface Analysis {
  intent: Intent;
  amount: number | null; // fee (INR) the creator asks for or agrees to
  exclusivity: boolean;
  usage_rights: boolean;
  summary: string;
  source: "gemini" | "rules";
}

export interface OutEmail {
  to: "creator" | "manager";
  kind: EmailKind;
  subject: string;
  body: string;
}
