import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, BloodAllocationLedgerRow, OrganAllocationRow } from '../../types';
import { StatusTag } from '../StatusTag';

interface AllocationsViewProps {
  currentUser: AuthUser;
}

export function AllocationsView({ currentUser }: AllocationsViewProps) {
  const isHospitalStaff = currentUser.role === 'Hospital Staff';
  const canUpdateStatus = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';
  const [bloodAllocations, setBloodAllocations] = useState<BloodAllocationLedgerRow[]>([]);
  const [organAllocations, setOrganAllocations] = useState<OrganAllocationRow[]>([]);
  const [tab, setTab] = useState<'blood' | 'organ'>('blood');
  const effectiveTab = isHospitalStaff ? 'blood' : tab;
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const fetchAllocations = async () => {
    setLoading(true);
    setError(null);
    try {
      const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiRequest<{
        bloodAllocations: BloodAllocationLedgerRow[];
        organAllocations: OrganAllocationRow[];
      }>(`/api/allocations${q}`);
      setBloodAllocations(res.bloodAllocations);
      setOrganAllocations(isHospitalStaff ? [] : res.organAllocations);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError('Access denied (HTTP 403): You do not have permission to view these allocation records.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to load allocation history.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllocations();
  }, [statusFilter]);

  const handleStatusChange = async (allocationId: number, status: string) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/allocations/blood/${allocationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBanner(
        status === 'Returned' || status === 'Cancelled'
          ? `Allocation #${allocationId} marked ${status}; inventory unit and request count restored in transaction.`
          : `Allocation #${allocationId} updated to ${status}.`
      );
      fetchAllocations();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError('Access denied (HTTP 403): You do not have permission to update allocation status.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to update allocation status.');
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Allocation History &amp; Dispatch Ledger</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            {isHospitalStaff
              ? 'Blood allocation traceability for your assigned hospital requests'
              : (
                <>
                  5-table joined traceability from <code className="font-mono text-[#542B3A]">vw_allocation_ledger</code>
                </>
              )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isHospitalStaff && (
            <div className="flex items-center gap-1 p-1 bg-[#F3E5E7] border border-[#E5D3D9] rounded-xl">
              <button
                type="button"
                onClick={() => setTab('blood')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  effectiveTab === 'blood' ? 'bg-[#542B3A] text-white shadow-xs' : 'text-[#542B3A] hover:bg-white/60'
                }`}
              >
                Blood Allocations ({bloodAllocations.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('organ')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  effectiveTab === 'organ' ? 'bg-[#542B3A] text-white shadow-xs' : 'text-[#542B3A] hover:bg-white/60'
                }`}
              >
                Organ Allocations ({organAllocations.length})
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={fetchAllocations}
            className="p-2 rounded-xl border border-[#E9DDE1] bg-white hover:bg-[#F3E5E7]/50 text-[#542B3A]"
            aria-label="Refresh allocations"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-[#C5E3D3] bg-[#EEF7F2] px-4 py-3 text-xs text-[#185D43] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#1E7F5C] shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-4 py-3 text-xs text-[#A8272E] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {effectiveTab === 'blood' && (
        <div className="bg-white border border-[#E9DDE1] rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]">
          <span className="text-xs font-medium text-[#5E4B52]">Filter Blood Allocation Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-[#DECED3] rounded-xl px-3 py-1.5 bg-white text-[#453239]"
          >
            <option value="">All Statuses</option>
            <option value="Allocated">Allocated</option>
            <option value="Dispatched">Dispatched</option>
            <option value="Transfused">Transfused</option>
            <option value="Returned">Returned</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>
      )}

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading allocation history...</span>
          </div>
        ) : effectiveTab === 'blood' ? (
          bloodAllocations.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#7B646C]">No blood allocations recorded.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Request &amp; Unit</th>
                    <th className="py-3 px-4 font-semibold">Hospital</th>
                    {!isHospitalStaff && <th className="py-3 px-4 font-semibold">Staff Member</th>}
                    <th className="py-3 px-4 font-semibold">Allocated At</th>
                    <th className="py-3 px-4 font-semibold">Status &amp; Remarks</th>
                    {canUpdateStatus && <th className="py-3 px-4 font-semibold text-right">Workflow</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6ECEF]">
                  {bloodAllocations.map((a) => (
                    <tr key={a.allocation_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#24171C]">
                          {a.request_code} → {a.unit_code}
                        </div>
                        <div className="text-[11px] text-[#5E4B52] mt-0.5">
                          <span className="font-mono font-bold text-[#542B3A]">{a.blood_group}</span> · {a.component_type} · {a.patient_reference}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#24171C]">{a.hospital_name}</div>
                        <div className="text-[11px] text-[#7B646C]">{a.hospital_city}</div>
                      </td>
                      {!isHospitalStaff && (
                        <td className="py-3 px-4 text-[#453239]">
                          <div>{a.allocated_by_name || 'System'}</div>
                          <div className="text-[11px] text-[#9E8790]">{a.allocated_by_role || ''}</div>
                        </td>
                      )}
                      <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#7B646C]">
                        {new Date(a.allocated_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 max-w-[240px]">
                        <StatusTag label={a.status} />
                        {a.remarks && <div className="text-[11px] text-[#7B646C] mt-1 truncate">{a.remarks}</div>}
                      </td>
                      {canUpdateStatus && (
                        <td className="py-3 px-4 text-right">
                          <select
                            aria-label={`Update allocation ${a.allocation_id} status`}
                            value={a.status}
                            onChange={(e) => handleStatusChange(a.allocation_id, e.target.value)}
                            className="border border-[#DECED3] rounded-lg px-2 py-1 text-xs bg-white text-[#453239]"
                          >
                            <option value="Allocated">Allocated</option>
                            <option value="Dispatched">Dispatched</option>
                            <option value="Transfused">Transfused</option>
                            <option value="Returned">Returned</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : organAllocations.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">
            No organ allocations recorded yet. Allocate a match from the Organ Matching board.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donor → Recipient</th>
                  <th className="py-3 px-4 font-semibold">Organ &amp; Blood Group</th>
                  <th className="py-3 px-4 font-semibold">Hospital</th>
                  <th className="py-3 px-4 font-semibold">Allocated By</th>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {organAllocations.map((oa) => (
                  <tr key={oa.organ_allocation_id} className="hover:bg-[#FAF6F2]/70">
                    <td className="py-3 px-4 font-mono">
                      {oa.donor_code} → {oa.recipient_code}
                      <div className="text-[11px] font-sans text-[#7B646C]">{oa.patient_reference}</div>
                    </td>
                    <td className="py-3 px-4">
                      <strong>{oa.organ_type}</strong> · <span className="font-mono font-bold text-[#542B3A]">{oa.donor_blood_group}</span>
                    </td>
                    <td className="py-3 px-4 text-[#453239]">{oa.hospital_name}</td>
                    <td className="py-3 px-4 text-[#453239]">{oa.allocated_by_name || 'System'}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#7B646C]">
                      {new Date(oa.allocated_at).toLocaleString()}
                    </td>
                    <td className="py-3 px-4"><StatusTag label={oa.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
