import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { money, datetime } from '../utils/format';
import {
  Loading,
  ErrorState,
  EmptyState,
  Badge,
  Pagination,
} from '../components/common';
import { Button } from '../components/ui/button';
export function Bookings() {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi('/bookings', {
    page,
    limit: 15,
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORKSPACE / BOOKINGS</div>
          <h1>Bookings</h1>
          <p>Agreed services and pricing, preserved from the day of booking.</p>
        </div>
        <Button asChild>
          <Link to="/rental-services">
            <Plus size={16} />
            Book a service
          </Link>
        </Button>
      </div>
      <section className="panel">
        <div className="section-heading">
          <h2>All bookings</h2>
          <span className="count-pill">{data?.pagination.total || 0}</span>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : data?.items.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Farmer</th>
                    <th>Service</th>
                    <th>Start</th>
                    <th>Agreed rate</th>
                    <th>Quantity</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((b) => (
                    <tr key={b._id}>
                      <td className="primary-cell">{b.number}</td>
                      <td>
                        <Link to={`/farmers/${b.farmer?._id}`}>
                          {b.farmer?.name}
                        </Link>
                      </td>
                      <td>{b.service?.name}</td>
                      <td>{datetime(b.startAt)}</td>
                      <td>
                        {money(b.agreedRatePaise)} / {b.rateUnit}
                      </td>
                      <td>{b.quantity}</td>
                      <td>
                        <Badge>{b.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={data.pagination} onChange={setPage} />
          </>
        ) : (
          <EmptyState
            title="Plan your first service"
            description="Open a rental service and choose Create booking. Agreed prices are saved with each booking."
            action={
              <Button variant="outline" asChild>
                <Link to="/rental-services">View rental services</Link>
              </Button>
            }
          />
        )}
      </section>
    </>
  );
}
