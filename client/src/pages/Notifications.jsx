import { useState } from 'react';
import { BellOff, CheckCheck, CircleCheck } from 'lucide-react';
import { AttentionList, NoticeList } from '../components/shell/Notices';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { Button } from '../components/ui/button';
import { Tabs } from '../components/ui/tabs';
import { kindOf, noticeKinds } from '../modules/notices';
import { useApi } from '../hooks/useApi';
import { useAttention } from '../hooks/useAttention';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
export function Notifications() {
  const { data, error, reload } = useApi('/notifications');
  const attention = useAttention();
  const [show, setShow] = useState('all');
  const [kind, setKind] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToasts((s) => s.add);
  const unread = (data || []).filter((n) => !n.readAt);
  const list = (show === 'unread' ? unread : data || []).filter(
    (n) => !kind || kindOf(n).id === kind,
  );
  const waiting = attention.data?.filter((a) => a.count);
  async function markAll() {
    setBusy(true);
    try {
      for (const n of unread) await api.patch(`/notifications/${n._id}/read`);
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
      <PageHeader
        title="Notifications"
        description="Your 30 most recent updates, and work that is waiting."
      >
        <Button
          variant="outline"
          disabled={!unread.length || busy}
          onClick={markAll}
        >
          <CheckCheck size={16} />
          Mark all as read
        </Button>
      </PageHeader>
      <div className="widgets">
        <div className="widget large">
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
        </div>
        <div className="widget small">
          <Panel
            title="Needs attention"
            description="Live counts from your records"
          >
            {attention.error ? (
              <ErrorState message={attention.error} retry={attention.reload} />
            ) : !waiting ? (
              <Loading rows={3} />
            ) : waiting.length ? (
              <AttentionList items={waiting} />
            ) : (
              <EmptyState
                title="Nothing is waiting"
                description="Requests, due services and low stock will show here."
                icon={CircleCheck}
              />
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
