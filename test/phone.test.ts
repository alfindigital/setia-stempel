import { describe, expect, it } from "vitest";
import { maskPhone, normalizePhone } from "../src/lib/phone";

describe("normalizePhone", () => {
  it.each([
    ["081234567890", "+6281234567890"],
    ["0812-3456-7890", "+6281234567890"],
    ["0812 3456 7890", "+6281234567890"],
    ["+62 812 3456 7890", "+6281234567890"],
    ["6281234567890", "+6281234567890"],
    ["81234567890", "+6281234567890"],
    ["0812 345 678", "+62812345678"],
  ])("%s → %s", (input, out) => {
    expect(normalizePhone(input)).toBe(out);
  });

  it.each(["", "123", "0212345678", "08abc1234567", "62+81234567890", "08123456789012345"])(
    "tolak %s",
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    },
  );
});

describe("maskPhone", () => {
  it("menyamarkan bagian tengah", () => {
    expect(maskPhone("+6281234567890")).toBe("0812•••7890");
  });
});
