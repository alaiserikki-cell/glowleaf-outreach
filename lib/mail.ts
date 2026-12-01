import nodemailer from "nodemailer";
import { amFetch, amSend, cachedInboxEmail } from "./agentmail";
import { config } from "./config";

const useAgentMail = () => !!config.agentmailKey;
const gmailLive = () => !useAgentMail() && !!(config.gmailUser && config.gmailPass);
export const mailLive = () => useAgentMail() || gmailLive();
export const fromAddress = () =>
  useAgentMail() ? cachedInboxEmail() || "agentmail inbox" : gmailLive() ? config.gmailUser : "outreach@glowleaf.local";

let transporter: nodemailer.Transporter | null = null;
function tx() {
  if (!transporter)
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: config.gmailUser, pass: config.gmailPass },
    });
  return transporter;
}

export interface SendResult {
  delivery: "sent" | "simulated" | "failed";
  messageId?: string;
  error?: string;
}

export async function sendMail(opts: { to: string; subject: string; text: string; inReplyTo?: string | null }): Promise<SendResult> {
  if (!mailLive()) return { delivery: "simulated" };
  // Reserved test domains (RFC 2606) can never receive mail: log, don't spend send quota.
  if (/@([a-z0-9-]+\.)*(example\.(com|org|net)|[a-z0-9-]+\.(test|example|invalid|localhost))$/i.test(opts.to.trim()))
    return { delivery: "simulated" };
  if (useAgentMail()) {
    try {
      return { delivery: "sent", messageId: await amSend(opts.to, opts.subject, opts.text) };
    } catch (e) {
      return { delivery: "failed", error: (e as Error).message.slice(0, 300) };
    }
  }
  try {
    const info = await tx().sendMail({
      from: `Glowleaf Partnerships <${config.gmailUser}>`,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      ...(opts.inReplyTo ? { inReplyTo: opts.inReplyTo, references: [opts.inReplyTo] } : {}),
    });
    return { delivery: "sent", messageId: info.messageId };
  } catch (e) {
    return { delivery: "failed", error: (e as Error).message.slice(0, 300) };
  }
}

export interface InboundMail {
  messageId: string;
  from: string;
  subject: string;
  text: string;
  date: Date;
}

/** Strip quoted history so only the creator's new words are analysed. */
export function stripQuoted(text: string) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*>/.test(l)) continue;
    if (/^\s*On\s/.test(l) && (/wrote:\s*$/i.test(l) || /wrote:\s*$/i.test(lines[i + 1] ?? ""))) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l)) break;
    if (/^\s*From:\s.+/i.test(l) && out.length) break;
    if (/^_{5,}/.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

/**
 * Read unread replies from the Gmail inbox that come from the given creator addresses.
 * Only matching messages are fetched and marked as read; other mail is left untouched.
 */
export async function fetchReplies(fromAddresses: string[], since: Date): Promise<InboundMail[]> {
  if (!mailLive() || !fromAddresses.length) return [];
  if (useAgentMail()) {
    const got = await amFetch(new Set(fromAddresses.map((a) => a.toLowerCase())), since);
    return got.map((m) => ({ ...m, text: stripQuoted(m.text) })).sort((a, b) => a.date.getTime() - b.date.getTime());
  }
  const { ImapFlow } = await import("imapflow");
  const { simpleParser } = await import("mailparser");
  const wanted = new Set(fromAddresses.map((a) => a.toLowerCase()));
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: config.gmailUser, pass: config.gmailPass },
    logger: false,
  });
  const out: InboundMail[] = [];
  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ seen: false, since: new Date(since.getTime() - 86400000) }, { uid: true })) || [];
      if (!uids.length) return out;
      const matched: number[] = [];
      for await (const msg of client.fetch(uids, { envelope: true, uid: true }, { uid: true })) {
        const addr = msg.envelope?.from?.[0]?.address?.toLowerCase() || "";
        if (wanted.has(addr)) matched.push(msg.uid);
      }
      for (const uid of matched) {
        const m = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!m || !m.source) continue;
        const parsed = await simpleParser(m.source);
        const from = parsed.from?.value?.[0]?.address?.toLowerCase() || "";
        out.push({
          messageId: parsed.messageId || `uid-${uid}-${from}`,
          from,
          subject: parsed.subject || "",
          text: stripQuoted(parsed.text || ""),
          date: parsed.date || new Date(),
        });
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}
