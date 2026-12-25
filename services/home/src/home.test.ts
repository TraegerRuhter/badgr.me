import { createDecipheriv, createECDH, hkdfSync, randomBytes, verify, createPublicKey } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Alarms } from "./alarms.ts";
import { Boxes } from "./boxes.ts";
import { authorization, encrypt, isPushService, newIdentity, send, type Sent, type Subscription } from "./push.ts";
import { createServer } from "./server.ts";
import { Shelves } from "./shelves.ts";

const u = (s: string) => Buffer.from(s, "base64url");
const temp = () => mkdtemp(join(tmpdir(), "badgr-"));
const stops: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0)) await s();
});
const phone = () => {
  const me = createECDH("prime256v1");
  me.generateKeys();
  const auth = randomBytes(16);
  const sub: Subscription = { endpoint: `https://web.push.apple.com/${randomBytes(6).toString("hex")}`, keys: { p256dh: me.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } };
  const read = (b: Buffer): string => {
    const salt = b.subarray(0, 16);
    const from = b.subarray(21, 21 + b[20]);
    const h = (s: Buffer, k: Buffer, i: Buffer, n: number) => Buffer.from(hkdfSync("sha256", k, s, i, n));
    const ikm = h(auth, me.computeSecret(from), Buffer.concat([Buffer.from("WebPush: info\0"), me.getPublicKey(), from]), 32);
    const d = createDecipheriv("aes-128-gcm", h(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), h(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12));
    const body = b.subarray(21 + b[20]);
    d.setAuthTag(body.subarray(-16));
    const out = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]);
    expect(out.at(-1)).toBe(2);
    return out.subarray(0, -1).toString();
  };
  return { sub, read };
};

