import { useMemo, useState } from 'react';
import { useApi, useCollection } from '../../hooks/useApi';
import { compare } from './columns';
const text = (value) =>
  value && typeof value === 'object' ? '' : String(value ?? '').toLowerCase();
export const isSet = (value) =>
  value && typeof value === 'object'
    ? Boolean(value.from || value.to)
    : value !== undefined && value !== '';
const inRange = (value, { from, to }) => {
  if (!value) return false;
  const day = new Date(Date.parse(value) + 19800000).toISOString().slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
};
/**
 * Plain browsing is paged by the server. Sorting, or a filter the API does not
 * support, needs every record, so the set is read once and processed here.
 */
export function useRecords({
  endpoint,
  params,
  columns,
  filters,
  values,
  search,
  serverSearch,
  sort,
  page,
  limit,
  revision,
}) {
  const active = filters.filter((f) => isSet(values[f.key]));
  const query = { ...params };
  for (const f of active)
    if (f.toParams) Object.assign(query, f.toParams(values[f.key]));
  if (search && serverSearch) query.search = search;
  const whole = Boolean(
    sort || active.some((f) => !f.toParams) || (search && !serverSearch),
  );
  const paged = useApi(
    whole ? null : endpoint,
    { ...query, page, limit },
    { keep: true, revision },
  );
  const full = useCollection(whole ? endpoint : null, query, {
    keep: true,
    revision,
  });
  const source = whole ? full : paged;
  const matches = useMemo(() => {
    if (!whole || !full.data) return null;
    const needle = search.toLowerCase();
    const sorter = sort && columns.find((c) => c.key === sort.key);
    const local = filters.filter((f) => !f.toParams && isSet(values[f.key]));
    const result = full.data.items.filter(
      (row) =>
        local.every((f) => {
          const wanted = values[f.key];
          const value = f.value(row);
          if (f.type === 'range') return inRange(value, wanted);
          // "open" covers every status that still awaits money.
          if (f.type === 'status' && wanted === 'open')
            return ['Issued', 'Partially Paid'].includes(value);
          if (f.type === 'text')
            return text(value).includes(wanted.toLowerCase());
          return String(value) === String(wanted);
        }) &&
        (serverSearch ||
          !needle ||
          columns.some((c) => text(c.value(row)).includes(needle))),
    );
    if (sorter)
      result.sort((a, b) => {
        const x = sorter.value(a);
        const y = sorter.value(b);
        const empty = (v) => v == null || v === '';
        // Blank values stay last in both directions.
        if (empty(x) || empty(y)) return compare(x, y);
        return (sort.dir === 'desc' ? -1 : 1) * compare(x, y);
      });
    return result;
  }, [whole, full.data, filters, values, search, sort, columns, serverSearch]);
  const pageRows = useMemo(
    () =>
      whole
        ? matches?.slice((page - 1) * limit, page * limit)
        : paged.data?.items,
    [whole, matches, page, limit, paged.data],
  );
  const total = whole ? matches?.length : paged.data?.pagination.total;
  // Keep the last rows on screen while the full set is read for the first time.
  const [last, setLast] = useState({});
  if (pageRows && last.rows !== pageRows) setLast({ rows: pageRows, total });
  const waiting = !pageRows && source.loading;
  return {
    rows: waiting ? last.rows : pageRows,
    total: (waiting ? last.total : total) ?? 0,
    loading: source.loading,
    error: source.error,
    reload: source.reload,
    capped:
      whole && full.data && full.data.total > full.data.items.length
        ? full.data.total
        : 0,
    query,
    all: whole ? matches : null,
  };
}
