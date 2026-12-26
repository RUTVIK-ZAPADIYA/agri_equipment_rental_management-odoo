import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../components/ui/dialog';
import { machines, photo, rupees } from '../catalog';

const tasks = ['All', ...new Set(machines.map((m) => m.task))];

function availability(fleet, category) {
  const row = fleet?.find((item) => item.category === category);
  if (!row?.total) return null;
  return row.available
    ? `${row.available} of ${row.total} available`
    : 'All currently booked or in service';
}

export function Showroom({ data, services, enquire }) {
  const [task, setTask] = useState('All');
  const [open, setOpen] = useState(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const rail = useRef(null);
  const shown = machines.filter((m) => task === 'All' || m.task === task);
  useEffect(() => {
    const row = rail.current;
    const update = () => {
      const start = row.scrollLeft < 4;
      const end = row.scrollLeft + row.clientWidth > row.scrollWidth - 4;
      setEdges((e) =>
        e.start === start && e.end === end ? e : { start, end },
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(row);
    row.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [task]);
  const move = (direction) => {
    const card = rail.current.firstElementChild;
    rail.current.scrollBy({ left: direction * (card.offsetWidth + 20) });
  };
  const service =
    open && open.service !== undefined ? services[open.service] : null;
  return (
    <section id="equipment" className="ag-section sh">
      <div className="ag-shell">
        <div className="ag-heading">
          <h2>The Equipment Showroom</h2>
          <p>
            Look closer at the machines behind the work, and what each one is
            best at.
          </p>
        </div>
        <div className="sh-tools">
          <div role="group" aria-label="Filter equipment by task">
            {tasks.map((name) => (
              <button
                key={name}
                aria-pressed={task === name}
                onClick={() => {
                  setTask(name);
                  rail.current.scrollLeft = 0;
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="sh-arrows">
            <button
              aria-label="Previous equipment"
              disabled={edges.start}
              onClick={() => move(-1)}
            >
              <ArrowLeft />
            </button>
            <button
              aria-label="Next equipment"
              disabled={edges.end}
              onClick={() => move(1)}
            >
              <ArrowRight />
            </button>
          </div>
        </div>
      </div>
      <div className="sh-rail" ref={rail}>
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((machine) => (
            <motion.button
              layout
              key={machine.name}
              className="sh-card"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.3 }}
              onClick={() => setOpen(machine)}
            >
              <img loading="lazy" src={photo(machine.image)} alt="" />
              <span className="sh-glass">
                <b>{machine.name}</b>
                <span>
                  {availability(data?.fleet, machine.category) || machine.task}
                </span>
                <Plus aria-hidden="true" />
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <Dialog
        open={Boolean(open)}
        onOpenChange={(value) => !value && setOpen(null)}
      >
        {open && (
          <DialogContent className="ag-enquiry sh-panel">
            <img src={photo(open.image)} alt={open.name} />
            <DialogTitle className="dialog-title">{open.name}</DialogTitle>
            <DialogDescription>{open.description}</DialogDescription>
            <dl>
              <div>
                <dt>Category</dt>
                <dd>{open.task}</dd>
              </div>
              {open.specs.map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <div>
                <dt>Rental service</dt>
                <dd>
                  {service
                    ? `${service.name}, ${rupees(service.ratePaise)} / ${service.unit.toLowerCase()}`
                    : 'Price on request'}
                </dd>
              </div>
              <div>
                <dt>Availability</dt>
                <dd>
                  {availability(data?.fleet, open.category) ||
                    'Confirmed by the team for your date'}
                </dd>
              </div>
            </dl>
            <button
              className="ag-btn ag-dark"
              onClick={() => {
                const { name, service: index } = open;
                setOpen(null);
                enquire(index ?? 0, index === undefined ? name : undefined);
              }}
            >
              Request this equipment <ArrowRight size={17} />
            </button>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
