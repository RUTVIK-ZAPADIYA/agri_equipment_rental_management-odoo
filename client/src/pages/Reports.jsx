import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Download } from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
} from '../components/common';
import { Pagination } from '../components/table/Pagination';
import { compare, exportColumns, show } from '../components/table/columns';
import { TimeBars } from '../components/charts/TimeBars';
import { RankBars } from '../components/charts/RankBars';
import { DateRange, useDateRange } from '../components/DateRange';
import { Button } from '../components/ui/button';
import { Tabs } from '../components/ui/tabs';
import {
  groupExpenses,
  rangeText,
  reports as catalogue,
} from '../modules/reports';
import { useAuth } from '../store/auth';
import { useApi, useCollection } from '../hooks/useApi';
import { downloadCsv } from '../utils/csv';
import { fillPeriods } from '../utils/period';
import { money, number, shortMoney } from '../utils/format';
const groups = ['Money', 'Fleet', 'Work'];
const limit = 25;
function ReportChart({ id, report, rows, period, range }) {
  const { chart } = report;
  const value =
    typeof chart.value === 'function' ? chart.value : (r) => r[chart.value];
  const cash = !chart.unit && id !== 'bookings';
  const format = (v) =>
    cash ? money(v) : `${number(v)}${chart.unit ? ' ' + chart.unit : ''}`;
  if (id === 'revenue')
    return (
      <TimeBars
        data={fillPeriods(rows, period, range, {
          payments: 0,
          receivedPaise: 0,
        })}
        series={[{ key: 'receivedPaise', label: 'Received' }]}
        format={money}
        axis={shortMoney}
      />
    );
  const totals = new Map();
  for (const r of rows)
    totals.set(
      r[chart.name] || 'Not recorded',
      (totals.get(r[chart.name] || 'Not recorded') || 0) + value(r),
    );
  const bars = Array.from(totals, ([name, v]) => ({ name, value: v }))
    .filter((b) => b.value)
    .sort((a, b) => b.value - a.value);
  if (!bars.length) return null;
  return (
    <RankBars rows={bars.slice(0, 8)} format={format} label={report.label} />
  );
}
// Without access to accounts only reports about work and machines are offered.
const operational = Object.fromEntries(
  Object.entries(catalogue).filter(([, r]) => r.operational),
);
export function Reports() {
  const [params, setParams] = useSearchParams();
  const financial = useAuth((s) => s.can('accounts:write'));
  const reports = financial ? catalogue : operational;
  const id = reports[params.get('report')]
    ? params.get('report')
    : Object.keys(reports)[0];
  const report = reports[id];
  const [range, setRange] = useDateRange('year');
  const [period, setPeriod] = useState('month');
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(1);
  const fetched = useApi(report.api ? '/operations/reports' : null, {
    report: report.api,
    period: report.periods ? period : 'month',
    from: range.from,
    to: range.to,
  });
  const ledger = useCollection(report.entries ? '/operations/expenses' : null);
  const source = report.api ? fetched : ledger;
  const { from, to } = range;
  const rows = useMemo(() => {
    const data = report.api
      ? fetched.data
      : ledger.data && groupExpenses(ledger.data.items, { from, to });
    const column = sort && report.columns.find((c) => c.key === sort.key);
    if (!data || !column) return data;
    return [...data].sort(
      (a, b) =>
        (sort.dir === 'desc' ? -1 : 1) *
        compare(column.value(a), column.value(b)),
    );
  }, [report, fetched.data, ledger.data, sort, from, to]);
  const totals = rows?.length
    ? report.columns.filter((c) =>
        ['money', 'number', 'hours', 'litres', 'acres', 'duration'].includes(
          c.type,
        ),
      )
    : [];
  const total = (c) => rows.reduce((sum, r) => sum + (c.value(r) || 0), 0);
  const restart = () => setPage(1);
  const sortBy = (key) => {
    restart();
    setSort((s) =>
      s?.key !== key
        ? { key, dir: 'asc' }
        : s.dir === 'asc'
          ? { key, dir: 'desc' }
          : null,
    );
  };
  const pick = (next) => {
    restart();
    setSort(null);
    setParams({ report: next });
  };
  return (
    <>
      <PageHeader
        title="Reports"
        description="Choose a report and period, then export it to a spreadsheet."
      >
        <DateRange
          value={range}
          onChange={(v) => {
            restart();
            setRange(v);
          }}
        />
        <Button
          disabled={!rows?.length}
          onClick={() =>
            downloadCsv(
              rows,
              exportColumns(report.columns),
              `${id}-${from}-${to}`,
            )
          }
        >
          <Download size={16} />
          Export CSV
        </Button>
      </PageHeader>
      <div className="report-layout">
        <nav className="panel report-list" aria-label="Reports">
          {groups.map((g) => (
            <div key={g}>
              <h2>{g}</h2>
              {Object.entries(reports)
                .filter(([, r]) => r.group === g)
                .map(([key, r]) => (
                  <button
                    type="button"
                    key={key}
                    aria-current={key === id ? 'page' : undefined}
                    onClick={() => pick(key)}
                  >
                    {r.label}
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <select
          className="report-select"
          aria-label="Report"
          value={id}
          onChange={(e) => pick(e.target.value)}
        >
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {Object.entries(reports)
                .filter(([, r]) => r.group === g)
                .map(([key, r]) => (
                  <option key={key} value={key}>
                    {r.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>{report.label}</h2>
              <p>
                {rangeText(range)}. {report.note}
              </p>
            </div>
            {report.periods && (
              <Tabs
                kind="segmented"
                label="Group by"
                value={period}
                onChange={(v) => {
                  restart();
                  setPeriod(v);
                }}
                items={[
                  { id: 'day', label: 'Day' },
                  { id: 'week', label: 'Week' },
                  { id: 'month', label: 'Month' },
                  { id: 'season', label: 'Season' },
                ]}
              />
            )}
          </header>
          {source.error ? (
            <ErrorState message={source.error} retry={source.reload} />
          ) : !rows ? (
            <Loading />
          ) : !rows.length ? (
            <EmptyState
              title="No activity in this period"
              description="Try a wider date range."
            />
          ) : (
            <>
              <div className="panel-body">
                <ReportChart
                  id={id}
                  report={report}
                  rows={rows}
                  period={period}
                  range={range}
                />
              </div>
              <div
                className="table-scroll simple"
                tabIndex={0}
                role="group"
                aria-label="Report table, scrollable"
              >
                <table>
                  <thead>
                    <tr>
                      {report.columns.map((c) => {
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
                            <button type="button" onClick={() => sortBy(c.key)}>
                              {c.label}
                              <Arrow size={13} className={dir ? 'on' : ''} />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .slice((page - 1) * limit, page * limit)
                      .map((r, i) => (
                        <tr key={r._id || i}>
                          {report.columns.map((c, n) => (
                            <td
                              key={c.key}
                              data-label={c.label}
                              className={`${c.align || ''} ${n ? '' : 'primary-cell'}`}
                            >
                              {id === 'farmers' && !n && r._id ? (
                                <Link to={`/farmers/${r._id}`}>
                                  {show(c, r)}
                                </Link>
                              ) : (
                                show(c, r)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                  {totals.length > 0 && (
                    <tfoot>
                      <tr>
                        {report.columns.map((c, n) => (
                          <td
                            key={c.key}
                            data-label={c.label}
                            className={`${c.align || ''} ${n ? '' : 'primary-cell'}`}
                          >
                            {!n
                              ? 'Total'
                              : totals.includes(c)
                                ? show(
                                    {
                                      ...c,
                                      render: undefined,
                                      value: () => total(c),
                                    },
                                    {},
                                  )
                                : ''}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              {rows.length > limit && (
                <Pagination
                  page={page}
                  limit={limit}
                  total={rows.length}
                  onPage={setPage}
                />
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
