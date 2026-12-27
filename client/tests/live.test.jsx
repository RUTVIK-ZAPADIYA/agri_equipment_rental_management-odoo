import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { StrictMode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { useLive, useLiveConnection } from '../src/hooks/useLive';

let sources;
let turns;
beforeEach(() => {
  sources = [];
  turns = [];
  globalThis.EventSource = class {
    static CLOSED = 2;
    listeners = {};
    readyState = 1;
    constructor() {
      sources.push(this);
    }
    addEventListener(name, listener) {
      this.listeners[name] = listener;
    }
    close() {
      this.readyState = 2;
    }
  };
  // One holder at a time; a turn that was already given out arrives regardless.
  let last = Promise.resolve();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_name, _options, work) => {
        turns.push(work);
        last = last.then(work);
        return last;
      },
    },
  });
});
afterEach(() => {
  cleanup();
  delete globalThis.EventSource;
  delete navigator.locks;
});
function Screen({ heard }) {
  useLiveConnection();
  useLive(heard);
  return null;
}
test('a page that was left never keeps the connection from the next one', async () => {
  const heard = jest.fn();
  await act(async () => {
    render(
      <StrictMode>
        <Screen heard={heard} />
      </StrictMode>,
    );
  });
  // Strict mode opens, leaves and opens again.
  expect(turns).toHaveLength(2);
  const open = sources.filter((s) => s.readyState !== 2);
  expect(open).toHaveLength(1);
  act(() =>
    open[0].listeners.notification({ data: JSON.stringify({ title: 'New' }) }),
  );
  expect(heard).toHaveBeenCalledWith({ title: 'New' });
  cleanup();
  heard.mockClear();
  open[0].listeners.notification({ data: '{}' });
  expect(open[0].readyState).toBe(2);
  expect(heard).not.toHaveBeenCalled();
});
