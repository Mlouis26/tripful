import { describe, expect, it } from "vitest";
import { bearerToken } from "./bearer";

describe("bearerToken", () => {
  it("reads a sign-in token", () => {
    expect(bearerToken("Bearer aaa.bbb.ccc")).toBe("aaa.bbb.ccc");
  });

  it("refuses a missing header, another scheme, or a value that is not a sign-in token", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Basic aaa.bbb.ccc")).toBeNull();
    expect(bearerToken("Bearer ")).toBeNull();
    expect(bearerToken("Bearer sb_publishable_key")).toBeNull();
    expect(bearerToken("Bearer aaa.bbb.ccc extra")).toBeNull();
  });
});
