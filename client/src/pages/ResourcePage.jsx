import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Eye, Archive, SlidersHorizontal } from 'lucide-react';
import { modules } from '../modules/config';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../components/ui/dialog';
import { ResourceForm } from '../components/ResourceForm';
import { ReferenceSelect } from '../components/ReferenceSelect';
import {
  Badge,
  EmptyState,
  ErrorState,
  Loading,
  Pagination,
  SearchInput,
} from '../components/common';
const cell = (record, path) =>
  path.split('.').reduce((value, key) => value?.[key], record);
export function ResourcePage({ resource }) {
  const config = modules[resource];
  const navigate = useNavigate();
  const canWrite = useAuth((s) => s.can(`${resource}:write`));
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const params = {
    search,
    page,
    limit: 15,
    ...(filter
      ? resource === 'equipment'
        ? { status: filter }
        : { village: filter }
      : {}),
  };
  const { data, loading, error, reload } = useApi(`/${resource}`, params);
  const toast = useToasts((s) => s.add);
  function resetSearch(value) {
    setSearch(value);
    setPage(1);
  }
  async function deactivate() {
    setBusy(true);
    try {
      await api.delete(`/${resource}/${deleting._id}`);
      toast(`${config.singular} deactivated.`);
      setDeleting(null);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            WORKSPACE / {config.title.toUpperCase()}
          </div>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        {canWrite && (
          <Button onClick={() => setEditor({})}>
            <Plus size={17} />
            Add {config.singular}
          </Button>
        )}
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <div className="table-title">
            All {config.title.toLowerCase()}{' '}
            {data && (
              <span className="count-pill">{data.pagination.total}</span>
            )}
          </div>
          <div className="table-filters">
            <SearchInput
              value={search}
              onChange={resetSearch}
              placeholder={`Search ${config.title.toLowerCase()}…`}
            />
            {resource === 'farmers' && (
              <ReferenceSelect
                resource="villages"
                label="Village filter"
                value={filter}
                onChange={(v) => {
                  setFilter(v);
                  setPage(1);
                }}
              />
            )}
            {resource === 'equipment' && (
              <label className="status-filter">
                <SlidersHorizontal size={16} />
                <select
                  aria-label="Filter equipment status"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {[
                    'Available',
                    'Reserved',
                    'In Use',
                    'Under Maintenance',
                    'Out of Service',
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : data?.items.length ? (
          <>
            <div className="table-scroll" aria-busy={loading}>
              <table>
                <thead>
                  <tr>
                    {config.columns.map(([, label]) => (
                      <th key={label}>{label}</th>
                    ))}
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((record) => (
                    <tr key={record._id}>
                      {config.columns.map(([path, , format, type], i) => {
                        const value = cell(record, path);
                        const display = format ? format(value) : (value ?? '—');
                        return (
                          <td
                            key={path}
                            className={i === 0 ? 'primary-cell' : ''}
                          >
                            {type === 'badge' ? (
                              <Badge>{display}</Badge>
                            ) : (
                              display
                            )}
                          </td>
                        );
                      })}
                      <td>
                        <div className="row-actions">
                          {resource !== 'users' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="View profile and history"
                              aria-label={`View ${record.name || record.identifier || record.code}`}
                              onClick={() =>
                                navigate(`/${resource}/${record._id}`)
                              }
                            >
                              <Eye size={16} />
                            </Button>
                          )}
                          {canWrite && (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={`Edit ${record.name || record.identifier || record.code}`}
                                onClick={() => setEditor(record)}
                              >
                                <Pencil size={15} />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={`Deactivate ${record.name || record.identifier || record.code}`}
                                onClick={() => setDeleting(record)}
                              >
                                <Archive size={15} />
                              </Button>
                            </>
                          )}
                        </div>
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
            title={
              search || filter
                ? 'No matching records'
                : `Your ${config.title.toLowerCase()} start here`
            }
            description={
              search || filter
                ? 'Try another search or clear your filters.'
                : `Add a ${config.singular} to start building your workspace.`
            }
            action={
              canWrite &&
              !search &&
              !filter && (
                <Button variant="outline" onClick={() => setEditor({})}>
                  <Plus size={16} />
                  Add {config.singular}
                </Button>
              )
            }
          />
        )}
      </section>
      {editor && (
        <ResourceForm
          resource={resource}
          config={config}
          record={editor._id ? editor : null}
          onClose={() => setEditor(null)}
          onSaved={reload}
        />
      )}
      {deleting && (
        <Dialog
          open
          onOpenChange={(open) => !open && !busy && setDeleting(null)}
        >
          <DialogContent>
            <DialogTitle className="dialog-title">
              Deactivate {config.singular}?
            </DialogTitle>
            <DialogDescription className="dialog-description">
              {deleting.name || deleting.identifier || deleting.code} will be
              removed from active lists. Historical records are retained. Linked
              active records may prevent deactivation.
            </DialogDescription>
            <div className="dialog-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setDeleting(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={deactivate}
              >
                {busy ? 'Deactivating…' : 'Deactivate'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
