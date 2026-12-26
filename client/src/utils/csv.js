export function downloadCsv(rows, columns, title) {
  const cell = (value) => {
    const text = String(value ?? '');
    // Text starting with a formula character is quoted so spreadsheets do not run it.
    const guard =
      typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? "'" : '';
    return '"' + guard + text.replaceAll('"', '""') + '"';
  };
  const csv = [
    columns.map((c) => c.label),
    ...rows.map((row) => columns.map((c) => c.value(row))),
  ]
    .map((line) => line.map(cell).join(','))
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download = title + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
