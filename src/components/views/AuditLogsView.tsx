import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, Loader2, RefreshCw, Search } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuditLogRow } from '../../types';
import { StatusTag } from '../StatusTag';

export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionType, setActionType] = useState('');
  const [tableName, setTableName] = useState('');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (actionType) params.set('action_type', actionType);
      if (tableName) params.set('table_name', tableName);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ logs: AuditLogRow[] }>(`/api/audit?${params.toString()}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [actionType, tableName]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    fetchLogs();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Database Audit Trail</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Recorded database trail of insertions, updates, allocations, trigger events, and rollback tests
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E9DDE1] bg-white hover:bg-[#F3E5E7]/50 text-xs font-medium text-[#542B3A]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#C58F9D]" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-4 py-3 text-xs text-[#A8272E] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSearch} className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search summary, actor email, or table..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl"
          />
        </div>
        <select
          value={actionType}
          onChange={(e) => setActionType(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Actions</option>
          <option value="INSERT">INSERT</option>
          <option value="UPDATE">UPDATE</option>
          <option value="DELETE">DELETE</option>
          <option value="ALLOCATION">ALLOCATION</option>
          <option value="ROLLBACK_TEST">ROLLBACK_TEST</option>
          <option value="LOGIN">LOGIN</option>
          <option value="SYSTEM">SYSTEM</option>
        </select>
        <select
          value={tableName}
          onChange={(e) => setTableName(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Tables</option>
          <option value="donors">donors</option>
          <option value="donations">donations</option>
          <option value="blood_inventory">blood_inventory</option>
          <option value="blood_requests">blood_requests</option>
          <option value="blood_allocations">blood_allocations</option>
          <option value="hospitals">hospitals</option>
          <option value="organ_donors">organ_donors</option>
          <option value="organ_recipients">organ_recipients</option>
          <option value="organ_allocations">organ_allocations</option>
        </select>
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold">
          Filter
        </button>
      </form>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading audit logs...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">No audit records match your filters.</div>
        ) : (
          <div className="divide-y divide-[#F6ECEF]">
            {logs.map((log) => {
              const isExpanded = expandedId === log.log_id;
              const hasPayload = Boolean(log.old_data || log.new_data);
              return (
                <div key={log.log_id} className="p-4 hover:bg-[#FAF6F2]/70 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusTag
                          label={log.action_type}
                          tone={
                            log.action_type === 'DELETE'
                              ? 'danger'
                              : log.action_type === 'ROLLBACK_TEST'
                                ? 'warning'
                                : log.action_type === 'ALLOCATION'
                                  ? 'success'
                                  : 'info'
                          }
                        />
                        <span className="font-mono text-xs font-semibold text-[#542B3A]">{log.table_name}</span>
                        {log.record_id && (
                          <span className="font-mono text-[11px] text-[#9E8790]">#{log.record_id}</span>
                        )}
                      </div>
                      <p className="text-xs text-[#24171C] font-medium">{log.summary}</p>
                      <div className="text-[11px] text-[#7B646C]">
                        Actor: {log.actor_email || 'PostgreSQL Trigger'} ·{' '}
                        <span className="font-mono tabular-nums">{new Date(log.created_at).toLocaleString()}</span>
                      </div>
                    </div>

                    {hasPayload && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : log.log_id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#542B3A] hover:underline"
                      >
                        {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        <span>{isExpanded ? 'Hide JSONB' : 'Inspect JSONB'}</span>
                      </button>
                    )}
                  </div>

                  {isExpanded && hasPayload && (
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                      {log.old_data && (
                        <div>
                          <div className="font-semibold text-[#7B646C] mb-1">old_data</div>
                          <pre className="bg-[#24171C] text-[#FAF6F2] p-3 rounded-xl overflow-x-auto font-mono">
                            {JSON.stringify(log.old_data, null, 2)}
                          </pre>
                        </div>
                      )}
                      {log.new_data && (
                        <div>
                          <div className="font-semibold text-[#7B646C] mb-1">new_data</div>
                          <pre className="bg-[#24171C] text-[#F3E5E7] p-3 rounded-xl overflow-x-auto font-mono">
                            {JSON.stringify(log.new_data, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
