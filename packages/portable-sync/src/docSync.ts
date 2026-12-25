import { type Doc, cleanDoc, fromTasks, isDoc, mergeDocs, shareable } from "@alarmed/core";
import {
  type Aead,
  type AsyncRandomSource,
  type VaultRecord,
  armor,
  dearmor,
  decodeHeader,
  openTextWith,
  parseNdjson,
  sealTextWith,
  toVaultRecord,
  webCryptoRandomAsync,
} from "@alarmed/crypto";

import { assertNotRollback } from "./rollback";
import type { SeqStore } from "./store";

/**
 * badgr.me 2's payload: everything, not just tasks. A first line that no task
 * list can start with, then the document. Snapshots written by badgr.me 1 are
 * still read, and come out as a document.
 */
const MARK = '{"badgr":2}\n';

export function encodeDoc(doc: Doc): string {
  return MARK + JSON.stringify(doc);
}

export function decodeDoc(text: string, now: number): Doc {
  if (!text.startsWith(MARK)) return fromTasks(parseNdjson(text), null, now);
  const parsed: unknown = JSON.parse(text.slice(MARK.length));
  if (!isDoc(parsed)) throw new Error("The vault opened, but what’s inside isn’t a badgr.me document");
  return cleanDoc(parsed, now);
}

export interface DocSyncContext {
  /** Read afresh each time: joining in a passphrase change swaps it. */
  readonly record: VaultRecord;
  readonly aead: Aead;
  readonly seq: SeqStore;
  /** The passphrase was changed on this device and nobody else knows yet. */
  readonly rotated?: () => boolean;
  /** Another device changed the passphrase: remember the new lock, or we'd write the old one back. */
  readonly adopt?: (record: VaultRecord) => Promise<void>;
  /** The box out there now has our lock on it. */
  readonly settled?: () => void;
  readonly random?: AsyncRandomSource;
  /** The document as it is right now. Read again after every wait: people keep typing. */
  readonly read: () => Doc;
  /** Take in what another device had. Must merge, never replace. */
  readonly merge: (incoming: Doc) => void;
  readonly withSettings: boolean;
  readonly now?: () => number;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

async function sealNext(ctx: DocSyncContext, above: bigint): Promise<{ blob: Uint8Array; seq: bigint }> {
  const seen = await ctx.seq.getSeqSeen();
  const seq = (seen > above ? seen : above) + 1n;
  const text = encodeDoc(shareable(ctx.read(), ctx.withSettings));
  const blob = await sealTextWith(ctx.record, ctx.aead, text, seq, ctx.random ?? webCryptoRandomAsync);
  return { blob, seq };
}

/** Opens and merges one blob. Rollback check, then authenticate, then merge: see `rollback.ts`. */
async function takeIn(ctx: DocSyncContext, blob: Uint8Array): Promise<{ seq: bigint; incoming: Doc; newLock: boolean }> {
  const header = decodeHeader(blob);
  if (!sameBytes(header.vaultId, ctx.record.vaultId)) {
    throw new Error("That snapshot belongs to a different vault, not the one on this device");
  }
  const seen = await ctx.seq.getSeqSeen();
  assertNotRollback(seen, header.seq);
  const { text, seq } = await openTextWith(ctx.aead, blob);
  assertNotRollback(seen, seq);
  const incoming = decodeDoc(text, (ctx.now ?? Date.now)());
  ctx.merge(incoming);
  if (seq > seen) await ctx.seq.setSeqSeen(seq);
  // Opened, so the header is genuine: only someone holding the data key could have sealed it.
  const newLock = !sameBytes(header.wrappedDataKey, ctx.record.wrappedDataKey);
  if (newLock && !ctx.rotated?.()) await ctx.adopt?.(toVaultRecord(header));
  return { seq, incoming, newLock };
}

/* ------------------------------------------------------------ by file */

export async function exportDoc(ctx: DocSyncContext): Promise<{ text: string; seq: bigint }> {
  const { blob, seq } = await sealNext(ctx, 0n);
  // Saved before anyone sees the file: a cancelled share wastes a number, a crash must not reuse one.
  await ctx.seq.setSeqSeen(seq);
  return { text: armor(blob), seq };
}

export async function importDoc(ctx: DocSyncContext, text: string): Promise<{ seq: bigint }> {
  return { seq: (await takeIn(ctx, dearmor(text))).seq };
}

/* ---------------------------------------------------------- by address */

/** The storage contract (build plan §5). S3, R2, MinIO, WebDAV and `services/home` all satisfy it. */
export interface BlobStore {
  get(): Promise<{ blob: Uint8Array; etag: string } | null>;
  /** `etag` null = only if nothing is there yet. False when someone else got in first. */
  put(blob: Uint8Array, etag: string | null): Promise<boolean>;
}

export class SyncHttpError extends Error {
  readonly name = "SyncHttpError";
  readonly status: number;
  constructor(status: number, doing: string) {
    super(
      status === 401 || status === 403
        ? "The server turned us away. Check the sync password."
        : status === 0
          ? "Couldn't reach the server."
          : `The server answered ${status} while ${doing}.`
    );
    this.status = status;
  }
}

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

/** `key` is a bearer token, or `name:password` for WebDAV. */
export function httpBlobStore(base: string, vaultId: Uint8Array, key: string, fetcher: typeof fetch = fetch, timeoutMs = 20_000): BlobStore {
  const url = `${base.replace(/\/+$/, "")}/${hex(vaultId)}/current`;
  const auth: Record<string, string> = !key ? {} : { authorization: key.includes(":") ? `Basic ${btoa(unescape(encodeURIComponent(key)))}` : `Bearer ${key}` };
  const call = async (init: RequestInit): Promise<Response> => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      return await fetcher(url, { ...init, signal: stop.signal, cache: "no-store" });
    } catch {
      throw new SyncHttpError(0, "connecting");
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    async get() {
      const res = await call({ headers: auth });
      if (res.status === 404) return null;
      if (!res.ok) throw new SyncHttpError(res.status, "reading");
      const etag = res.headers.get("etag");
      if (!etag) throw new Error("That server doesn’t send ETags, so two devices could overwrite each other. Not using it.");
      return { blob: new Uint8Array(await res.arrayBuffer()), etag };
    },
    async put(blob, etag) {
      const res = await call({
        method: "PUT",
        headers: { ...auth, "content-type": "application/octet-stream", ...(etag ? { "if-match": etag } : { "if-none-match": "*" }) },
        body: blob as unknown as BodyInit,
      });
      if (res.status === 412 || res.status === 409) return false;
      if (!res.ok) throw new SyncHttpError(res.status, "saving");
      return true;
    },
  };
}

