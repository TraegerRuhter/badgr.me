import { describe, expect, it } from "vitest";
import { emptyDoc, newReminder } from "@alarmed/core";
import { SUITE_ARGON2ID, webCryptoRandomAsync as random } from "@alarmed/crypto";
import { newCode, openParcel, packParcel, readCode, sayCode } from "./parcel";

const KDF = { suite: SUITE_ARGON2ID, m: 64, t: 1, p: 1 } as const;
const T = Date.parse("2026-12-14T16:00:00Z");

describe("moving by code", () => {
  it("carries everything, and only to someone with the whole code", async () => {
    const doc = { ...emptyDoc(T), reminders: [newReminder(T, { title: "Feed the cat" })] };
    const code = await newCode(random);
    const box = await packParcel(doc, code, random, KDF);
    expect(Buffer.from(box).includes("Feed the cat")).toBe(false);
    expect((await openParcel(box, code, T)).reminders.map((r) => r.title)).toEqual(["Feed the cat"]);
    const wrong = { ...code, secret: (code.secret[0] === "0" ? "1" : "0") + code.secret.slice(1) };
    await expect(openParcel(box, wrong, T)).rejects.toThrow(/doesn’t open it/);
  });
  it("reads a code however it's typed", async () => {
    const c = await newCode(random);
    expect(sayCode(c)).toMatch(/^[0-9A-Z]{2}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(readCode(sayCode(c))).toEqual(c);
    expect(readCode(` ${sayCode(c).toLowerCase().replace(/-/g, " ")} `)).toEqual(c);
    expect(readCode("oi-labc-defg")).toEqual({ shelf: "01", secret: "1ABCDEFG" });
    for (const no of ["", "K7-4F9P", "K7-4F9P-2MXTZ", "K7-4F9P-2MX!", "UU-UUUU-UUUU"]) expect(readCode(no), no).toBeNull();
  });
  it("never deals the same code twice in a thousand", async () => {
    expect(new Set(await Promise.all(Array.from({ length: 1000 }, async () => sayCode(await newCode(random))))).size).toBe(1000);
  });
});
