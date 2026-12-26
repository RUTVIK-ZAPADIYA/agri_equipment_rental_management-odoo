import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/menu';
import { date } from '../utils/format';
import { presetRange, seasonRange, today, yearLabel } from '../utils/period';
import { useFinancialYear } from '../store/preferences';
export function useDateRange(first = 'month') {
  const financial = useFinancialYear();
  const [state, setState] = useState({ preset: first });
  const range =
    state.preset === 'custom'
      ? state
      : { ...presetRange(state.preset, financial), preset: state.preset };
  return [range, setState];
}
export function rangeName(range, { year, yearStart }) {
  return {
    today: 'Today',
    week: 'This week',
    month: 'This month',
    season: `This season · ${seasonRange().name}`,
    year: yearLabel(year, yearStart),
    custom: `${date(range.from)} to ${date(range.to)}`,
  }[range.preset];
}
export function DateRange({ value, onChange }) {
  const financial = useFinancialYear();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ from: value.from, to: value.to });
  const presets = [
    ['today', 'Today'],
    ['week', 'This week'],
    ['month', 'This month'],
    ['season', 'This season'],
    ['year', yearLabel(financial.year, financial.yearStart)],
  ];
  const valid = draft.from && draft.to && draft.from <= draft.to;
  return (
    <div className="date-range">
      <div className="segments" role="group" aria-label="Date range">
        {presets.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value.preset === id}
            onClick={() => onChange({ preset: id })}
          >
            {label}
          </button>
        ))}
      </div>
      <select
        className="range-select"
        aria-label="Date range"
        value={value.preset}
        onChange={(e) =>
          e.target.value === 'custom'
            ? setOpen(true)
            : onChange({ preset: e.target.value })
        }
      >
        {presets.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
        <option value="custom">Custom range</option>
      </select>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setDraft({ from: value.from, to: value.to });
          setOpen(next);
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="outline" title="Choose a custom date range">
            <CalendarRange size={16} />
            {date(value.from)} – {date(value.to)}
          </Button>
        </PopoverTrigger>
        <PopoverContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onChange({ preset: 'custom', ...draft });
              setOpen(false);
            }}
          >
            <h3 className="popover-title">Custom range</h3>
            <div className="filter-list">
              <label className="form-field">
                <span>From</span>
                <input
                  type="date"
                  max={today()}
                  value={draft.from}
                  onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                />
              </label>
              <label className="form-field">
                <span>To</span>
                <input
                  type="date"
                  value={draft.to}
                  onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                />
              </label>
              {!valid && (
                <small className="field-error">
                  The start must come before the end.
                </small>
              )}
              <Button size="sm" disabled={!valid}>
                Apply
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
