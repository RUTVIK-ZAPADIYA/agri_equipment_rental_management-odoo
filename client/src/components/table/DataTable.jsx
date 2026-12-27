import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  ListFilter,
  MoreHorizontal,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ConfirmDialog';
import { EmptyState, ErrorState, Loading, SearchInput } from '../common';
import {
  Menu,
  MenuCheck,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tip,
} from '../ui/menu';
import { FilterChips, FilterControl } from './Filters';
import { Pagination } from './Pagination';
import { exportColumns, show } from './columns';
import { isSet, useRecords } from './useRecords';
import { useDebounced } from '../../hooks/useDebounced';
import { usePreferences } from '../../store/preferences';
import { useToasts } from '../../store/toasts';
import { collect } from '../../services/collect';
import { downloadCsv } from '../../utils/csv';
import { today } from '../../utils/period';
import { errorMessage } from '../../utils/format';

const none = [];
function RowMenu({ actions, name }) {
  const items = actions.filter((a) => !a.primary);
  const primary = actions.filter((a) => a.primary);
  return (
    <div className="row-actions">
      {primary.map((a) => (
        <Button key={a.label} size="sm" variant="outline" onClick={a.onSelect}>
          {a.short || a.label}
        </Button>
      ))}
      {items.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Actions for ${name}`}
            >
              <MoreHorizontal size={17} />
            </button>
          </MenuTrigger>
          <MenuContent>
            {items.map((a) => (
              <MenuItem
                key={a.label}
                icon={a.icon}
                tone={a.tone}
                onSelect={a.onSelect}
              >
                {a.label}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}
/**
 * The one table used by every module.
 * filters: [{ key, label, type, options|resource, value(row) | toParams(value), quick }]
 * rowActions(row): [{ label, short, icon, tone, primary, onSelect }]
 * bulkActions: [{ label, icon, tone, eligible(row), confirm, run(row) }]
 * card: component that shows a row as a card, instead of the table
 */
export function DataTable({
  id,
  endpoint,
  params,
  columns,
  filters = none,
  initial,
  find = '',
  openId,
  serverSearch = false,
  searchLabel = 'Search records…',
  rowName = (row) => row.name || row.number || 'record',
  onOpen,
  rowActions,
  bulkActions = none,
  empty,
  toolbar,
  card: Card,
  revision = 0,
}) {
  const saved = usePreferences((s) => s.tables[id]) || {};
  const setTable = usePreferences((s) => s.setTable);
  const toast = useToasts((s) => s.add);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState(find);
  const [values, setValues] = useState(initial || {});
  const [sort, setSort] = useState(null);
  const [selected, setSelected] = useState(() => new Map());
  const [bulk, setBulk] = useState(null);
  const [exporting, setExporting] = useState(false);
  const search = useDebounced(typed.trim());
  const limit = saved.limit || 15;
  const hidden =
    saved.hidden || columns.filter((c) => c.optional).map((c) => c.key);
  const visible = Card
    ? columns
    : columns.filter((c) => !hidden.includes(c.key));
  const records = useRecords({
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
  });
  const { rows, total, loading, error, reload } = records;
  // Links such as a search result name the record to open.
  const opened = useRef(false);
  useEffect(() => {
    const row =
      openId && !opened.current && rows?.find((r) => r._id === openId);
    if (!row) return;
    opened.current = true;
    onOpen?.(row);
  }, [openId, rows, onOpen]);
  const lastPage = Math.max(1, Math.ceil(total / limit));
  // Removing the last row of the last page must not leave an empty page behind.
  if (!loading && page > lastPage) setPage(lastPage);

  const filtered = Boolean(search) || filters.some((f) => isSet(values[f.key]));
  const restart = () => {
    setPage(1);
    setSelected(new Map());
  };
  const setFilter = (key, value) => {
    restart();
    setValues((v) => ({ ...v, [key]: value }));
  };
  const clear = () => {
    restart();
    setTyped('');
    setValues({});
  };
  const sortBy = (column) => {
    setPage(1);
    setSort((s) =>
      s?.key !== column.key
        ? { key: column.key, dir: 'asc' }
        : s.dir === 'asc'
          ? { key: column.key, dir: 'desc' }
          : null,
    );
  };
  const toggle = (row) =>
    setSelected((old) => {
      const next = new Map(old);
      if (!next.delete(row._id)) next.set(row._id, row);
      return next;
    });
  const everyRow = rows?.length > 0 && rows.every((r) => selected.has(r._id));
  const togglePage = () =>
    setSelected((old) => {
      const next = new Map(old);
      for (const row of rows)
        if (everyRow) next.delete(row._id);
        else next.set(row._id, row);
      return next;
    });
  async function exportRows(chosen) {
    setExporting(true);
    try {
      let list = chosen || records.all;
      let count = list?.length;
      if (!list) {
        const all = await collect(endpoint, records.query, { max: 5000 });
        list = all.items;
        count = all.total;
      }
      downloadCsv(list, exportColumns(visible), `${id}-${today()}`);
      toast(
        (records.capped || count) > list.length
          ? `Exported the newest ${list.length} of ${records.capped || count} records.`
          : `Exported ${list.length} ${list.length === 1 ? 'record' : 'records'}.`,
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setExporting(false);
    }
  }
  async function runBulk(action, list) {
    let done = 0;
    let failure = '';
    for (const row of list) {
      try {
        await action.run(row);
        done += 1;
      } catch (err) {
        failure ||= `${rowName(row)}: ${errorMessage(err)}`;
      }
    }
    setSelected(new Map());
    reload();
    if (done)
      toast(`${action.label}: ${done} ${done === 1 ? 'record' : 'records'}.`);
    if (failure)
      toast(`${list.length - done} not changed. ${failure}`, 'error');
  }
  const chosen = Array.from(selected.values());
  const quick = filters.filter((f) => f.quick);
  const extra = filters.filter((f) => !f.quick);
  const activeExtra = extra.filter((f) => isSet(values[f.key])).length;
  const hasActions = Boolean(rowActions);
  // Rows are ticked only where something can be done with several at once.
  const selectable = bulkActions.length > 0;
  return (
    <section className="panel data-table" aria-label="Records">
      <div className="table-toolbar">
        <SearchInput
          value={typed}
          placeholder={searchLabel}
          onChange={(v) => {
            restart();
            setTyped(v);
          }}
        />
        {quick.map((f) => (
          <div className={`quick-filter ${f.type || ''}`} key={f.key}>
            <FilterControl
              filter={{ ...f, all: f.all || `All ${f.label.toLowerCase()}` }}
              value={values[f.key]}
              onChange={(v) => setFilter(f.key, v)}
            />
          </div>
        ))}
        {extra.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline">
                <ListFilter size={16} />
                Filters
                {activeExtra > 0 && (
                  <span className="count-pill">{activeExtra}</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start">
              <h3 className="popover-title">Filters</h3>
              <div className="filter-list">
                {extra.map((f) => (
                  <div className="form-field" key={f.key}>
                    <span>{f.label}</span>
                    <FilterControl
                      filter={f}
                      value={values[f.key]}
                      onChange={(v) => setFilter(f.key, v)}
                    />
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
        <div className="toolbar-end">
          {toolbar}
<<<<<<< Updated upstream
          {Card ? (
            <div className="quick-filter">
              <select
                aria-label="Sort by"
                value={sort ? `${sort.key}:${sort.dir}` : ''}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(':');
                  setPage(1);
                  setSort(key ? { key, dir } : null);
                }}
              >
                <option value="">Sort by: default</option>
                {columns.flatMap((c) => [
                  <option key={c.key} value={`${c.key}:asc`}>
                    {c.label} ↑
                  </option>,
                  <option key={`${c.key}-desc`} value={`${c.key}:desc`}>
                    {c.label} ↓
                  </option>,
                ])}
              </select>
            </div>
          ) : (
            <Menu>
              <Tip label="Columns">
                <MenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Choose columns"
                  >
                    <Columns3 size={16} />
                  </Button>
                </MenuTrigger>
              </Tip>
              <MenuContent label="Visible columns">
                {columns.slice(1).map((c) => (
                  <MenuCheck
                    key={c.key}
                    checked={!hidden.includes(c.key)}
                    onCheckedChange={(on) =>
                      setTable(id, {
                        hidden: on
                          ? hidden.filter((k) => k !== c.key)
                          : [...hidden, c.key],
                      })
                    }
                  >
                    {c.label}
                  </MenuCheck>
                ))}
              </MenuContent>
            </Menu>
          )}
          <Tip label="Export to CSV">
            <Button
              variant="outline"
              size="icon"
              aria-label="Export to CSV"
              disabled={exporting || !total}
              onClick={() => exportRows()}
            >
              <Download size={16} />
            </Button>
          </Tip>
=======
          <Menu>
            <Tip label="Table options">
              <MenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Table options">
                  <SlidersHorizontal size={16} />
                </Button>
              </MenuTrigger>
            </Tip>
            <MenuContent>
              <MenuItem
                icon={Download}
                disabled={exporting || !total}
                onSelect={() => exportRows()}
              >
                Export to CSV
              </MenuItem>
              <MenuSeparator />
              {columns.slice(1).map((c) => (
                <MenuCheck
                  key={c.key}
                  checked={!hidden.includes(c.key)}
                  onCheckedChange={(on) =>
                    setTable(id, {
                      hidden: on
                        ? hidden.filter((k) => k !== c.key)
                        : [...hidden, c.key],
                    })
                  }
                >
                  {c.label}
                </MenuCheck>
              ))}
            </MenuContent>
          </Menu>
>>>>>>> Stashed changes
        </div>
      </div>
      <FilterChips
        filters={filters}
        values={values}
        onChange={setFilter}
        onClear={clear}
      />
      {chosen.length > 0 && (
        <div className="bulk-bar" role="region" aria-label="Selected records">
          <strong>{chosen.length} selected</strong>
          {bulkActions.map((action) => {
            const list = chosen.filter(
              (r) => !action.eligible || action.eligible(r),
            );
            return (
              <Button
                key={action.label}
                size="sm"
                variant="outline"
                disabled={!list.length}
                onClick={() => setBulk({ action, list })}
              >
                <action.icon size={15} />
                {action.label}
                {list.length !== chosen.length && ` (${list.length})`}
              </Button>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => exportRows(chosen)}
          >
            <Download size={15} />
            Export selected
          </Button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear selection"
            onClick={() => setSelected(new Map())}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !rows ? (
        <Loading rows={7} />
      ) : !rows.length ? (
        filtered ? (
          <EmptyState
            title="No matching records"
            description="Try another search or remove a filter."
            action={
              <Button variant="outline" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState {...empty} />
        )
      ) : Card ? (
        <div aria-busy={loading}>
          <label className="card-select">
            <input type="checkbox" checked={everyRow} onChange={togglePage} />
            Select this page
          </label>
          <ul className="card-grid">
            {rows.map((row) => (
              <li
                key={row._id}
                className={`record-card ${selected.has(row._id) ? 'selected' : ''}`}
              >
                <Card
                  row={row}
                  onOpen={onOpen}
                  check={
                    <input
                      type="checkbox"
                      aria-label={`Select ${rowName(row)}`}
                      checked={selected.has(row._id)}
                      onChange={() => toggle(row)}
                    />
                  }
                  menu={
                    hasActions && (
                      <RowMenu actions={rowActions(row)} name={rowName(row)} />
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div
          className="table-scroll"
          aria-busy={loading}
          tabIndex={0}
          role="group"
          aria-label="Table, scrollable"
        >
          <table>
            <thead>
              <tr>
                {selectable && (
                  <th className="check">
                    <input
                      type="checkbox"
                      aria-label="Select this page"
                      checked={everyRow}
                      onChange={togglePage}
                    />
                  </th>
                )}
                {visible.map((c) => {
                  const dir = sort?.key === c.key ? sort.dir : null;
                  const Arrow = dir === 'desc' ? ArrowDown : ArrowUp;
                  return (
                    <th
                      key={c.key}
                      className={c.align}
                      aria-sort={
                        dir
                          ? dir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                    >
                      <button type="button" onClick={() => sortBy(c)}>
                        {c.label}
                        <Arrow size={13} className={dir ? 'on' : ''} />
                      </button>
                    </th>
                  );
                })}
                {hasActions && (
                  <th className="act">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row._id}
                  className={[
                    selected.has(row._id) && 'selected',
                    onOpen && 'opens',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  // The name is the button for keyboards; a click works anywhere.
                  onClick={(e) => {
                    if (onOpen && !e.target.closest('a, button, input'))
                      onOpen(row);
                  }}
                >
                  {selectable && (
                    <td className="check">
                      <input
                        type="checkbox"
                        aria-label={`Select ${rowName(row)}`}
                        checked={selected.has(row._id)}
                        onChange={() => toggle(row)}
                      />
                    </td>
                  )}
                  {visible.map((c, i) => (
                    <td
                      key={c.key}
                      data-label={c.label}
                      className={`${c.align || ''} ${i ? '' : 'primary-cell'}`}
                    >
                      {i === 0 && onOpen ? (
                        <button type="button" onClick={() => onOpen(row)}>
                          {show(c, row)}
                        </button>
                      ) : (
                        show(c, row)
                      )}
                    </td>
                  ))}
                  {hasActions && (
                    <td className="act">
                      <RowMenu actions={rowActions(row)} name={rowName(row)} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows && !error && (total > 0 || filtered) && (
        <>
          {records.capped > 0 && (
            <p className="table-note" role="status">
              Sorting and combined filters cover the newest 2,000 of{' '}
              {records.capped.toLocaleString('en-IN')} records. Search or filter
              to narrow the list.
            </p>
          )}
          <Pagination
            page={page}
            limit={limit}
            total={total}
            onPage={setPage}
            onLimit={(n) => {
              setPage(1);
              setTable(id, { limit: n });
            }}
          />
        </>
      )}
      {bulk && (
        <ConfirmDialog
          title={`${bulk.action.label}?`}
          description={bulk.action.confirm(bulk.list.length)}
          confirm={bulk.action.label}
          destructive={bulk.action.tone === 'danger'}
          onConfirm={() => runBulk(bulk.action, bulk.list)}
          onClose={() => setBulk(null)}
        />
      )}
    </section>
  );
}
/** Small read-only table for related records inside details and dashboards. */
export function SimpleTable({ columns, rows, empty, onOpen }) {
  if (!rows?.length) return <EmptyState {...empty} />;
  return (
    <div className="table-scroll simple">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={row._id || r}>
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  data-label={c.label}
                  className={`${c.align || ''} ${i ? '' : 'primary-cell'}`}
                >
                  {i === 0 && onOpen ? (
                    <button type="button" onClick={() => onOpen(row)}>
                      {show(c, row)}
                    </button>
                  ) : (
                    show(c, row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
