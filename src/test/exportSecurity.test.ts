import { afterEach, expect, it, vi } from "vitest";
import { exportToPDF } from "@/lib/export";

afterEach(() => vi.restoreAllMocks());

it("prints the report title, column names and values as literal text", () => {
  const doc = document.implementation.createHTMLDocument("");
  const popup = { document: doc, opener: window, setTimeout: vi.fn(), print: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  exportToPDF("<b>Report</b>", [{ "<i>Column</i>": "<em>A & B</em>" }]);
  expect(doc.title).toBe("<b>Report</b>");
  expect(doc.querySelector("th")?.textContent).toBe("<i>Column</i>");
  expect(doc.querySelector("td")?.textContent).toBe("<em>A & B</em>");
  expect(doc.querySelector("b, i, em, script")).toBeNull();
  expect(popup.opener).toBeNull();
});
