import * as XLSX from "xlsx";
import type { Creator } from "./types";

export interface ParsedInvitation {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
}

export interface ParseResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  creators: Creator[];
  invitations: ParsedInvitation[];
  /** Valid manager emails found anywhere in the file (used to report a rejected file). */
  manager_emails: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

const norm = (s: unknown) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const str = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? isoDate(v) : String(v).trim());

function isoDate(d: Date) {
  // SheetJS gives local-midnight dates; shift by the offset so the calendar day is preserved.
  const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return t.toISOString().slice(0, 10);
}

export function parseFee(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  const m = s.replace(/[,₹\s]|rs\.?|inr/g, "").match(/^(\d+(?:\.\d+)?)(k|l|lakh|lac)?$/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (m[2] === "k") n *= 1000;
  if (m[2] && m[2] !== "k") n *= 100000;
  return n;
}

function findSheet(wb: XLSX.WorkBook, name: string) {
  const key = wb.SheetNames.find((n) => norm(n) === name);
  return key ? wb.Sheets[key] : undefined;
}

function rowsOf(sheet: XLSX.WorkSheet) {
  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true, blankrows: false });
  const headerIdx = raw.findIndex((r) => Array.isArray(r) && r.some((c) => str(c) !== ""));
  if (headerIdx < 0) return { headers: [] as string[], rows: [] as { excelRow: number; data: Record<string, unknown> }[] };
  const headers = (raw[headerIdx] as unknown[]).map(norm);
  const rows: { excelRow: number; data: Record<string, unknown> }[] = [];
  raw.slice(headerIdx + 1).forEach((r, i) => {
    if (!Array.isArray(r) || r.every((c) => str(c) === "")) return;
    const data: Record<string, unknown> = {};
    headers.forEach((h, j) => h && (data[h] = r[j]));
    rows.push({ excelRow: headerIdx + 2 + i, data });
  });
  return { headers, rows };
}

export function parseRoster(buf: ArrayBuffer | Buffer): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const res: ParseResult = { ok: false, errors, warnings, creators: [], invitations: [], manager_emails: [] };

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: Buffer.isBuffer(buf) ? "buffer" : "array", cellDates: true });
  } catch {
    errors.push("The file could not be read as an Excel workbook. Please upload the .xlsx roster template.");
    return res;
  }
  if (!wb.SheetNames.length) {
    errors.push("The workbook has no sheets.");
    return res;
  }

  const cSheet = findSheet(wb, "creators");
  const iSheet = findSheet(wb, "invitations");
  if (!cSheet) errors.push('Missing sheet "Creators". The roster must have a Creators sheet and an Invitations sheet.');
  if (!iSheet) errors.push('Missing sheet "Invitations". The roster must have a Creators sheet and an Invitations sheet.');

  // Collect manager emails even when other things are wrong, so the manager can still be told.
  if (iSheet) {
    const { rows } = rowsOf(iSheet);
    const set = new Set<string>();
    rows.forEach((r) => {
      const e = str(r.data.manager_email).toLowerCase();
      if (EMAIL_RE.test(e)) set.add(e);
    });
    res.manager_emails = [...set];
  }
  if (!cSheet || !iSheet) return res;

  // ---- Creators ----
  const c = rowsOf(cSheet);
  const missingC = CREATOR_COLS.filter((k) => !c.headers.includes(k));
  if (missingC.length) errors.push(`Creators sheet is missing column(s): ${missingC.join(", ")}.`);
  if (!c.rows.length) errors.push("Creators sheet has no creators.");

  const byId = new Map<string, Creator>();
  if (!missingC.length) {
    for (const { excelRow, data } of c.rows) {
      const id = str(data.creator_id);
      const where = `Creators row ${excelRow}${id ? ` (${id})` : ""}`;
      if (!id) {
        errors.push(`${where}: creator_id is empty.`);
        continue;
      }
      if (byId.has(id.toUpperCase())) {
        errors.push(`${where}: creator_id ${id} appears more than once.`);
        continue;
      }
      const email = str(data.email);
      const name = str(data.name);
      const std = parseFee(data.standard_fee);
      const max = parseFee(data.max_fee);
      if (!email) errors.push(`${where}: creator has no email address.`);
      else if (!EMAIL_RE.test(email)) errors.push(`${where}: email "${email}" is not a valid email address.`);
      if (!name) errors.push(`${where}: name is empty.`);
      if (std === null || std <= 0) errors.push(`${where}: standard_fee "${str(data.standard_fee)}" is not a positive number.`);
      if (max === null || max <= 0) errors.push(`${where}: max_fee "${str(data.max_fee)}" is not a positive number.`);
      if (std !== null && max !== null && std > 0 && max > 0 && max < std)
        errors.push(`${where}: max_fee (${max}) is lower than standard_fee (${std}).`);
      byId.set(id.toUpperCase(), {
        creator_id: id,
        name,
        email: email.toLowerCase(),
        niche: str(data.niche),
        standard_fee: Math.round(std ?? 0),
        max_fee: Math.round(max ?? 0),
      });
    }
  }

  // ---- Invitations ----
  const iv = rowsOf(iSheet);
  const missingI = INVITE_COLS.filter((k) => !iv.headers.includes(k));
  if (missingI.length) errors.push(`Invitations sheet is missing column(s): ${missingI.join(", ")}.`);
  if (!iv.rows.length) errors.push("Invitations sheet has no invitations.");

  const seenInvite = new Set<string>();
  const seenCreator = new Set<string>();
  if (!missingI.length) {
    for (const { excelRow, data } of iv.rows) {
      const inviteId = str(data.invite_id).toUpperCase();
      const where = `Invitations row ${excelRow}${inviteId ? ` (${inviteId})` : ""}`;
      if (!inviteId) {
        errors.push(`${where}: invite_id is empty.`);
        continue;
      }
      if (seenInvite.has(inviteId)) errors.push(`${where}: invite_id ${inviteId} appears more than once.`);
      seenInvite.add(inviteId);

      const cid = str(data.creator_id);
      const manager = str(data.manager_email).toLowerCase();
      const campaign = str(data.campaign);
      const deliverables = str(data.deliverables);
      let deadline = str(data.post_deadline);
      if (typeof data.post_deadline === "number") {
        const d = XLSX.SSF.parse_date_code(data.post_deadline);
        if (d) deadline = `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
      }

      if (!cid) errors.push(`${where}: creator_id is empty.`);
      else if (!byId.has(cid.toUpperCase()))
        errors.push(`${where}: creator ${cid} is not on the Creators sheet.`);
      else if (seenCreator.has(cid.toUpperCase()))
        warnings.push(`${where}: creator ${cid} is invited more than once in this file.`);
      if (cid) seenCreator.add(cid.toUpperCase());

      if (!manager) errors.push(`${where}: no manager email.`);
      else if (!EMAIL_RE.test(manager)) errors.push(`${where}: manager email "${manager}" is not a valid email address.`);
      if (!campaign) errors.push(`${where}: campaign / product is empty.`);
      if (!deliverables) errors.push(`${where}: deliverables are empty.`);
      if (!deadline) errors.push(`${where}: post_deadline is empty.`);
      else if (isNaN(Date.parse(deadline))) warnings.push(`${where}: post_deadline "${deadline}" is not a recognisable date; it will be quoted as written.`);

      res.invitations.push({ invite_id: inviteId, creator_id: cid.toUpperCase(), campaign, deliverables, post_deadline: deadline, manager_email: manager });
    }
  }

  res.creators = [...byId.values()];
  res.ok = errors.length === 0;
  return res;
}
