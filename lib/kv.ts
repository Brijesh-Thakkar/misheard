// Tiny KV facade: Upstash Redis when configured, otherwise an in-process map
// (fine for local dev; not durable across serverless instances).
import { Redis } from "@upstash/redis";

type Mem = { str: Map<string, { v: string; exp: number }>; hash: Map<string, Map<string, number>> };
const g = globalThis as unknown as { __misheardMem?: Mem; __misheardRedis?: Redis | null };

function redis(): Redis | null {
  if (g.__misheardRedis !== undefined) return g.__misheardRedis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  g.__misheardRedis = url && token ? new Redis({ url, token }) : null;
  return g.__misheardRedis;
}

function mem(): Mem {
  return (g.__misheardMem ??= { str: new Map(), hash: new Map() });
}

export const kvIsDurable = () => redis() !== null;

export async function kvGet<T>(key: string): Promise<T | null> {
  const r = redis();
  if (r) return (await r.get<T>(key)) ?? null;
  const e = mem().str.get(key);
  if (!e || (e.exp && e.exp < Date.now())) return null;
  return JSON.parse(e.v) as T;
}

export async function kvSet(key: string, value: unknown, ttlSec?: number): Promise<void> {
  const r = redis();
  if (r) {
    await (ttlSec ? r.set(key, value, { ex: ttlSec }) : r.set(key, value));
    return;
  }
  mem().str.set(key, { v: JSON.stringify(value), exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 });
}

/** SET key NX with TTL. Returns true if the key was set (i.e. it didn't exist). */
export async function kvSetNx(key: string, ttlSec: number): Promise<boolean> {
  const r = redis();
  if (r) return (await r.set(key, 1, { nx: true, ex: ttlSec })) === "OK";
  const m = mem().str;
  const e = m.get(key);
  if (e && (!e.exp || e.exp > Date.now())) return false;
  m.set(key, { v: "1", exp: Date.now() + ttlSec * 1000 });
  return true;
}

export async function kvIncr(key: string, by = 1, ttlSec?: number): Promise<number> {
  const r = redis();
  if (r) {
    const p = r.pipeline();
    p.incrby(key, by);
    if (ttlSec) p.expire(key, ttlSec);
    const [n] = (await p.exec()) as [number, ...unknown[]];
    return n;
  }
  const m = mem().str;
  const e = m.get(key);
  const live = e && (!e.exp || e.exp > Date.now());
  const n = (live ? Number(JSON.parse(e!.v)) : 0) + by;
  m.set(key, { v: JSON.stringify(n), exp: live ? e!.exp : ttlSec ? Date.now() + ttlSec * 1000 : 0 });
  return n;
}

export async function kvHincr(key: string, fields: Record<string, number>, ttlSec?: number): Promise<void> {
  const entries = Object.entries(fields).filter(([, v]) => v !== 0 && Number.isFinite(v));
  if (!entries.length) return;
  const r = redis();
  if (r) {
    const p = r.pipeline();
    for (const [f, v] of entries) p.hincrby(key, f, Math.round(v));
    if (ttlSec) p.expire(key, ttlSec);
    await p.exec();
    return;
  }
  const h = mem().hash.get(key) ?? new Map<string, number>();
  for (const [f, v] of entries) h.set(f, (h.get(f) ?? 0) + Math.round(v));
  mem().hash.set(key, h);
}

export async function kvHgetall(key: string): Promise<Record<string, number>> {
  const r = redis();
  if (r) {
    const h = (await r.hgetall<Record<string, string | number>>(key)) ?? {};
    return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Number(v)]));
  }
  return Object.fromEntries(mem().hash.get(key) ?? []);
}
