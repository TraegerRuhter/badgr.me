import { describe, expect, it } from "vitest";
import { type Doc, change, edit, emptyDoc, mergeDocs, newReminder, put, remove } from "@alarmed/core";
import { armor, changePassphrase, createVault, importDataKey, nobleAead, sealWith, toVaultRecord, unlockVault, webCryptoAead } from "@alarmed/crypto";
import { TEST_KDF, makeTask } from "../../crypto/src/testing";
import { type BlobStore, type DocSyncContext, decodeDoc, encodeDoc, exportDoc, httpBlobStore, importDoc, syncDoc } from "./docSync";
import { RollbackRejectedError } from "./rollback";

const T = Date.UTC(2026, 11, 14, 16);
const vault = createVault("correct horse", { kdf: TEST_KDF });

async function device(kind: "phone" | "browser", start: Doc = emptyDoc(T)) {
  let doc = start;
  let seen = 0n;
  const aead = kind === "phone" ? nobleAead(vault.dataKey) : webCryptoAead(crypto.subtle as never, await importDataKey(crypto.subtle as never, vault.dataKey));
  const ctx: DocSyncContext = {
    record: toVaultRecord(vault), aead, withSettings: true, now: () => T,
    seq: { getSeqSeen: async () => seen, setSeqSeen: async (n) => { seen = n; } },
    read: () => doc,
    merge: (d) => { doc = mergeDocs(doc, d); },
  };
  return { ctx, get doc() { return doc; }, set: (f: (d: Doc) => Doc) => { doc = f(doc); }, titles: () => doc.reminders.filter((r) => !r.deletedAt).map((r) => r.title).sort(), forget: () => { seen = 0n; } };
}

function shelf(): BlobStore & { blob: Uint8Array | null; puts: number; beforePut?: () => Promise<void> } {
  let version = 0;
  const s = {
    blob: null as Uint8Array | null, puts: 0, beforePut: undefined as undefined | (() => Promise<void>),
    get: async () => (s.blob ? { blob: s.blob, etag: `"${version}"` } : null),
    put: async (b: Uint8Array, etag: string | null) => {
      const hook = s.beforePut;
      s.beforePut = undefined;
      await hook?.();
      if (etag === null ? s.blob !== null : etag !== `"${version}"`) return false;
      s.blob = b;
      s.puts++;
      version++;
      return true;
    },
  };
  return s;
}
const add = (title: string, t = T) => (d: Doc) => put(d, "reminders", newReminder(t, { title }), t);
const now = async () => {};

describe("syncing by address", () => {
  it("phone and browser trade everything, deletes and settings too", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("from phone"));
    b.set(add("from browser"));
    b.set((d) => ({ ...d, settings: change(d.settings, "nag.every", 20, new Date(T).toISOString()) }));
    expect(await syncDoc(a.ctx, s, now)).toBe("sent");
    expect(await syncDoc(b.ctx, s, now)).toBe("both ways");
    expect(await syncDoc(a.ctx, s, now)).toBe("received");
    expect(a.titles()).toEqual(["from browser", "from phone"]);
    expect(a.doc.settings.values).toEqual({ "nag.every": 20 });
    a.set((d) => remove(d, "reminders", d.reminders[0].id, T + 5000));
    await syncDoc(a.ctx, s, now);
    await syncDoc(b.ctx, s, now);
    expect(b.titles()).toEqual(a.titles());
    expect(b.titles()).toHaveLength(1);
  });
  it("goes quiet once everyone agrees", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("x"));
    for (let i = 0; i < 3; i++) for (const d of [a, b]) await syncDoc(d.ctx, s, now);
    const puts = s.puts;
    for (let i = 0; i < 5; i++) for (const d of [a, b]) expect(await syncDoc(d.ctx, s, now)).toBe("up to date");
    expect(s.puts).toBe(puts);
  });
  it("two saving at once lose nothing", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("a1"));
    await syncDoc(a.ctx, s, now);
    await syncDoc(b.ctx, s, now);
    a.set(add("a2", T + 1));
    b.set(add("b2", T + 2));
    s.beforePut = async () => { await syncDoc(b.ctx, s, now); };
    await syncDoc(a.ctx, s, now);
    await syncDoc(b.ctx, s, now);
    expect(a.titles()).toEqual(["a1", "a2", "b2"]);
    expect(b.titles()).toEqual(["a1", "a2", "b2"]);
  });
  it("keeps what you typed while it was talking", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("one"));
    await syncDoc(a.ctx, s, now);
    s.beforePut = async () => { b.set(add("typed meanwhile", T + 9)); };
    b.set(add("two"));
    await syncDoc(b.ctx, s, now);
    expect(b.titles()).toContain("typed meanwhile");
    await syncDoc(b.ctx, s, now);
    await syncDoc(a.ctx, s, now);
    expect(a.titles()).toEqual(["one", "two", "typed meanwhile"]);
  });
  it("refuses an old copy served back to it, and changes nothing", async () => {
    const [a, s] = [await device("phone"), shelf()];
    a.set(add("one"));
    await syncDoc(a.ctx, s, now);
    const old = s.blob;
    a.set((d) => edit(d, "reminders", d.reminders[0].id, (r) => ({ ...r, title: "newer" }), T + 9));
    await syncDoc(a.ctx, s, now);
    s.blob = old;
    await expect(syncDoc(a.ctx, s, now)).rejects.toBeInstanceOf(RollbackRejectedError);
    expect(a.titles()).toEqual(["newer"]);
  });
  it("refuses anything altered by a single bit", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("one"));
    await syncDoc(a.ctx, s, now);
    s.blob = s.blob!.slice();
    s.blob[s.blob.length - 20] ^= 1;
    await expect(syncDoc(b.ctx, s, now)).rejects.toThrow(/authentication/);
    expect(b.titles()).toEqual([]);
  });
});

