import { describe, expect, it } from "vitest";
import { hashPin, isValidPin, newId, randomToken, safeEqual, sha256Hex } from "../src/lib/crypto";

describe("crypto", () => {
  it("randomToken base64url dan unik", () => {
    const a = randomToken(32);
    const b = randomToken(32);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("sha256Hex sesuai vektor standar", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("hashPin deterministik dan bergantung pepper + salt", async () => {
    const a = await hashPin("p", "s", "1234");
    expect(a).toBe(await hashPin("p", "s", "1234"));
    expect(a).not.toBe(await hashPin("p", "s2", "1234"));
    expect(a).not.toBe(await hashPin("p2", "s", "1234"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });

  it("isValidPin", () => {
    expect(isValidPin("1234", 4)).toBe(true);
    expect(isValidPin("12a4", 4)).toBe(false);
    expect(isValidPin("123456", 6)).toBe(true);
    expect(isValidPin("1234", 6)).toBe(false);
  });

  it("newId berbentuk UUID", () => {
    expect(newId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});
