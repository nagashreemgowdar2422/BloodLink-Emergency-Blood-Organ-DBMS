import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Loader2,
  Search,
  Siren,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, BloodRequestRow, BloodUnitRow, HospitalRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const COMPONENTS = ['Whole Blood', 'Packed RBC', 'Fresh Frozen Plasma', 'Platelets', 'Cryoprecipitate'];
const URGENCIES = ['Critical', 'High', 'Medium', 'Normal'];

interface RequestsViewProps {
  currentUser: AuthUser;
}

export function RequestsView({ currentUser }: RequestsViewProps) {
  const [requests, setRequests] = useState<BloodRequestRow[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reqForm, setReqForm] = useState({
    hospital_id: currentUser.hospital_id ? String(currentUser.hospital_id) : '',
    patient_reference: '',
    required_blood_group: 'O-',
    component_type: 'Packed RBC',
    quantity_requested: '2',
    urgency: 'Critical',
    clinical_notes: '',
  });

  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [activeRequest, setActiveRequest] = useState<BloodRequestRow | null>(null);
  const [compatibleUnits, setCompatibleUnits] = useState<BloodUnitRow[]>([]);
  const [selectedUnitIds, setSelectedUnitIds] = useState<number[]>([]);
  const [allocRemarks, setAllocRemarks] = useState('');
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [allocating, setAllocating] = useState(false);

  const canAllocate = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';

  const fetchRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (urgencyFilter) params.set('urgency', urgencyFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (groupFilter) params.set('blood_group', groupFilter);

      const [reqRes, hospRes] = await Promise.all([
        apiRequest<{ requests: BloodRequestRow[] }>(`/api/requests?${params.toString()}`),
        apiRequest<{ hospitals: HospitalRow[] }>('/api/hospitals'),
      ]);
      setRequests(reqRes.requests);
      setHospitals(hospRes.hospitals);
      if (!reqForm.hospital_id && hospRes.hospitals.length > 0) {
        setReqForm((prev) => ({ ...prev, hospital_id: String(hospRes.hospitals[0].hospital_id) }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load blood requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [urgencyFilter, statusFilter, groupFilter]);

  const handleCreateRequest = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setBanner(null);
    try {
      await apiRequest('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          ...reqForm,
          hospital_id: Number(reqForm.hospital_id),
          quantity_requested: Number(reqForm.quantity_requested),
        }),
      });
      setBanner('Emergency blood request logged and prioritized in queue.');
      setCreateOpen(false);
      setReqForm({ ...reqForm, patient_reference: '', clinical_notes: '' });
      fetchRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create blood request.');
    } finally {
      setCreating(false);
    }
  };

  const openAllocationModal = async (reqRow: BloodRequestRow) => {
    setActiveRequest(reqRow);
    setAllocModalOpen(true);
    setLoadingUnits(true);
    setSelectedUnitIds([]);
    setAllocRemarks(`Allocated to ${reqRow.hospital_name} for ${reqRow.patient_reference}`);
    setError(null);
    try {
      const res = await apiRequest<{ compatibleUnits: BloodUnitRow[] }>(
        `/api/requests/${reqRow.request_id}/compatible-units`
      );
      setCompatibleUnits(res.compatibleUnits);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to check compatible inventory.');
    } finally {
      setLoadingUnits(false);
    }
  };

  const toggleUnitSelection = (unitId: number) => {
    if (!activeRequest) return;
    const maxAllowed = activeRequest.quantity_remaining;
    setSelectedUnitIds((prev) => {
      if (prev.includes(unitId)) {
        return prev.filter((id) => id !== unitId);
      }
      if (prev.length >= maxAllowed) {
        return [...prev.slice(1), unitId];
      }
      return [...prev, unitId];
    });
  };

  const handleExecuteAllocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRequest || selectedUnitIds.length === 0) return;
    setAllocating(true);
    setError(null);
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/requests/${activeRequest.request_id}/allocate`, {
        method: 'POST',
        body: JSON.stringify({
          unit_ids: selectedUnitIds,
          remarks: allocRemarks,
        }),
      });
      setBanner(res.message);
      setAllocModalOpen(false);
      fetchRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Allocation transaction failed and rolled back.');
    } finally {
      setAllocating(false);
    }
  };

  const handleCancelRequest = async (reqRow: BloodRequestRow) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/requests/${reqRow.request_id}/cancel`, { method: 'PATCH' });
      setBanner(`Cancelled request ${reqRow.request_code}.`);
      fetchRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel request.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Emergency Blood Requests &amp; Allocation</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Priority queue backed by <code className="font-mono text-[#542B3A]">vw_emergency_request_queue</code> and transactional <code className="font-mono text-[#542B3A]">fn_allocate_blood_unit</code>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D94B52] hover:bg-[#C23B42] text-white text-xs font-semibold shadow-sm transition-colors"
        >
          <Siren className="h-4 w-4" />
          <span>New Emergency Request</span>
        </button>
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchRequests();
        }}
        className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search request code, patient ref, or hospital..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl"
          />
        </div>
        <select
          value={urgencyFilter}
          onChange={(e) => setUrgencyFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Urgencies</option>
          {URGENCIES.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Partially Fulfilled">Partially Fulfilled</option>
          <option value="Fulfilled">Fulfilled</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Blood Groups</option>
          {BLOOD_GROUPS.map((bg) => (
            <option key={bg} value={bg}>{bg}</option>
          ))}
        </select>
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold">
          Filter
        </button>
      </form>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading emergency queue...</span>
          </div>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">No emergency requests match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Request &amp; Patient</th>
                  <th className="py-3 px-4 font-semibold">Hospital</th>
                  <th className="py-3 px-4 font-semibold">Required</th>
                  <th className="py-3 px-4 font-semibold text-right">Fulfillment</th>
                  <th className="py-3 px-4 font-semibold">Inventory Match</th>
                  <th className="py-3 px-4 font-semibold">Urgency / Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {requests.map((r) => {
                  const isOpen = r.status === 'Pending' || r.status === 'Partially Fulfilled';
                  return (
                    <tr key={r.request_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#24171C]">{r.request_code}</div>
                        <div className="text-[11px] text-[#7B646C] mt-0.5">Patient: {r.patient_reference}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#24171C]">{r.hospital_name}</div>
                        <div className="text-[11px] text-[#7B646C]">{r.hospital_city}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-sm text-[#542B3A] mr-1.5">{r.required_blood_group}</span>
                        <span className="text-[#453239]">{r.component_type}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span className="font-semibold text-[#24171C]">{r.quantity_fulfilled}</span>
                        <span className="text-[#9E8790]"> / {r.quantity_requested}</span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <div className="text-[#24171C]">
                          Exact: <strong>{r.exact_matching_units_available}</strong>
                        </div>
                        <div className="text-[11px] text-[#542B3A]">
                          ABO-Compat: <strong>{r.compatible_units_available ?? r.exact_matching_units_available}</strong>
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div><StatusTag label={r.urgency} /></div>
                        <div><StatusTag label={r.status} /></div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isOpen && canAllocate && (
                            <button
                              type="button"
                              onClick={() => openAllocationModal(r)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#542B3A] hover:bg-[#42202D] text-white font-semibold transition-colors"
                            >
                              <Droplets className="h-3.5 w-3.5 text-[#C58F9D]" />
                              <span>Allocate</span>
                            </button>
                          )}
                          {isOpen && (
                            <button
                              type="button"
                              onClick={() => handleCancelRequest(r)}
                              title="Cancel Request"
                              className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#FDF0F1] hover:text-[#D94B52] text-[#7B646C]"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Emergency Blood Request"
        subtitle="Logs a prioritized hospital blood requirement in PostgreSQL"
      >
        <form onSubmit={handleCreateRequest} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">
              Requesting Hospital * {currentUser.role === 'Hospital Staff' && '(Locked to your assigned hospital)'}
            </label>
            <select
              required
              disabled={currentUser.role === 'Hospital Staff'}
              value={currentUser.role === 'Hospital Staff' && currentUser.hospital_id ? String(currentUser.hospital_id) : reqForm.hospital_id}
              onChange={(e) => setReqForm({ ...reqForm, hospital_id: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white disabled:bg-[#FAF6F2] disabled:text-[#5E4B52]"
            >
              {hospitals.map((h) => (
                <option key={h.hospital_id} value={h.hospital_id}>
                  {h.hospital_name} ({h.city})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Patient Reference ID *</label>
            <input
              required
              placeholder="e.g. PAT-ER-9901"
              value={reqForm.patient_reference}
              onChange={(e) => setReqForm({ ...reqForm, patient_reference: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Urgency Level *</label>
            <select
              value={reqForm.urgency}
              onChange={(e) => setReqForm({ ...reqForm, urgency: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {URGENCIES.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Required Blood Group *</label>
            <select
              value={reqForm.required_blood_group}
              onChange={(e) => setReqForm({ ...reqForm, required_blood_group: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Component Type *</label>
            <select
              value={reqForm.component_type}
              onChange={(e) => setReqForm({ ...reqForm, component_type: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {COMPONENTS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Units Requested *</label>
            <input
              type="number"
              min={1}
              max={20}
              required
              value={reqForm.quantity_requested}
              onChange={(e) => setReqForm({ ...reqForm, quantity_requested: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Clinical Notes</label>
            <textarea
              rows={2}
              value={reqForm.clinical_notes}
              onChange={(e) => setReqForm({ ...reqForm, clinical_notes: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-xl bg-[#D94B52] hover:bg-[#C23B42] text-white text-xs font-semibold disabled:opacity-60"
            >
              {creating ? 'Submitting...' : 'Submit Emergency Request'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={allocModalOpen}
        onClose={() => setAllocModalOpen(false)}
        title={activeRequest ? `Allocate Units · ${activeRequest.request_code}` : 'Allocate Units'}
        subtitle={
          activeRequest
            ? `Needs ${activeRequest.quantity_remaining} more unit(s) of ${activeRequest.required_blood_group} ${activeRequest.component_type}`
            : ''
        }
        maxWidth="xl"
      >
        {loadingUnits ? (
          <div className="py-8 text-center text-sm text-[#7B646C]">Checking compatible non-expired stock...</div>
        ) : compatibleUnits.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <AlertCircle className="h-8 w-8 text-[#D94B52] mx-auto" />
            <p className="text-sm font-semibold text-[#24171C]">No compatible non-expired units available</p>
            <p className="text-xs text-[#7B646C]">
              PostgreSQL blocked expired or incompatible units. Add compatible stock in Blood Inventory first.
            </p>
          </div>
        ) : (
          <form onSubmit={handleExecuteAllocation} className="space-y-4">
            <div className="text-xs text-[#5E4B52]">
              Select up to <strong>{activeRequest?.quantity_remaining}</strong> compatible unit(s). Allocation runs inside an atomic{' '}
              <code className="font-mono text-[#542B3A]">BEGIN ... COMMIT</code> transaction calling <code className="font-mono text-[#542B3A]">fn_allocate_blood_unit</code>.
            </div>

            <div className="border border-[#E9DDE1] rounded-xl overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52] sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3 w-10">Pick</th>
                    <th className="py-2.5 px-3">Unit Code</th>
                    <th className="py-2.5 px-3">Blood Group</th>
                    <th className="py-2.5 px-3">Match</th>
                    <th className="py-2.5 px-3">Expiry</th>
                    <th className="py-2.5 px-3">Location</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6ECEF]">
                  {compatibleUnits.map((u) => {
                    const checked = selectedUnitIds.includes(u.unit_id);
                    return (
                      <tr
                        key={u.unit_id}
                        onClick={() => toggleUnitSelection(u.unit_id)}
                        className={`cursor-pointer ${checked ? 'bg-[#F3E5E7]' : 'hover:bg-[#FAF6F2]'}`}
                      >
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {}}
                            className="rounded border-[#DECED3] accent-[#542B3A]"
                          />
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#24171C]">{u.unit_code}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#542B3A]">{u.blood_group}</td>
                        <td className="py-2.5 px-3">
                          <StatusTag label={u.is_exact_match ? 'Exact Match' : 'ABO Compatible'} tone={u.is_exact_match ? 'success' : 'info'} />
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          {String(u.expiry_date).slice(0, 10)} ({u.days_to_expiry}d)
                        </td>
                        <td className="py-2.5 px-3 text-[#5E4B52]">{u.storage_location}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Allocation Remarks</label>
              <input
                value={allocRemarks}
                onChange={(e) => setAllocRemarks(e.target.value)}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAllocModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={allocating || selectedUnitIds.length === 0}
                className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
              >
                {allocating ? 'Committing Transaction...' : `Allocate ${selectedUnitIds.length} Unit(s)`}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
