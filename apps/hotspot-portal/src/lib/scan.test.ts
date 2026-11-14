import { describe, expect, it } from "vitest";

import { claimFromScannedText } from "./scan";

const ORIGIN = "https://hotspot.hieka.id";
const claimUrl = (tid: string, query: string) =>
  `${ORIGIN}/${tid}/claim${query}`;

describe(claimFromScannedText, () => {
  const query = "?p=abc&sig=deadbeef";

  it("parses a matching claim URL", () => {
    const result = claimFromScannedText(
      claimUrl("warmindo-titik-temu", query),
      "warmindo-titik-temu",
      ORIGIN
    );
    expect(result).toStrictEqual({ p: "abc", sig: "deadbeef" });
  });

  it("rejects a voucher from another tenant", () => {
    const result = claimFromScannedText(
      claimUrl("warung-lain", query),
      "warmindo-titik-temu",
      ORIGIN
    );
    expect(result).toStrictEqual({
      error: "Voucher ini bukan dari warung ini",
    });
  });

  it("rejects non-claim URLs and garbage", () => {
    const foreign = claimFromScannedText(
      "https://example.com/other",
      "warmindo-titik-temu",
      ORIGIN
    );
    const garbage = claimFromScannedText(
      "bukan url",
      "warmindo-titik-temu",
      ORIGIN
    );
    const empty = claimFromScannedText("", "warmindo-titik-temu", ORIGIN);
    expect(foreign).toHaveProperty("error");
    expect(garbage).toHaveProperty("error");
    expect(empty).toHaveProperty("error");
  });

  it("rejects a claim URL missing p or sig", () => {
    const result = claimFromScannedText(
      claimUrl("warmindo-titik-temu", "?p=abc"),
      "warmindo-titik-temu",
      ORIGIN
    );
    expect("error" in result).toBeTruthy();
  });
});
