import { test, expect } from '@jest/globals';
import { render } from '@testing-library/react';
import { presentServices } from '../src/modules/landing/site-data';
import { mapPoints } from '../src/modules/landing/coverage';
import { Testimonials } from '../src/modules/landing/sections/Voices';
import { createRun, START, FINISH } from '../src/modules/landing/harvest/run';

test('ERP rates replace the initial rates and new services still appear', () => {
  expect(presentServices(undefined)[0]).toMatchObject({
    ratePaise: 100000,
    live: false,
  });
  const [known, unknown] = presentServices([
    { name: 'Seed Drill', ratePaise: 95000, unit: 'Hour', categories: [] },
    { name: 'Levelling', ratePaise: 5, unit: 'Hour', categories: ['Tractor'] },
  ]);
  expect(known).toMatchObject({ ratePaise: 95000, image: 'seed-drill' });
  expect(unknown).toMatchObject({ name: 'Levelling', equipment: 'Tractor' });
});

test('villages without coordinates are grouped at district level only', () => {
  const base = { state: 'Gujarat', latitude: null, longitude: null };
  const points = mapPoints([
    {
      ...base,
      id: '1',
      name: 'Exact',
      district: 'Anand',
      latitude: 22,
      longitude: 73,
    },
    { ...base, id: '2', name: 'A', district: 'Anand' },
    { ...base, id: '3', name: 'B', district: 'Anand' },
    { ...base, id: '4', name: 'Unmapped', district: 'Nowhere' },
  ]);
  expect(points.map((p) => p.count)).toEqual([1, 2]);
  expect(points[1].detail).toContain('not exact villages');
});

test('testimonials render nothing until approved feedback exists', () => {
  expect(render(<Testimonials items={[]} />).container.innerHTML).toBe('');
});

test('the tractor run has a fixed start and end and keeps its progress', () => {
  const callbacks = { onChapter() {}, onTick() {} };
  const run = createRun(callbacks);
  expect(run.state.x).toBe(START);
  run.finish();
  expect(run.state.x).toBeCloseTo(FINISH);
  expect(run.state.deck).toBe(1);
  run.destroy();
  const returning = createRun(callbacks);
  expect(returning.state.x).toBeCloseTo(FINISH);
  returning.destroy();
});
