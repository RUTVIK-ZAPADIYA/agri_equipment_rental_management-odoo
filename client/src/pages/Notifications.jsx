import { useState } from 'react';
import { BellOff, CheckCheck } from 'lucide-react';
import { NoticeList } from '../components/shell/Notices';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
} from '../components/common';
import { Button } from '../components/ui/button';
import { Tabs } from '../components/ui/tabs';
import { kindOf, noticeKinds } from '../modules/notices';
import { useApi } from '../hooks/useApi';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
export function Notifications() {
  const { data, error, reload } = useApi('/notifications');
  const [show, setShow] = useState('all');
  const [kind, setKind] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToasts((s) => s.add);
  const unread = (data || []).filter((n) => !n.readAt);
  const list = (show === 'unread' ? unread : data || []).filter(
    (n) => !kind || kindOf(n).id === kind,
  );
  async function markAll() {
    setBusy(true);
    try {
      await api.post('/notifications/read-all');
      toast('All notifications marked as read.');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      reload();
    }
  }
  return (
    <>
      <PageHeader title="Notifications">
        <Button
          variant="outline"
          disabled={!unread.length || busy}
          onClick={markAll}
        >
          <CheckCheck size={16} />
          Mark all as read
        </Button>
      </PageHeader>
      <section className="panel">
        <div className="notice-tools">
          <Tabs
            kind="segmented"
            label="Show"
            value={show}
            onChange={setShow}
            items={[
              { id: 'all', label: 'All' },
              { id: 'unread', label: 'Unread', count: unread.length },
            ]}
          />
          <select
            aria-label="Category"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">All categories</option>
            {noticeKinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : !data ? (
          <Loading />
        ) : list.length ? (
          <NoticeList notices={list} reload={reload} />
        ) : (
          <EmptyState
            title={data.length ? 'Nothing here' : 'No notifications yet'}
            description={
              data.length
                ? 'Choose another category, or show all.'
                : 'Assignments, stock alerts and payment follow-ups will appear here.'
            }
            icon={BellOff}
          />
        )}
      </section>
    </>
  );
}
