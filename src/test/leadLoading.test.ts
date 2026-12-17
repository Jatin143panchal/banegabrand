import { expect, it, vi } from "vitest";
import { loadRemainingLeads } from "@/lib/loadRemainingLeads";

it.each([[1000, 9077], [500, 9077], [137, null]])(
  "loads every lead in order with a %i row cap and total %s",
  async (cap, total) => {
    const rows = Array.from({ length: 9077 }, (_, i) => i);
    const read = vi.fn(async (from: number, to: number) =>
      rows.slice(from, Math.min(to + 1, from + cap)));
    expect(await loadRemainingLeads(rows.slice(0, 50), total, read)).toEqual(rows);
    if (cap === 1000) expect(read).toHaveBeenCalledTimes(10);
  },
);
