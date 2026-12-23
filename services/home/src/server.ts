import { timingSafeEqual, createHash } from "node:crypto";
import { createServer as http, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Alarms } from "./alarms.ts";
import { VAULT, type Boxes } from "./boxes.ts";
import { SHELF, Shelves } from "./shelves.ts";

export interface Options {
  boxes: Boxes;
  alarms: Alarms;
  /** When set, every request has to know it. */
  key?: string;
  /** Pages from elsewhere that may talk to this. Everyone else's browser refuses for us. */
  origins?: readonly string[];
}
const MOST_BOX = 16 * 1024 * 1024;
const MOST_JSON = 2 * 1024 * 1024;
const MOST_PARCEL = 4 * 1024 * 1024;
const MAGIC = Buffer.from("BDGR");

class Refuse extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function body(req: IncomingMessage, most: number): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (c: Buffer) => {
      n += c.length;
      if (n > most) {
        req.pause();
        no(new Refuse(413, "too big"));
      } else parts.push(c);
    });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", no);
  });
}
const digest = (s: string) => createHash("sha256").update(s).digest();
/** Compared as hashes, so neither the length nor the first wrong letter shows in the timing. */
const allowed = (req: IncomingMessage, key?: string): boolean => !key || timingSafeEqual(digest(req.headers.authorization ?? ""), digest(`Bearer ${key}`));

export function createServer({ boxes, alarms, key, origins = [] }: Options): Server {
  const shelves = new Shelves();
  const answer = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const json = (status: number, v: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v));
    const path = (req.url ?? "/").split("?")[0];
    const origin = req.headers.origin;
    if (origin && origins.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-expose-headers", "etag");
      res.setHeader("vary", "origin");
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-methods": "GET, PUT, DELETE", "access-control-allow-headers": "authorization, content-type, if-match, if-none-match", "access-control-max-age": "600" }).end();
        return;
      }
    }
    // A form on some other site can send a request without asking first. It can't fake this header.
    const site = req.headers["sec-fetch-site"];
    if (req.method !== "GET" && site && site !== "same-origin" && site !== "none" && !(origin && origins.includes(origin))) throw new Refuse(403, "not from there");
    if (path === "/healthz") return void json(200, { ok: true });
    if (!allowed(req, key)) throw new Refuse(401, "wrong password");
    res.setHeader("cache-control", "no-store");

    if (path === "/hello" && req.method === "GET") return void json(200, { badgr: 2, push: alarms.publicKey, vaults: await boxes.list() });

    if (path === "/push") {
      let b: unknown;
      try {
        b = JSON.parse((await body(req, MOST_JSON)).toString("utf8"));
      } catch (e) {
        throw e instanceof Refuse ? e : new Refuse(400, "not JSON");
      }
      try {
        if (req.method === "PUT") return void json(200, { held: await alarms.set(b) });
        if (req.method === "DELETE" && typeof (b as { endpoint?: unknown })?.endpoint === "string") {
          await alarms.drop((b as { endpoint: string }).endpoint);
          return void json(200, { held: 0 });
        }
      } catch (e) {
        throw new Refuse(400, (e as Error).message);
      }
      throw new Refuse(405, "PUT or DELETE");
    }

    const m = /^\/([^/]+)\/current$/.exec(path);
    if (m && VAULT.test(m[1])) {
      if (req.method === "GET" || req.method === "HEAD") {
        const got = await boxes.get(m[1]);
        if (!got) throw new Refuse(404, "nothing there yet");
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": got.blob.length, etag: got.etag }).end(req.method === "HEAD" ? undefined : got.blob);
        return;
      }
      if (req.method === "PUT") {
        const match = req.headers["if-match"];
        const none = req.headers["if-none-match"];
        if (!match && none !== "*") throw new Refuse(428, "say which version you saw");
        const blob = await body(req, MOST_BOX);
        if (blob.length < 124 || !blob.subarray(0, 4).equals(MAGIC)) throw new Refuse(415, "not a sealed box");
        const put = await boxes.put(m[1], blob, match ? { match } : { none: true });
        if (!put) throw new Refuse(412, "someone got there first");
        res.writeHead(put.made ? 201 : 200, { etag: put.etag }).end();
        return;
      }
      throw new Refuse(405, "GET or PUT");
    }
    const p = /^\/move\/([^/]+)$/.exec(path);
    if (p && SHELF.test(p[1])) {
      if (req.method === "PUT") {
        const blob = await body(req, MOST_PARCEL);
        if (blob.length < 124 || !blob.subarray(0, 4).equals(MAGIC)) throw new Refuse(415, "not a sealed box");
        const put = shelves.put(p[1], blob);
        if (!put) throw new Refuse(put === null ? 503 : 409, put === null ? "too many waiting" : "that shelf is taken");
        return void json(201, { ok: true });
      }
      if (req.method === "DELETE") {
        shelves.drop(p[1]);
        return void json(200, { ok: true });
      }
      if (req.method !== "GET" && req.method !== "HEAD") throw new Refuse(405, "GET, PUT or DELETE");
      const blob = shelves.get(p[1]);
      if (!blob) throw new Refuse(404, "nothing there");
      res.writeHead(200, { "content-type": "application/octet-stream", "content-length": blob.length }).end(req.method === "HEAD" ? undefined : blob);
      return;
    }
    throw new Refuse(404, "no such thing");
  };

  const srv = http((req, res) => {
    answer(req, res).catch((e: unknown) => {
      const status = e instanceof Refuse ? e.status : 500;
      if (status === 500) console.error(req.method, (req.url ?? "").split("?")[0], (e as Error).message);
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { "content-type": "application/json", connection: status === 413 ? "close" : "keep-alive" }).end(JSON.stringify({ error: status === 500 ? "something broke" : (e as Error).message }));
      return undefined;
    });
  });
  srv.requestTimeout = 60_000;
  srv.headersTimeout = 15_000;
  return srv;
}
