import { expect, it } from "vitest";
import { mergeLeadChanges } from "@/lib/mergeLeadChanges";

it("keeps assignment changes, removals and reinserts ordered within a bulk update", () => {
  const original = [{ id: "a", n: 0 }, { id: "b", n: 1 }];
  expect(mergeLeadChanges(original, [
    { kind: "update", row: { id: "c", n: 2 } },
    { kind: "remove", id: "b" },
    { kind: "insert", row: { id: "b", n: 3 } },
    { kind: "update", row: { id: "c", n: 4 } },
    { kind: "insert", row: { id: "a", n: 5 } },
  ])).toEqual([{ id: "b", n: 3 }, { id: "c", n: 4 }, original[0]]);
  expect(mergeLeadChanges(original, [{ kind: "remove", id: "missing" }])).toBe(original);
});
