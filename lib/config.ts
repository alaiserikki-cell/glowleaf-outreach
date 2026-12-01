function num(v: string | undefined, d: number) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
}

export const config = {
  // One key, or several separated by commas (rotated on rate limits / bad keys).
  geminiKeys: (process.env.GEMINI_API_KEY || "").split(/[,\s]+/).filter(Boolean),
  get geminiKey() {
    return this.geminiKeys[0] || "";
  },
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
  agentmailKey: process.env.AGENTMAIL_API_KEY || "",
  agentmailInbox: process.env.AGENTMAIL_INBOX || "",
  gmailUser: process.env.GMAIL_USER || "",
  gmailPass: (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, ""),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || "",
  reminderMinutes: num(process.env.REMINDER_MINUTES, 30),
  finalMinutes: num(process.env.FINAL_MINUTES, 30),
  brand: "Glowleaf",
};

export const modes = () => ({
  ai: config.geminiKey ? `Gemini (${config.geminiModel})` : "Rule-based fallback (no GEMINI_API_KEY)",
  mail: config.agentmailKey
    ? `AgentMail${config.agentmailInbox ? ` (${config.agentmailInbox})` : ""}`
    : config.gmailUser && config.gmailPass ? `Gmail (${config.gmailUser})` : "Simulated (in-app outbox only)",
  store: config.databaseUrl ? "Neon Postgres" : process.env.VERCEL ? "Temporary (no DATABASE_URL)" : "Local file",
  reminder_minutes: config.reminderMinutes,
  final_minutes: config.finalMinutes,
});
