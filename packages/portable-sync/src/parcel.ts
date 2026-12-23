/**
 * A one-time hand-over between two devices, by a code you can read out loud.
 *
 * The first two letters say which shelf it's on. The other eight are the key, and never leave the
 * device: the server sees the shelf and a sealed box. Forty bits is thin for a file that lives
 * forever, but guessing costs an Argon2 run each and the shelf is cleared within the hour.
 */
import type { Doc } from "@alarmed/core";
import { KEY_BYTES, NONCE_BYTES, SALT_BYTES, VAULT_ID_BYTES, createVault, nobleAead, openTextWith, sealTextWith, toVaultRecord, unlockVault, type AsyncRandomSource, type KdfParams } from "@alarmed/crypto";
import { decodeDoc, encodeDoc } from "./docSync";

/** Crockford's letters: no I, L, O or U to mix up. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SHELF = 2;
const LENGTH = 10;

export interface ParcelCode {
  shelf: string;
  secret: string;
}
export const sayCode = (c: ParcelCode): string => `${c.shelf}-${c.secret.slice(0, 4)}-${c.secret.slice(4)}`;

/** Forgives small letters, spaces, dashes, and the usual mix-ups. Null when it can't be a code. */
export function readCode(text: string): ParcelCode | null {
  const t = text.toUpperCase().replace(/[\s\-–—.]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return t.length === LENGTH && [...t].every((x) => LETTERS.includes(x)) ? { shelf: t.slice(0, SHELF), secret: t.slice(SHELF) } : null;
}
export async function newCode(random: AsyncRandomSource): Promise<ParcelCode> {
  const t = [...(await random(LENGTH))].map((b) => LETTERS[b & 31]).join("");
  return { shelf: t.slice(0, SHELF), secret: t.slice(SHELF) };
}

export async function packParcel(doc: Doc, code: ParcelCode, random: AsyncRandomSource, kdf?: KdfParams): Promise<Uint8Array> {
  const pool = await random(VAULT_ID_BYTES + SALT_BYTES + NONCE_BYTES + KEY_BYTES);
  let used = 0;
  const vault = createVault(code.secret, { kdf, random: (n) => pool.slice(used, (used += n)) });
  return sealTextWith(toVaultRecord(vault), nobleAead(vault.dataKey), encodeDoc(doc), 1n, random);
}

export async function openParcel(blob: Uint8Array, code: ParcelCode, now: number): Promise<Doc> {
  let key: Uint8Array;
  try {
    key = unlockVault(code.secret, blob).dataKey;
  } catch {
    throw new Error("That code doesn't open it. Check the last eight letters.");
  }
  return decodeDoc((await openTextWith(nobleAead(key), blob)).text, now);
}
