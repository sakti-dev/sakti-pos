import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, test } from "vitest";
import { SectionReceipt } from "../section-receipt";

describe("SectionReceipt preview", () => {
  test("preview updates while typing the footer", async () => {
    render(() => <SectionReceipt />);
    const preview = screen.getByTestId("receipt-preview");
    const before = preview.textContent;
    const footer = screen.getByPlaceholderText("Terima kasih!");
    fireEvent.input(footer, { target: { value: "Baris satu\nBaris dua" } });
    const after = preview.textContent;
    expect(after).not.toBe(before);
    expect(after).toContain("Baris dua");
  });
});
