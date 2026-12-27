import { useState } from 'react';
import { CalendarRange, ChevronDown } from 'lucide-react';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/menu';
import { date } from '../utils/format';
import {
  currentYear,
  presetRange,
  seasonRange,
  today,
  yearLabel,
} from '../utils/period';
export function useDateRange(first = 'month') {
  const [state, setState] = useState({ preset: first });
  const range =
    state.preset === 'custom'
      ? state
      : { ...presetRange(state.preset), preset: state.preset };
  return [range, setState];
}
const presets = () => [
  ['today', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['season', `This season · ${seasonRange().name}`],
  ['year', yearLabel(currentYear())],
];
/** One button that names the period. Everything else is inside it. */
export function DateRange({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ from: value.from, to: value.to });
  const dates = `${date(value.from)} – ${date(value.to)}`;
  const options = presets();
  const valid = draft.from && draft.to && draft.from <= draft.to;
  const choose = (next) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft({ from: value.from, to: value.to });
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" title={dates}>
          <CalendarRange size={16} />
          {options.find(([id]) => id === value.preset)?.[1] || dates}
          <ChevronDown size={14} />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="range-pop">
        <div role="group" aria-label="Period">
          {options.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="menu-item"
              aria-pressed={value.preset === id}
              onClick={() => choose({ preset: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            choose({ preset: 'custom', ...draft });
          }}
        >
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
          <Button size="sm" variant="outline" disabled={!valid}>
            Use these dates
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