describe("a new passphrase", () => {
  it("reaches the server at once, and no other device puts the old one back", async () => {
    const [a, b, s] = [await device("phone"), await device("browser"), shelf()];
    a.set(add("x"));
    for (const d of [a, b, a]) await syncDoc(d.ctx, s, now);
    const next = toVaultRecord(changePassphrase(vault, "battery staple"));
    let waiting = true;
    const changed: DocSyncContext = { ...a.ctx, record: next, rotated: () => waiting, settled: () => { waiting = false; } };
    expect(await syncDoc(changed, s, now)).toBe("sent");
    expect(waiting).toBe(false);
    expect(await syncDoc(changed, s, now)).toBe("up to date");

    const theirs: DocSyncContext = { ...b.ctx, adopt: async (r) => { (theirs as { record: typeof r }).record = r; } };
    await syncDoc(theirs, s, now);
    b.set(add("from the other one", T + 9000));
    expect(await syncDoc(theirs, s, now)).toBe("sent");
    expect(() => unlockVault("correct horse", s.blob as Uint8Array)).toThrow();
    expect(unlockVault("battery staple", s.blob as Uint8Array).dataKey).toEqual(vault.dataKey);
  });
});

describe("by file", () => {
  it("round-trips", async () => {
    const [a, b] = [await device("phone"), await device("browser")];
    a.set(add("carried by hand"));
    const { text } = await exportDoc(a.ctx);
    expect(text).not.toContain("carried");
    await importDoc(b.ctx, text);
    expect(b.titles()).toEqual(["carried by hand"]);
  });
  it("still opens a badgr.me 1 snapshot", async () => {
    const b = await device("browser");
    const old = await sealWith(toVaultRecord(vault), nobleAead(vault.dataKey), [makeTask({ title: "from badgr.me 1" })], 3n);
    await importDoc(b.ctx, armor(old));
    expect(b.titles()).toEqual(["from badgr.me 1"]);
  });
  it("says so when the contents aren't a document", () => {
    expect(() => decodeDoc('{"badgr":2}\n{"nope":1}', T)).toThrow(/isn’t a badgr.me document/);
    expect(decodeDoc(encodeDoc(emptyDoc(T)), T)).toEqual(emptyDoc(T));
  });
});

describe("talking HTTP", () => {
  const reply = (status: number, headers: Record<string, string> = {}, body: BodyInit | null = null) => new Response(body, { status, headers });
  const recorder = (...answers: Response[]) => {
    const calls: { url: string; init: RequestInit }[] = [];
    return { calls, fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return answers.shift()!; }) as unknown as typeof fetch };
  };
  const id = new Uint8Array(16).fill(0xab);
  it("asks for the right thing, with the right conditions", async () => {
    const r = recorder(reply(404), reply(201), reply(412), reply(200, { etag: '"7"' }, new Uint8Array([1])));
    const s = httpBlobStore("https://x.test/v/", id, "tok", r.fetch);
    expect(await s.get()).toBeNull();
    expect(await s.put(new Uint8Array(1), null)).toBe(true);
    expect(await s.put(new Uint8Array(1), '"6"')).toBe(false);
    expect((await s.get())!.etag).toBe('"7"');
    expect(r.calls[0].url).toBe(`https://x.test/v/${"ab".repeat(16)}/current`);
    expect(r.calls[1].init.headers).toMatchObject({ "if-none-match": "*", authorization: "Bearer tok" });
    expect(r.calls[2].init.headers).toMatchObject({ "if-match": '"6"' });
  });
  it("speaks WebDAV's kind of password", async () => {
    const r = recorder(reply(404));
    await httpBlobStore("https://x.test", id, "me:pässword", r.fetch).get();
    expect((r.calls[0].init.headers as Record<string, string>).authorization).toMatch(/^Basic /);
  });
  it("won't use a server that can't tell versions apart, and explains a refusal", async () => {
    await expect(httpBlobStore("https://x.test", id, "", recorder(reply(200)).fetch).get()).rejects.toThrow(/ETag/);
    await expect(httpBlobStore("https://x.test", id, "", recorder(reply(401)).fetch).get()).rejects.toThrow(/sync password/);
    await expect(httpBlobStore("https://x.test", id, "", (async () => { throw new TypeError("down"); }) as never).get()).rejects.toThrow(/reach/);
  });
});
