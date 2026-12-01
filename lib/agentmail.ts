import { config } from "./config";

/**
 * AgentMail (agentmail.to): free email inbox for apps. Send + receive over an HTTPS API,
 * no SMTP password or own domain needed. Used when AGENTMAIL_API_KEY is set.
 */
const BASE = "https://api.agentmail.to/v0";

async function am(path: string, init: RequestInit = {}) {
  const r = await fetch(BASE + path, {
    ...init,
    headers: { authorization: `Bearer ${config.agentmailKey}`, "content-type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`AgentMail ${init.method || "GET"} ${path.split("?")[0]} -> HTTP ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

let inbox: { id: string; email: string } | null = null;

/** Use AGENTMAIL_INBOX if set; otherwise reuse the first inbox on the account, or create one. */
export async function ensureInbox() {
  if (inbox) return inbox;
  const wanted = config.agentmailInbox.toLowerCase();
  if (wanted) {
    // Works with inbox-scoped keys (which cannot list inboxes): the inbox_id is the address.
    inbox = { id: wanted, email: wanted };
    return inbox;
  }
  const list = await am("/inboxes?limit=50");
  const all: { inbox_id: string; email?: string }[] = list.inboxes || [];
  const found = wanted ? all.find((i) => i.inbox_id.toLowerCase() === wanted || (i.email || "").toLowerCase() === wanted) : all[0];
  if (found) inbox = { id: found.inbox_id, email: found.email || found.inbox_id };
  else {
    const username = wanted ? wanted.split("@")[0] : `glowleaf-outreach-${Math.random().toString(36).slice(2, 6)}`;
    const created = await am("/inboxes", { method: "POST", body: JSON.stringify({ username, display_name: "Glowleaf Partnerships" }) });
    inbox = { id: created.inbox_id, email: created.email || created.inbox_id };
  }
  return inbox;
}

export const cachedInboxEmail = () => inbox?.email || config.agentmailInbox || "";

/** Simple, personal-looking HTML version of the plain-text email (multipart mail lands in spam less often). */
function toHtml(text: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paras = esc(text.trim())
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:0"><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f1f1f;max-width:560px">${paras}</div></body></html>`;
}

export async function amSend(to: string, subject: string, text: string, inReplyTo?: string | null, references?: string[]) {
  const refs = [...new Set((references || []).concat(inReplyTo ? [inReplyTo] : []).filter(Boolean))];
  const headers = inReplyTo ? { "In-Reply-To": inReplyTo, References: refs.join(" ") } : undefined;
  const ib = await ensureInbox();
  const r = await am(`/inboxes/${encodeURIComponent(ib.id)}/messages/send`, {
    method: "POST",
    body: JSON.stringify({ to, subject, text, html: toHtml(text), ...(headers ? { headers } : {}) }),
  });
  return r.message_id as string | undefined;
}

const addr = (from: string) => (from.match(/<([^>]+)>/)?.[1] || from).trim().toLowerCase();

/** Unread messages from the wanted senders since `since`; marks the matched ones read. */
export async function amFetch(
  wanted: Set<string>,
  since: Date,
  alreadyDone: (ids: string[]) => Promise<Set<string>> = async () => new Set(),
  max = 15,
) {
  const ib = await ensureInbox();
  const after = new Date(since.getTime() - 86400000).toISOString();
  const list = await am(`/inboxes/${encodeURIComponent(ib.id)}/messages?limit=100&labels=unread&after=${encodeURIComponent(after)}`);
  const out: { messageId: string; from: string; subject: string; text: string; date: Date }[] = [];
  // Skip messages already handled BEFORE downloading them (inbox may not allow marking as read).
  const candidates = ((list.messages || []) as { message_id: string; from: string; timestamp: string }[])
    .filter((m) => wanted.has(addr(m.from || "")))
    .reverse(); // oldest first
  const done = await alreadyDone(candidates.map((m) => m.message_id));
  for (const m of candidates.filter((x) => !done.has(x.message_id)).slice(0, max)) {
    const from = addr(m.from || "");
    const full = await am(`/inboxes/${encodeURIComponent(ib.id)}/messages/${encodeURIComponent(m.message_id)}`);
    out.push({
      messageId: m.message_id,
      from,
      subject: full.subject || "",
      text: (full.extracted_text || full.text || full.preview || "").toString(),
      date: new Date(full.timestamp || m.timestamp || Date.now()),
    });
    await am(`/inboxes/${encodeURIComponent(ib.id)}/messages/${encodeURIComponent(m.message_id)}`, {
      method: "PATCH",
      body: JSON.stringify({ add_labels: "read", remove_labels: "unread" }),
    }).catch(() => {});
  }
  return out;
}
