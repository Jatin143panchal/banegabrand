/** Keep the first page responsive, then load up to four ordered ranges at once. */
export async function loadRemainingLeads<T>(
  first: T[],
  total: number | null,
  fetchRange: (from: number, to: number) => Promise<T[]>,
) {
  const rows = [...first];
  let size = 1000;
  while (total === null || rows.length < total) {
    const count = total === null ? 1 : Math.min(4, Math.ceil((total - rows.length) / size));
    const pages = await Promise.all(Array.from({ length: count }, (_, i) => {
      const from = rows.length + i * size;
      return fetchRange(from, from + size - 1);
    }));
    for (const page of pages) {
      if (!page.length) return rows;
      rows.push(...page);
      if (page.length < size) {
        // A lower server limit leaves gaps before later ranges. Resume at the
        // first missing row using the actual limit for subsequent requests.
        size = page.length;
        break;
      }
    }
  }
  return rows;
}
