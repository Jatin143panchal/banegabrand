export type LeadChange<T> =
  | { kind: "remove"; id: string }
  | { kind: "insert" | "update"; row: T };

/** Apply a realtime burst in arrival order and publish one list to React. */
export function mergeLeadChanges<T extends { id: string }>(previous: T[], changes: LeadChange<T>[]): T[] {
  if (changes.length === 0) return previous;
  const rows = new Map(previous.map(row => [row.id, row]));
  const added = new Set<string>();
  let changed = false;
  for (const change of changes) {
    if (change.kind === "remove") {
      if (rows.delete(change.id)) changed = true;
      added.delete(change.id);
      continue;
    }
    const { row } = change;
    const exists = rows.has(row.id);
    if (change.kind === "insert" && exists) continue;
    if (!exists) added.add(row.id);
    rows.set(row.id, row);
    changed = true;
  }
  if (!changed) return previous;
  const next = Array.from(added, id => rows.get(id)!).reverse();
  for (const row of previous) {
    const current = rows.get(row.id);
    if (current && !added.has(row.id)) next.push(current);
  }
  return next;
}