export type SyncOutcome = "up to date" | "sent" | "received" | "both ways";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One full cycle (build plan §4.2), retried when another device writes at the same moment. */
export async function syncDoc(ctx: DocSyncContext, store: BlobStore, pause: (ms: number) => Promise<void> = wait): Promise<SyncOutcome> {
  let received = false;
  for (let attempt = 0; attempt < 6; attempt++) {
    const remote = await store.get();
    let above = 0n;
    if (remote) {
      const mine = shareable(ctx.read(), ctx.withSettings);
      const { seq, incoming, newLock } = await takeIn(ctx, remote.blob);
      const relock = newLock && !!ctx.rotated?.();
      above = seq;
      const theirs = shareable(incoming, ctx.withSettings);
      received ||= mergeDocs(mine, theirs) !== mine;
      // Anything they don't have already? `mergeDocs` hands back the same object when nothing is new.
      if (!relock && mergeDocs(theirs, shareable(ctx.read(), ctx.withSettings)) === theirs) return received ? "received" : "up to date";
    }
    const { blob, seq } = await sealNext(ctx, above);
    if (await store.put(blob, remote?.etag ?? null)) {
      await ctx.seq.setSeqSeen(seq);
      ctx.settled?.();
      return received ? "both ways" : "sent";
    }
    await pause(150 * 2 ** attempt + Math.random() * 200);
  }
  throw new Error("Other devices kept saving at the same moment. It’ll try again shortly.");
}

