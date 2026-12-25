import { createHash, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";

import { generateEscalatedLine, type LlmClient } from "./copyClient.js";

const requestSchema = z.object({
  title: z.string().min(1),
  notes: z.string().nullable().optional(),
  level: z.number().int().nonnegative(),
});

export interface ServerOptions {
  llmClient: LlmClient;
  model?: string;
  /** When set, requests must send a matching `Authorization: Bearer <secret>` header. */
  sharedSecret?: string | null;
  /** Web pages elsewhere that may call this. The phone app doesn't need to be listed. */
  origins?: readonly string[];
}

// One short nag-copy request is well under a KB; cap generously and reject
// anything larger so a malicious or buggy client can't exhaust memory.
const MAX_BODY_BYTES = 16 * 1024;

class BodyTooLargeError extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let bytes = 0;
    req.on("data", (chunk: Buffer | string) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_BODY_BYTES) {
        // Stop buffering and let the caller send a 413. Pause rather than
        // destroy so the response still reaches the client cleanly.
        req.pause();
        reject(new BodyTooLargeError());
        return;
      }
      // Joined at the end, not one by one: a letter can be cut in half between two pieces.
      parts.push(Buffer.from(chunk));
    });
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function isAuthorized(req: IncomingMessage, sharedSecret?: string | null): boolean {
  if (!sharedSecret) return true;
  // `authorization` is string | string[] — a duplicated header arrives as an
  // array, which would never === the expected string. Normalize to the first.
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(value ?? ""), digest(`Bearer ${sharedSecret}`));
}

/**
 * The whole proxy: a single endpoint that holds the LLM API key
 * server-side and rewrites one nag line per request. Clients (mobile/web)
 * never see the key — they call this over plain HTTPS and fall back to
 * their own local template ladder if this is slow, down, or rejects them.
 */
export function createServer(options: ServerOptions) {
  return createHttpServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && options.origins?.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "origin");
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-methods": "POST", "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "600" }).end();
        return;
      }
    }

    // Unauthenticated liveness probe for deployment platforms.
    if (req.method === "GET" && req.url === "/healthz") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method !== "POST" || req.url !== "/v1/nag-copy") {
      sendJson(res, 404, { error: "not found" });
      return;
    }

    if (!isAuthorized(req, options.sharedSecret)) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }

    readBody(req)
      .then(async (raw) => {
        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(raw);
        } catch {
          sendJson(res, 400, { error: "invalid JSON body" });
          return;
        }

        const parsed = requestSchema.safeParse(parsedBody);
        if (!parsed.success) {
          sendJson(res, 400, { error: parsed.error.message });
          return;
        }

        try {
          const result = await generateEscalatedLine(
            parsed.data,
            options.llmClient,
            options.model
          );
          sendJson(res, 200, result);
        } catch (err) {
          // What went wrong upstream can quote the key or the account. That stays here.
          console.error("nag-ai:", err instanceof Error ? err.message : err);
          sendJson(res, 502, { error: "generation failed" });
        }
      })
      .catch((err) => {
        if (err instanceof BodyTooLargeError) {
          sendJson(res, 413, { error: "request body too large" });
        } else {
          sendJson(res, 400, { error: "could not read request body" });
        }
      });
  });
}
