import { neon } from "@neondatabase/serverless";
import fs from "fs";
import path from "path";
import { config } from "./config";
import type { Campaign } from "./types";

/**
 * Persistence. Neon Postgres when DATABASE_URL is set; otherwise a JSON file
 * (./.data locally, /tmp on Vercel - temporary).
 */
interface Store {
  list(): Promise<Campaign[]>;
  get(id: string): Promise<Campaign | null>;
  save(c: Campaign): Promise<void>;
  markProcessed(messageId: string): Promise<boolean>; // true if newly marked
  processedAmong(ids: string[]): Promise<Set<string>>;
  lock(name: string, seconds: number): Promise<boolean>;
  unlock(name: string): Promise<void>;
}

// ---------- Postgres ----------
let ready: Promise<void> | null = null;
function pg() {
  const sql = neon(config.databaseUrl);
  if (!ready)
    ready = (async () => {
      await sql`create table if not exists gl_campaigns (id text primary key, created_at timestamptz not null default now(), data jsonb not null)`;
      await sql`create table if not exists gl_processed (message_id text primary key, at timestamptz not null default now())`;
      await sql`create table if not exists gl_locks (name text primary key, until timestamptz not null)`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  return { sql, ready };
}

const pgStore: Store = {
  async list() {
    const { sql, ready } = pg();
    await ready;
    const rows = (await sql`select data from gl_campaigns order by created_at desc limit 50`) as { data: Campaign }[];
    return rows.map((r) => r.data);
  },
  async get(id) {
    const { sql, ready } = pg();
    await ready;
    const rows = (await sql`select data from gl_campaigns where id = ${id}`) as { data: Campaign }[];
    return rows[0]?.data ?? null;
  },
  async save(c) {
    const { sql, ready } = pg();
    await ready;
    await sql`insert into gl_campaigns (id, created_at, data) values (${c.id}, ${c.created_at}, ${JSON.stringify(c)}::jsonb)
              on conflict (id) do update set data = excluded.data`;
  },
  async processedAmong(ids) {
    if (!ids.length) return new Set<string>();
    const { sql, ready } = pg();
    await ready;
    const rows = (await sql`select message_id from gl_processed where message_id = any(${ids})`) as { message_id: string }[];
    return new Set(rows.map((r) => r.message_id));
  },
  async markProcessed(id) {
    const { sql, ready } = pg();
    await ready;
    const rows = await sql`insert into gl_processed (message_id) values (${id}) on conflict do nothing returning message_id`;
    return rows.length > 0;
  },
  async lock(name, seconds) {
    const { sql, ready } = pg();
    await ready;
    const until = new Date(Date.now() + seconds * 1000).toISOString();
    const rows = await sql`insert into gl_locks (name, until) values (${name}, ${until})
      on conflict (name) do update set until = excluded.until where gl_locks.until < now() returning name`;
    return rows.length > 0;
  },
  async unlock(name) {
    const { sql, ready } = pg();
    await ready;
    await sql`update gl_locks set until = now() - interval '1 second' where name = ${name}`;
  },
};

// ---------- File ----------
const dir = process.env.VERCEL ? "/tmp/glowleaf" : path.join(process.cwd(), ".data");
const file = path.join(dir, "store.json");
type FileData = { campaigns: Record<string, Campaign>; processed: Record<string, string>; locks: Record<string, number> };
const read = (): FileData => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { campaigns: {}, processed: {}, locks: {} };
  }
};
const write = (d: FileData) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(d, null, 2));
};

const fileStore: Store = {
  async list() {
    return Object.values(read().campaigns).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async get(id) {
    return read().campaigns[id] ?? null;
  },
  async save(c) {
    const d = read();
    d.campaigns[c.id] = c;
    write(d);
  },
  async processedAmong(ids) {
    const d = read();
    return new Set(ids.filter((i) => d.processed[i]));
  },
  async markProcessed(id) {
    const d = read();
    if (d.processed[id]) return false;
    d.processed[id] = new Date().toISOString();
    write(d);
    return true;
  },
  async lock(name, seconds) {
    const d = read();
    if ((d.locks[name] ?? 0) > Date.now()) return false;
    d.locks[name] = Date.now() + seconds * 1000;
    write(d);
    return true;
  },
  async unlock(name) {
    const d = read();
    delete d.locks[name];
    write(d);
  },
};

export const store: Store = config.databaseUrl ? pgStore : fileStore;

/** Run fn while holding the global work lock, so uploads, replies and ticks never overwrite each other. */
export class BusyError extends Error {}

/** Lock lives 55 s at most, so a run that Vercel kills at 60 s can never block the next one for long. */
export async function withLock<T>(fn: () => Promise<T>, waitMs = 20000): Promise<T> {
  const start = Date.now();
  while (!(await store.lock("work", 55))) {
    if (Date.now() - start > waitMs) throw new BusyError("System is busy processing; please retry in a few seconds.");
    await new Promise((r) => setTimeout(r, 400));
  }
  try {
    return await fn();
  } finally {
    await store.unlock("work");
  }
}
