export function exportToCSV(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToPDF(title: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const popup = window.open("", "_blank");
  if (!popup) return;
  popup.opener = null;
  const doc = popup.document;
  doc.title = title;
  const style = doc.createElement("style");
  style.textContent = `    body{font-family:Arial,sans-serif;padding:24px;color:#111}
    h1{font-size:18px;margin:0 0 12px}
    .meta{color:#666;font-size:12px;margin-bottom:16px}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#f4f6f8}
    @media print{ .no-print{display:none} }
`;
  doc.head.append(style);
  const heading = doc.createElement("h1");
  heading.textContent = title;
  const meta = doc.createElement("div");
  meta.className = "meta";
  meta.textContent = "Generated " + new Date().toLocaleString();
  const table = doc.createElement("table");
  const headerRow = table.createTHead().insertRow();
  for (const key of headers) {
    const cell = doc.createElement("th");
    cell.textContent = key;
    headerRow.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const key of headers) tr.insertCell().textContent = String(row[key] ?? "");
  }
  const button = doc.createElement("button");
  button.className = "no-print";
  button.textContent = "Print / Save as PDF";
  button.onclick = () => popup.print();
  doc.body.append(heading, meta, table, button);
  popup.setTimeout(() => popup.print(), 300);
}
