import { ErrorState, Loading, Timeline } from '../../components/common';
import { useApi } from '../../hooks/useApi';
import { describeActivity } from '../../modules/activity';
import { datetime } from '../../utils/format';
export function AccountActivity({ user }) {
  const { data, error, reload } = useApi(`/users/${user}/activity`);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading rows={3} />;
  return (
    <>
      <h3 className="sub-title">Account activity</h3>
      <p className="muted">
        {data.lastLoginAt
          ? `Last signed in ${datetime(data.lastLoginAt)}`
          : 'Has not signed in yet'}
      </p>
      <Timeline
        items={data.entries.slice(0, 12).map((e) => ({
          id: e._id,
          title: describeActivity(e),
          time: datetime(e.createdAt),
          note: e.actor?._id !== user && e.actor ? `By ${e.actor.name}` : '',
        }))}
      />
    </>
  );
}
