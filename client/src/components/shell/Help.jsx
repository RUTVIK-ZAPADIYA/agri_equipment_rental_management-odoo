import { Sheet } from '../ui/sheet';
import { Details, Timeline } from '../common';
const flow = [
  [
    'Take the request',
    'Create a booking with the farmer, service and time. It starts as a pending request.',
  ],
  [
    'Confirm it',
    'Confirming accepts the request and keeps the agreed rate, even if the standard rate changes later.',
  ],
  [
    'Allocate',
    'Dispatch gives it a machine and operator. Only those free for the time and travel are offered.',
  ],
  [
    'Do the work',
    'The operator starts and completes the job with the engine hours and fuel. Open the booking to follow it.',
  ],
  [
    'Farmer confirms',
    'Share the confirmation link. When the farmer accepts, the invoice is issued and emailed as a PDF.',
  ],
  [
    'Collect payment',
    'The farmer pays online from the bill, or you record cash or UPI, in full or in parts.',
  ],
];
export function Help({ onClose }) {
  return (
    <Sheet
      title="Help"
      description="How a rental moves through AgriDesk, and shortcuts to work faster."
      onClose={onClose}
    >
      <h3 className="sub-title">From request to payment</h3>
      <Timeline items={flow.map(([title, note]) => ({ title, note }))} />
      <h3 className="sub-title">Keyboard shortcuts</h3>
      <Details
        items={[
          [
            'Search or jump to a page',
            <span key="1">
              <kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>/</kbd>
            </span>,
          ],
          ['Collapse or expand the sidebar', <kbd key="2">[</kbd>],
          ['Open this help', <kbd key="3">?</kbd>],
          ['Close a panel or menu', <kbd key="4">Esc</kbd>],
        ]}
      />
    </Sheet>
  );
}