describe("web push", () => {
  it("matches the worked example in RFC 8291", () => {
    const sender = createECDH("prime256v1");
    sender.setPrivateKey(u("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
    const sub = { endpoint: "", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } };
    expect(encrypt(sub, Buffer.from("When I grow up, I want to be a watermelon"), u("DGv6ra1nlYgDCS1FRnbzlw"), sender).toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });
  it("can be read by the phone it was for", () => {
    const p = phone();
    expect(p.read(encrypt(p.sub, Buffer.from("trash — now 🦡")))).toBe("trash — now 🦡");
  });
  it("signs so the push service can check who is asking", () => {
    const id = newIdentity();
    const [, t] = /t=([^,]+), k=/.exec(authorization("https://web.push.apple.com/x", id, "mailto:a@b.c", 1_000_000)) as RegExpExecArray;
    const [h, c, s] = t.split(".");
    const pub = u(id.publicKey);
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, u(s))).toBe(true);
    expect(JSON.parse(u(c).toString())).toEqual({ aud: "https://web.push.apple.com", exp: 1000 + 43200, sub: "mailto:a@b.c" });
  });
  it("only ever calls the real push services", () => {
    for (const ok of ["https://web.push.apple.com/a", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) expect(isPushService(ok), ok).toBe(true);
    for (const no of ["http://web.push.apple.com/a", "https://192.168.1.1/", "https://web.push.apple.com.evil.test/", "https://web.push.apple.com:8443/", "https://a@web.push.apple.com/", "file:///etc/passwd", "", null, 7]) expect(isPushService(no), String(no)).toBe(false);
  });
  it("knows gone from busy", async () => {
    const say = (status: number) => send(phone().sub, "x", newIdentity(), "mailto:a@b.c", 60, (async () => new Response(null, { status })) as typeof fetch);
    expect(await Promise.all([201, 410, 404, 429, 503, 400].map(say))).toEqual(["ok", "gone", "gone", "retry", "retry", "refused"]);
  });
});

describe("parcels", () => {
  const box = (n: number) => Buffer.concat([Buffer.from("BDGR"), randomBytes(200 + n)]);
  it("holds one per shelf, for an hour, and only so many", () => {
    const s = new Shelves();
    expect(s.put("K7", box(1), 0)).toBe(true);
    expect(s.put("K7", box(2), 1)).toBe(false);
    expect(s.get("K7", 3_599_999)?.length).toBe(205);
    expect(s.get("K7", 3_600_000)).toBeNull();
    for (let i = 0; i < 8; i++) expect(s.put(`A${i}`, box(0), 4_000_000)).toBe(true);
    expect(s.put("B1", box(0), 4_000_001)).toBeNull();
    s.drop("A3");
    expect(s.put("B1", box(0), 4_000_002)).toBe(true);
  });
});

describe("alarms", () => {
  const T = Date.now() + 3_600_000;
  const make = async (dir: string, replies: Sent[] = []) => {
    const sent: string[] = [];
    const a = await new Alarms(dir, "mailto:a@b.c", async (_s, data) => {
      sent.push(data);
      return replies.shift() ?? "ok";
    }).open();
    stops.push(() => a.close());
    return { a, sent };
  };
  it("sends each one once, in its own time", async () => {
    const { a, sent } = await make(await temp());
    await a.set({ sub: phone().sub, alarms: [{ at: T + 60_000, data: "two" }, { at: T, data: "one" }] });
    await a.ring(T - 1);
    expect(sent).toEqual([]);
    await a.ring(T);
    await a.ring(T + 1);
    expect(sent).toEqual(["one"]);
    await a.ring(T + 60_000);
    expect(sent).toEqual(["one", "two"]);
    expect(a.waiting).toBe(0);
  });
  it("remembers everything across a restart, and keeps the same identity", async () => {
    const dir = await temp();
    const one = await make(dir);
    await one.a.set({ sub: phone().sub, alarms: [{ at: T, data: "x" }] });
    await one.a.close();
    const two = await make(dir);
    expect(two.a.publicKey).toBe(one.a.publicKey);
    await two.a.ring(T);
    expect(two.sent).toEqual(["x"]);
  });
  it("tries again when the line is down, and gives up when it's too late to matter", async () => {
    const { a, sent } = await make(await temp(), ["retry", "retry", "retry"]);
    await a.set({ sub: phone().sub, alarms: [{ at: T, data: "x" }, { at: T + 1, data: "y" }] });
    await a.ring(T);
    // A push service that's struggling isn't asked again at once, but five seconds on it is.
    await a.ring(T + 1);
    expect(sent).toEqual(["x"]);
    await a.ring(T + 5_000);
    expect(a.waiting).toBe(2);
    await a.ring(T + 11 * 60_000);
    expect(sent).toEqual(["x", "x", "y"]);
    expect(a.waiting).toBe(0);
  });
  it("one that's too long costs nobody else their alarm", async () => {
    const { a, sent } = await make(await temp());
    expect(await a.set({ sub: phone().sub, alarms: [{ at: T, data: "x".repeat(5_000) }, { at: T + 1, data: "pills" }] })).toBe(1);
    await a.ring(T + 1);
    expect(sent).toEqual(["pills"]);
  });
  it("a phone whose push service hangs doesn't hold up the others, or ring twice", async () => {
    const slow = phone().sub;
    const sent: string[] = [];
    let letGo: (s: Sent) => void = () => {};
    const a = await new Alarms(await temp(), "x", (s, data) => {
      sent.push(data);
      return s.endpoint === slow.endpoint ? new Promise((ok) => (letGo = ok)) : Promise.resolve("ok");
    }).open();
    stops.push(() => a.close());
    await a.set({ sub: slow, alarms: [{ at: T, data: "slow" }] });
    await a.set({ sub: phone().sub, alarms: [{ at: T + 1_000, data: "quick" }] });
    const first = a.ring(T);
    await a.ring(T + 1_000);
    expect(sent).toEqual(["slow", "quick"]);
    letGo("ok");
    await first;
    await a.ring(T + 2_000);
    expect(sent).toEqual(["slow", "quick"]);
    expect(a.waiting).toBe(0);
  });
  it("rings by itself, on time", async () => {
    const { a, sent } = await make(await temp());
    const at = Date.now() + 300;
    await a.set({ sub: phone().sub, alarms: [{ at, data: "now" }] });
    await new Promise((ok) => setTimeout(ok, 200));
    expect(sent).toEqual([]);
    await new Promise((ok) => setTimeout(ok, 250));
    expect(sent).toEqual(["now"]);
  });
  it("makes room for a new phone by forgetting the one that's been silent longest", async () => {
    const { a } = await make(await temp());
    for (let i = 0; i < 50; i++) await a.set({ sub: phone().sub, alarms: i ? [{ at: T, data: `${i}` }] : [] });
    await a.set({ sub: phone().sub, alarms: [{ at: T, data: "new" }] });
    expect(a.waiting).toBe(50);
    await expect(a.set({ sub: phone().sub, alarms: [] })).rejects.toThrow("too many");
  });
  it("forgets a phone that has gone, and only that one", async () => {
    const { a } = await make(await temp(), ["gone"]);
    await a.set({ sub: phone().sub, alarms: [{ at: T, data: "x" }] });
    await a.set({ sub: phone().sub, alarms: [{ at: T + 99, data: "y" }] });
    await a.ring(T);
    expect(a.waiting).toBe(1);
  });
  it("a new list replaces the old one", async () => {
    const { a, sent } = await make(await temp());
    const p = phone().sub;
    await a.set({ sub: p, alarms: [{ at: T, data: "old" }] });
    await a.set({ sub: p, alarms: [{ at: T, data: "new" }] });
    await a.ring(T);
    expect(sent).toEqual(["new"]);
  });
  it("won't quietly start over with a damaged file", async () => {
    const dir = await temp();
    await writeFile(join(dir, "alarms.json"), "{ half");
    await expect(new Alarms(dir, "x").open()).rejects.toThrow(/can't be read/);
  });
});

describe("over HTTP", () => {
  const id = "ab".repeat(16);
  const box = (n: number) => Buffer.concat([Buffer.from("BDGR"), Buffer.alloc(200, n)]);
  const start = async (more: { key?: string; origins?: string[] } = {}) => {
    const dir = await temp();
    const alarms = await new Alarms(dir, "mailto:a@b.c", async () => "ok").open();
    const srv = createServer({ boxes: new Boxes(dir), alarms, ...more });
    await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
    stops.push(() => alarms.close(), () => new Promise((ok) => srv.close(ok)));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    return { dir, call: (path: string, init?: RequestInit) => fetch(base + path, init) };
  };
  it("hands one over once, and takes nothing that isn't sealed", async () => {
    const { call } = await start();
    const b = Buffer.concat([Buffer.from("BDGR"), randomBytes(200)]);
    expect((await call("/move/K7", { method: "PUT", body: "hello there" })).status).toBe(415);
    expect((await call("/move/k7", { method: "PUT", body: b })).status).toBe(404);
    expect((await call("/move/K7", { method: "PUT", body: b })).status).toBe(201);
    expect((await call("/move/K7", { method: "PUT", body: b })).status).toBe(409);
    expect((await call("/move/K7", { method: "HEAD" })).status).toBe(200);
    expect(Buffer.from(await (await call("/move/K7")).arrayBuffer()).equals(b)).toBe(true);
    expect((await call("/move/K7", { method: "DELETE" })).status).toBe(200);
    expect((await call("/move/K7")).status).toBe(404);
    expect((await call("/move/K7", { method: "POST" })).status).toBe(405);
  });
  it("stores a box, and won't let a stale one replace it", async () => {
    const { call, dir } = await start();
    const put = (n: number, h: Record<string, string>) => call(`/${id}/current`, { method: "PUT", body: box(n), headers: h });
    expect((await call(`/${id}/current`)).status).toBe(404);
    expect((await put(1, {})).status).toBe(428);
    const made = await put(1, { "if-none-match": "*" });
    expect(made.status).toBe(201);
    expect((await put(2, { "if-none-match": "*" })).status).toBe(412);
    const etag = made.headers.get("etag") as string;
    expect((await put(2, { "if-match": etag })).status).toBe(200);
    expect((await put(3, { "if-match": etag })).status).toBe(412);
    const got = await call(`/${id}/current`);
    expect(Buffer.from(await got.arrayBuffer()).equals(box(2))).toBe(true);
    expect(await readdir(join(dir, "vaults", id, "history"))).toHaveLength(1);
    expect(((await (await call("/hello")).json()) as { vaults: unknown }).vaults).toMatchObject([{ id, bytes: 204 }]);
  });
  it("lets exactly one of ten at once win", async () => {
    const { call } = await start();
    const all = await Promise.all(Array.from({ length: 10 }, (_, n) => call(`/${id}/current`, { method: "PUT", body: box(n), headers: { "if-none-match": "*" } })));
    expect(all.filter((r) => r.status === 201)).toHaveLength(1);
    expect(all.filter((r) => r.status === 412)).toHaveLength(9);
  });
  it("wants the password when there is one", async () => {
    const { call } = await start({ key: "sesame" });
    expect((await call("/hello")).status).toBe(401);
    expect((await call("/hello", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await call("/hello", { headers: { authorization: "Bearer sesame" } })).status).toBe(200);
    expect((await call("/healthz")).status).toBe(200);
  });
  it("turns away other sites, odd paths, and things that aren't boxes", async () => {
    const { call, dir } = await start({ origins: ["https://ok.test"] });
    const h = { "if-none-match": "*" };
    expect((await call(`/${id}/current`, { method: "PUT", body: box(1), headers: { ...h, "sec-fetch-site": "cross-site", origin: "https://evil.test" } })).status).toBe(403);
    expect((await call(`/${id}/current`, { method: "PUT", body: "hello there", headers: h })).status).toBe(415);
    for (const p of ["/..%2f..%2fetc/current", "/ABCD/current", "/", `/${id}/history`]) expect((await call(p)).status, p).toBe(404);
    expect((await call("/push", { method: "PUT", body: "{" })).status).toBe(400);
    expect((await call("/push", { method: "PUT", body: JSON.stringify({ sub: { endpoint: "https://127.0.0.1/", keys: { p256dh: "a", auth: "b" } }, alarms: [] }) })).status).toBe(400);
    const pre = await call(`/${id}/current`, { method: "OPTIONS", headers: { origin: "https://ok.test" } });
    expect(pre.headers.get("access-control-allow-origin")).toBe("https://ok.test");
    expect((await call("/hello", { headers: { origin: "https://evil.test" } })).headers.get("access-control-allow-origin")).toBeNull();
    expect((await readdir(dir)).sort()).toEqual(["alarms.json"]);
    expect((JSON.parse(await readFile(join(dir, "alarms.json"), "utf8")) as { devices: object }).devices).toEqual({});
  });
  it("takes a phone's alarms and lets it leave", async () => {
    const { call } = await start();
    const { sub } = phone();
    const r = await call("/push", { method: "PUT", body: JSON.stringify({ sub, alarms: [{ at: Date.now() + 9e6, data: "sealed" }, { at: 5, data: "long gone" }] }) });
    expect(await r.json()).toEqual({ held: 1 });
    expect((await call("/push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) })).status).toBe(200);
  });
});
