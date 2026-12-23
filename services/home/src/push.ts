/** Web Push from scratch: RFC 8291 encryption and RFC 8292 identification, on nothing but node:crypto. */
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type ECDH } from "node:crypto";

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface Identity {
  /** Uncompressed P-256 point, base64url. The page needs it to subscribe. */
  publicKey: string;
  /** The private number, base64url. */
  privateKey: string;
}

const b64 = (b: Buffer | Uint8Array): string => Buffer.from(b).toString("base64url");
const raw = (s: string): Buffer => Buffer.from(s, "base64url");
const hkdf = (salt: Buffer, ikm: Buffer, info: Buffer, length: number): Buffer => Buffer.from(hkdfSync("sha256", ikm, salt, info, length));

export function newIdentity(): Identity {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = privateKey.export({ format: "jwk" });
  return { publicKey: b64(Buffer.concat([Buffer.from([4]), raw(jwk.x as string), raw(jwk.y as string)])), privateKey: jwk.d as string };
}

/** One record, one message. The last two arguments are only for checking against the RFC's own example. */
export function encrypt(sub: Subscription, text: Buffer, salt: Buffer = randomBytes(16), sender?: ECDH): Buffer {
  const theirs = raw(sub.keys.p256dh);
  const auth = raw(sub.keys.auth);
  if (theirs.length !== 65 || theirs[0] !== 4 || auth.length !== 16) throw new Error("That isn't a push subscription");
  const me = sender ?? createECDH("prime256v1");
  if (!sender) me.generateKeys();
  const mine = me.getPublicKey();
  const ikm = hkdf(auth, me.computeSecret(theirs), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]), 32);
  const key = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const c = createCipheriv("aes-128-gcm", key, nonce);
  const body = Buffer.concat([c.update(text), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(4096, 16);
  head[20] = mine.length;
  return Buffer.concat([head, mine, body]);
}

export function authorization(endpoint: string, id: Identity, contact: string, now: number): string {
  const pub = raw(id.publicKey);
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: id.privateKey, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) } });
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const claim = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  return `vapid t=${claim}.${b64(sign("sha256", Buffer.from(claim), { key, dsaEncoding: "ieee-p1363" }))}, k=${id.publicKey}`;
}

/** Only the real push services. Otherwise anyone who can reach this could make it fetch things for them. */
const SERVICES = [/^web\.push\.apple\.com$/, /^[\w-]+\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^(?:[\w-]+\.)*push\.services\.mozilla\.com$/, /^[\w-]+\.notify\.windows\.com$/];
export function isPushService(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2_000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && SERVICES.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

export type Sent = "ok" | "gone" | "retry" | "refused";
export async function send(sub: Subscription, data: string, id: Identity, contact: string, ttl: number, fetcher: typeof fetch = fetch): Promise<Sent> {
  let r: Response;
  try {
    r = await fetcher(sub.endpoint, {
      method: "POST",
      headers: { authorization: authorization(sub.endpoint, id, contact, Date.now()), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(ttl), urgency: "high" },
      body: new Uint8Array(encrypt(sub, Buffer.from(data))),
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
  } catch {
    return "retry";
  }
  await r.body?.cancel().catch(() => {});
  if (r.ok) return "ok";
  if (r.status === 404 || r.status === 410) return "gone";
  return r.status === 429 || r.status >= 500 ? "retry" : "refused";
}
