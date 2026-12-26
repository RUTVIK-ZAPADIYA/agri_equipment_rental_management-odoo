/** Ranked horizontal bars with the value written beside each one. */
export function RankBars({ rows, format, label }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  return (
    <ul className="rank-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.name}>
          <span title={r.name}>{r.name}</span>
          <strong>{format(r.value)}</strong>
          <i
            className={r.value < 0 ? 'negative' : ''}
            style={{
              width: `${Math.max(0.5, (Math.abs(r.value) / max) * 100)}%`,
            }}
          />
          {r.note && <small>{r.note}</small>}
        </li>
      ))}
    </ul>
  );
}
