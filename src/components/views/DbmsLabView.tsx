import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileCode2,
  GitBranch,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser } from '../../types';
import { StatusTag } from '../StatusTag';

interface SchemaInfo {
  tables: { table_name: string; column_count: number; approx_rows: number }[];
  foreignKeys: {
    source_table: string;
    source_column: string;
    target_table: string;
    target_column: string;
    delete_rule: string;
  }[];
  triggers: {
    trigger_name: string;
    table_name: string;
    action_timing: string;
    event_manipulation: string;
  }[];
  functions: { routine_name: string; return_type: string }[];
  views: { name: string; description: string }[];
  queryDemos: { key: string; title: string; category: string; description: string; sql: string }[];
}

interface DbmsLabViewProps {
  currentUser: AuthUser;
}

export function DbmsLabView({ currentUser }: DbmsLabViewProps) {
  const [subTab, setSubTab] = useState<'schema' | 'views' | 'queries' | 'transactions' | 'sql'>('schema');
  const [schemaInfo, setSchemaInfo] = useState<SchemaInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedView, setSelectedView] = useState('vw_blood_inventory_summary');
  const [viewResult, setViewResult] = useState<{
    viewName: string;
    description: string;
    durationMs: number;
    rows: Record<string, unknown>[];
  } | null>(null);
  const [runningView, setRunningView] = useState(false);

  const [selectedQueryKey, setSelectedQueryKey] = useState('join_hospital_requests');
  const [queryResult, setQueryResult] = useState<{
    title: string;
    sql: string;
    durationMs: number;
    rows: Record<string, unknown>[];
  } | null>(null);
  const [runningQuery, setRunningQuery] = useState(false);

  const [rollbackResult, setRollbackResult] = useState<{
    beforeCount: number;
    afterCount: number;
    steps: { step: string; status: string; detail: string }[];
  } | null>(null);
  const [testingRollback, setTestingRollback] = useState(false);

  const [riResult, setRiResult] = useState<{
    blocked: boolean;
    sqlStatement?: string;
    hospitalName?: string;
    pgCode?: string;
    constraint?: string;
    detail?: string;
    message?: string;
  } | null>(null);
  const [testingRi, setTestingRi] = useState(false);

  const [sqlFiles, setSqlFiles] = useState<{ name: string; content: string }[]>([]);
  const [activeSqlFile, setActiveSqlFile] = useState('schema.sql');

  const canRunWriteTests = currentUser.role === 'Administrator';

  useEffect(() => {
    const loadSchema = async () => {
      setLoading(true);
      setError(null);
      try {
        const [infoRes, filesRes] = await Promise.all([
          apiRequest<SchemaInfo>('/api/dbms/schema-info'),
          apiRequest<{ files: { name: string; content: string }[] }>('/api/dbms/sql-files'),
        ]);
        setSchemaInfo(infoRes);
        setSqlFiles(filesRes.files);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to inspect PostgreSQL schema.');
      } finally {
        setLoading(false);
      }
    };
    loadSchema();
  }, []);

  const runViewQuery = async (viewName: string) => {
    setSelectedView(viewName);
    setRunningView(true);
    setError(null);
    try {
      const res = await apiRequest<{
        viewName: string;
        description: string;
        durationMs: number;
        rows: Record<string, unknown>[];
      }>(`/api/dbms/view/${viewName}`);
      setViewResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to query view.');
    } finally {
      setRunningView(false);
    }
  };

  const runDemoQuery = async (key: string) => {
    setSelectedQueryKey(key);
    setRunningQuery(true);
    setError(null);
    try {
      const res = await apiRequest<{
        title: string;
        sql: string;
        durationMs: number;
        rows: Record<string, unknown>[];
      }>('/api/dbms/query-demo', {
        method: 'POST',
        body: JSON.stringify({ queryKey: key }),
      });
      setQueryResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to run query demonstration.');
    } finally {
      setRunningQuery(false);
    }
  };

  const handleTestRollback = async () => {
    setTestingRollback(true);
    setError(null);
    try {
      const res = await apiRequest<{
        beforeCount: number;
        afterCount: number;
        steps: { step: string; status: string; detail: string }[];
      }>('/api/dbms/test-rollback', { method: 'POST' });
      setRollbackResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Rollback simulation failed.');
    } finally {
      setTestingRollback(false);
    }
  };

  const handleTestReferentialIntegrity = async () => {
    setTestingRi(true);
    setError(null);
    try {
      const res = await apiRequest<{
        blocked: boolean;
        sqlStatement?: string;
        hospitalName?: string;
        pgCode?: string;
        constraint?: string;
        detail?: string;
        message?: string;
      }>('/api/dbms/test-referential-integrity', { method: 'POST' });
      setRiResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Referential integrity test failed.');
    } finally {
      setTestingRi(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2 bg-white border border-[#E9DDE1] rounded-2xl">
        <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
        <span>Querying PostgreSQL information_schema...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">DBMS Lab &amp; Professor Review Console</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Live verification of 3NF tables, foreign keys, views, joins, aggregates, triggers, transactions, and rollbacks
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-4 py-3 text-xs text-[#A8272E] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#F3E5E7] border border-[#E5D3D9] rounded-2xl w-fit">
        {[
          { id: 'schema', label: '1. Tables & Foreign Keys', icon: Table2 },
          { id: 'views', label: '2. PostgreSQL Views', icon: Layers },
          { id: 'queries', label: '3. Joins, Aggregates & Subqueries', icon: Database },
          { id: 'transactions', label: '4. Triggers, Rollback & Integrity', icon: RotateCcw },
          { id: 'sql', label: '5. SQL Source Scripts', icon: FileCode2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#542B3A] text-white shadow-xs'
                  : 'text-[#542B3A] hover:bg-white/60'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Tables & FK Explorer */}
      {subTab === 'schema' && schemaInfo && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
            <div className="px-5 py-3.5 border-b border-[#E9DDE1] bg-[#FAF6F2]">
              <h3 className="text-sm font-bold text-[#24171C]">Normalized 3NF Tables ({schemaInfo.tables.length})</h3>
              <p className="text-xs text-[#7B646C]">Queried live from PostgreSQL information_schema.tables</p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-2.5 px-4">Table Name</th>
                  <th className="py-2.5 px-4 text-right">Columns</th>
                  <th className="py-2.5 px-4 text-right">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {schemaInfo.tables.map((t) => (
                  <tr key={t.table_name} className="hover:bg-[#FAF6F2]">
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#24171C]">{t.table_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5E4B52]">{t.column_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#542B3A]">{t.approx_rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
            <div className="px-5 py-3.5 border-b border-[#E9DDE1] bg-[#FAF6F2] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#24171C]">Foreign Key Relationships ({schemaInfo.foreignKeys.length})</h3>
                <p className="text-xs text-[#7B646C]">Referential integrity rules across all 12 tables</p>
              </div>
              <GitBranch className="h-4 w-4 text-[#542B3A]" />
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E9DDE1] text-[#5E4B52] sticky top-0 bg-white">
                  <tr>
                    <th className="py-2.5 px-4">Child Table.Column</th>
                    <th className="py-2.5 px-4">Parent Table.Column</th>
                    <th className="py-2.5 px-4">ON DELETE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6ECEF] font-mono text-[11px]">
                  {schemaInfo.foreignKeys.map((fk, idx) => (
                    <tr key={idx} className="hover:bg-[#FAF6F2]">
                      <td className="py-2 px-4 text-[#24171C]">{fk.source_table}.{fk.source_column}</td>
                      <td className="py-2 px-4 text-[#542B3A] font-medium">{fk.target_table}.{fk.target_column}</td>
                      <td className="py-2 px-4">
                        <StatusTag label={fk.delete_rule} tone={fk.delete_rule === 'RESTRICT' ? 'warning' : 'neutral'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. PostgreSQL Views */}
      {subTab === 'views' && schemaInfo && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {schemaInfo.views.map((v) => (
              <button
                key={v.name}
                type="button"
                onClick={() => runViewQuery(v.name)}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  selectedView === v.name && viewResult
                    ? 'border-[#542B3A] bg-[#F3E5E7]/60 shadow-sm'
                    : 'border-[#E9DDE1] bg-white hover:border-[#C58F9D]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#542B3A]">{v.name}</span>
                  <Play className="h-3.5 w-3.5 text-[#C58F9D] shrink-0" />
                </div>
                <p className="text-[11px] text-[#5E4B52] mt-1.5 leading-relaxed">{v.description}</p>
              </button>
            ))}
          </div>

          {runningView ? (
            <div className="p-8 text-center text-sm text-[#7B646C] bg-white border border-[#E9DDE1] rounded-2xl">
              Executing <code className="font-mono text-[#542B3A]">SELECT * FROM {selectedView}</code>...
            </div>
          ) : viewResult && (
            <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
              <div className="px-5 py-3.5 border-b border-[#E9DDE1] flex items-center justify-between bg-[#FAF6F2]">
                <div>
                  <span className="font-mono text-xs font-bold text-[#542B3A]">SELECT * FROM {viewResult.viewName}</span>
                  <span className="ml-3 text-xs text-[#7B646C]">
                    {viewResult.rows.length} row(s) · {viewResult.durationMs} ms
                  </span>
                </div>
              </div>
              <DynamicResultTable rows={viewResult.rows} />
            </div>
          )}
        </div>
      )}

      {/* 3. Joins, Aggregates & Subqueries */}
      {subTab === 'queries' && schemaInfo && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {schemaInfo.queryDemos.map((q) => (
              <button
                key={q.key}
                type="button"
                onClick={() => runDemoQuery(q.key)}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  selectedQueryKey === q.key && queryResult
                    ? 'border-[#542B3A] bg-[#F3E5E7]/60 shadow-sm'
                    : 'border-[#E9DDE1] bg-white hover:border-[#C58F9D]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#542B3A]">{q.category}</span>
                  <Play className="h-3.5 w-3.5 text-[#C58F9D]" />
                </div>
                <div className="text-sm font-bold text-[#24171C] mt-1">{q.title}</div>
                <p className="text-xs text-[#7B646C] mt-1">{q.description}</p>
              </button>
            ))}
          </div>

          {runningQuery ? (
            <div className="p-8 text-center text-sm text-[#7B646C] bg-white border border-[#E9DDE1] rounded-2xl">
              Running PostgreSQL query...
            </div>
          ) : queryResult && (
            <div className="space-y-4">
              <div className="bg-[#24171C] text-[#FAF6F2] rounded-2xl p-4 overflow-x-auto">
                <div className="flex items-center justify-between text-xs text-[#C58F9D] mb-2">
                  <span>Executed SQL ({queryResult.durationMs} ms)</span>
                  <span>{queryResult.rows.length} rows returned</span>
                </div>
                <pre className="font-mono text-xs leading-relaxed text-[#F3E5E7]">{queryResult.sql}</pre>
              </div>
              <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
                <DynamicResultTable rows={queryResult.rows} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Triggers, Rollback & Referential Integrity */}
      {subTab === 'transactions' && schemaInfo && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E9DDE1] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#24171C]">Transaction &amp; Rollback Demonstration</h3>
                  <p className="text-xs text-[#7B646C] mt-0.5">
                    Executes <code className="font-mono text-[#542B3A]">BEGIN</code>, performs a preliminary write, intentionally triggers{' '}
                    <code className="font-mono text-[#542B3A]">trg_prevent_expired_unit_allocation</code>, executes{' '}
                    <code className="font-mono text-[#542B3A]">ROLLBACK</code>, and verifies zero partial commits.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestRollback}
                disabled={!canRunWriteTests || testingRollback}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-50"
              >
                {testingRollback ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5 text-[#C58F9D]" />}
                <span>Run Live Rollback Simulation</span>
              </button>
              {!canRunWriteTests && (
                <p className="text-[11px] text-[#8F5212]">Sign in as an Administrator to execute live transaction and referential integrity tests.</p>
              )}

              {rollbackResult && (
                <div className="space-y-2 pt-2 border-t border-[#F3E5E7]">
                  {rollbackResult.steps.map((st, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border p-2.5 text-xs ${
                        st.status === 'error'
                          ? 'border-[#F4C4C7] bg-[#FDF0F1] text-[#A8272E]'
                          : st.status === 'rolled_back'
                            ? 'border-[#F2D9B3] bg-[#FDF5EA] text-[#8F5212]'
                            : 'border-[#C5E3D3] bg-[#EEF7F2] text-[#185D43]'
                      }`}
                    >
                      <div className="font-semibold">{st.step}</div>
                      <div className="mt-0.5 font-mono text-[11px]">{st.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E9DDE1] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
              <div>
                <h3 className="text-base font-bold text-[#24171C]">Referential Integrity (ON DELETE RESTRICT)</h3>
                <p className="text-xs text-[#7B646C] mt-0.5">
                  Attempts to delete a parent <code className="font-mono text-[#542B3A]">hospitals</code> row referenced by child{' '}
                  <code className="font-mono text-[#542B3A]">blood_requests</code> rows to prove foreign key enforcement.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestReferentialIntegrity}
                disabled={!canRunWriteTests || testingRi}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D94B52] hover:bg-[#C23B42] text-white text-xs font-semibold disabled:opacity-50"
              >
                {testingRi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                <span>Test Foreign Key Protection</span>
              </button>

              {riResult && (
                <div className="rounded-xl border border-[#E9DDE1] bg-[#FAF6F2] p-3.5 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-[#185D43]">
                    <CheckCircle2 className="h-4 w-4 text-[#1E7F5C]" />
                    <span>
                      {riResult.blocked
                        ? `Deletion blocked by PostgreSQL (${riResult.pgCode})`
                        : riResult.message}
                    </span>
                  </div>
                  {riResult.sqlStatement && (
                    <div className="font-mono text-[11px] bg-[#24171C] text-[#FAF6F2] p-2.5 rounded-lg">
                      {riResult.sqlStatement}
                    </div>
                  )}
                  {riResult.detail && <div className="text-[#453239]">{riResult.detail}</div>}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
              <div className="px-4 py-3 border-b border-[#E9DDE1] bg-[#FAF6F2] text-xs font-bold text-[#24171C]">
                Installed PostgreSQL Triggers ({schemaInfo.triggers.length})
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-[#F6ECEF] text-xs">
                {schemaInfo.triggers.map((tr, i) => (
                  <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#24171C]">{tr.trigger_name}</span>
                    <span className="font-mono text-[11px] text-[#7B646C]">
                      {tr.action_timing} {tr.event_manipulation} ON {tr.table_name}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
              <div className="px-4 py-3 border-b border-[#E9DDE1] bg-[#FAF6F2] text-xs font-bold text-[#24171C]">
                Installed PL/pgSQL Functions ({schemaInfo.functions.length})
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-[#F6ECEF] text-xs">
                {schemaInfo.functions.map((fn, i) => (
                  <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#542B3A]">{fn.routine_name}()</span>
                    <span className="font-mono text-[11px] text-[#7B646C]">returns {fn.return_type}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. SQL Source Scripts */}
      {subTab === 'sql' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#F3E5E7] border border-[#E5D3D9] rounded-xl w-fit">
            {sqlFiles.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => setActiveSqlFile(f.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium ${
                  activeSqlFile === f.name ? 'bg-[#542B3A] text-white shadow-xs' : 'text-[#542B3A] hover:bg-white/60'
                }`}
              >
                database/{f.name}
              </button>
            ))}
          </div>
          <pre className="bg-[#24171C] text-[#FAF6F2] rounded-2xl p-5 text-xs font-mono overflow-x-auto max-h-[60vh] leading-relaxed">
            {sqlFiles.find((f) => f.name === activeSqlFile)?.content || ''}
          </pre>
        </div>
      )}
    </div>
  );
}

function DynamicResultTable({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows || rows.length === 0) {
    return <div className="p-6 text-center text-xs text-[#7B646C]">Query returned 0 rows.</div>;
  }
  const columns = Object.keys(rows[0]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
          <tr>
            {columns.map((col) => (
              <th key={col} className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F6ECEF]">
          {rows.map((row, idx) => (
            <tr key={idx} className="hover:bg-[#FAF6F2]">
              {columns.map((col) => {
                const val = row[col];
                const display =
                  val === null || val === undefined
                    ? 'NULL'
                    : typeof val === 'object'
                      ? JSON.stringify(val)
                      : String(val);
                return (
                  <td key={col} className="py-2 px-3 font-mono tabular-nums text-[11px] text-[#24171C] whitespace-nowrap max-w-xs truncate">
                    {display}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
