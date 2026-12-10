import { describe, expect, it } from "vitest";
import { reportKind, matchStatus } from "./enums";

describe("enums", () => {
  it("acepta valores válidos y rechaza otros", () => {
    expect(reportKind.parse("lost")).toBe("lost");
    expect(matchStatus.safeParse("nope").success).toBe(false);
  });
});
