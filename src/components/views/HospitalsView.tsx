import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, BloodRequestRow, HospitalRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

interface HospitalsViewProps {
  currentUser: AuthUser;
}

export function HospitalsView({ currentUser }: HospitalsViewProps) {
  const [hospitals, setHospitals] = useState<HospitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HospitalRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    hospital_name: '',
    registration_number: '',
    email: '',
    phone: '',
    address_line: '',
    city: '',
    state: '',
    postal_code: '',
    emergency_contact_name: '',
    is_active: true,
  });

  const [reqDrawerOpen, setReqDrawerOpen] = useState(false);
  const [selectedHosp, setSelectedHosp] = useState<HospitalRow | null>(null);
  const [hospRequests, setHospRequests] = useState<BloodRequestRow[]>([]);
  const [loadingReqs, setLoadingReqs] = useState(false);

  const isAdmin = currentUser.role === 'Administrator';

  const fetchHospitals = async () => {
    setLoading(true);
    setError(null);
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<{ hospitals: HospitalRow[] }>(`/api/hospitals${q}`);
      setHospitals(res.hospitals);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load hospitals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHospitals();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      hospital_name: '',
      registration_number: `HOSP-REG-${Date.now().toString().slice(-5)}`,
      email: '',
      phone: '',
      address_line: '',
      city: '',
      state: '',
      postal_code: '',
      emergency_contact_name: '',
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (h: HospitalRow) => {
    setEditing(h);
    setForm({
      hospital_name: h.hospital_name,
      registration_number: h.registration_number,
      email: h.email,
      phone: h.phone,
      address_line: h.address_line,
      city: h.city,
      state: h.state,
      postal_code: h.postal_code,
      emergency_contact_name: h.emergency_contact_name,
      is_active: h.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      if (editing) {
        await apiRequest(`/api/hospitals/${editing.hospital_id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setBanner(`Updated hospital ${form.hospital_name}.`);
      } else {
        await apiRequest('/api/hospitals', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setBanner(`Registered hospital ${form.hospital_name}.`);
      }
      setModalOpen(false);
      fetchHospitals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save hospital.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (h: HospitalRow) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/hospitals/${h.hospital_id}`, { method: 'DELETE' });
      setBanner(`Deleted hospital ${h.hospital_name}.`);
      fetchHospitals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete blocked by foreign key constraint.');
    }
  };

  const openRequestsModal = async (h: HospitalRow) => {
    setSelectedHosp(h);
    setReqDrawerOpen(true);
    setLoadingReqs(true);
    try {
      const res = await apiRequest<{ requests: BloodRequestRow[] }>(`/api/hospitals/${h.hospital_id}/requests`);
      setHospRequests(res.requests);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to fetch hospital requests.');
    } finally {
      setLoadingReqs(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Hospital Network Directory</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Registered clinical partners, emergency contacts, and associated request load
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Register Hospital</span>
          </button>
        )}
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
          fetchHospitals();
        }}
        className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]"
      >
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hospitals by name, registration number, or city..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold">
          Search
        </button>
      </form>

      {loading ? (
        <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2 bg-white border border-[#E9DDE1] rounded-2xl">
          <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
          <span>Loading hospitals...</span>
        </div>
      ) : hospitals.length === 0 ? (
        <div className="p-10 text-center text-sm text-[#7B646C] bg-white border border-[#E9DDE1] rounded-2xl">
          No hospitals found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hospitals.map((h) => (
            <div
              key={h.hospital_id}
              className="bg-white border border-[#E9DDE1] hover:border-[#C58F9D] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] transition-all duration-200"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F3E5E7] text-[#542B3A] flex items-center justify-center shrink-0">
                      <Building2 className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#24171C]">{h.hospital_name}</h3>
                      <div className="text-xs font-mono text-[#7B646C] mt-0.5">{h.registration_number}</div>
                    </div>
                  </div>
                  <StatusTag label={h.is_active ? 'Active' : 'Inactive'} tone={h.is_active ? 'success' : 'neutral'} />
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#5E4B52]">
                  <div>
                    <span className="text-[#9E8790]">Emergency Contact:</span>{' '}
                    <span className="font-medium text-[#24171C]">{h.emergency_contact_name}</span>
                  </div>
                  <div>
                    <span className="text-[#9E8790]">Phone:</span>{' '}
                    <span className="font-mono text-[#24171C]">{h.phone}</span>
                  </div>
                  <div>
                    <span className="text-[#9E8790]">Email:</span>{' '}
                    <span className="text-[#24171C]">{h.email}</span>
                  </div>
                  <div>
                    <span className="text-[#9E8790]">Location:</span>{' '}
                    <span className="text-[#24171C]">{h.city}, {h.state} {h.postal_code}</span>
                  </div>
                </div>
                <p className="text-xs text-[#7B646C] mt-2">{h.address_line}</p>
              </div>

              <div className="pt-3 border-t border-[#F3E5E7] flex items-center justify-between gap-2 text-xs">
                <div className="font-mono tabular-nums text-[#5E4B52]">
                  Requests: <strong className="text-[#24171C]">{h.total_requests ?? 0}</strong> total ·{' '}
                  <strong className="text-[#D94B52]">{h.open_requests ?? 0}</strong> open
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openRequestsModal(h)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#F3E5E7]/60 font-medium text-[#542B3A]"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-[#C58F9D]" />
                    <span>Requests</span>
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(h)}
                        aria-label={`Edit ${h.hospital_name}`}
                        className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#F3E5E7]/60 text-[#542B3A]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(h)}
                        aria-label={`Delete ${h.hospital_name}`}
                        className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#FDF0F1] hover:text-[#D94B52] text-[#7B646C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Hospital: ${editing.hospital_name}` : 'Register Partner Hospital'}
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Hospital Name *</label>
            <input
              required
              value={form.hospital_name}
              onChange={(e) => setForm({ ...form, hospital_name: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Registration Number *</label>
            <input
              required
              value={form.registration_number}
              onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Emergency Contact Person *</label>
            <input
              required
              value={form.emergency_contact_name}
              onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Email *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Phone *</label>
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Street Address *</label>
            <input
              required
              value={form.address_line}
              onChange={(e) => setForm({ ...form, address_line: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">City *</label>
            <input
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">State *</label>
            <input
              required
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Postal Code *</label>
            <input
              required
              value={form.postal_code}
              onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div className="flex items-center pt-5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#453239]">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="rounded border-[#DECED3] accent-[#542B3A]"
              />
              <span>Facility Active</span>
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Hospital' : 'Register Hospital'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={reqDrawerOpen}
        onClose={() => setReqDrawerOpen(false)}
        title={selectedHosp ? `Blood Requests · ${selectedHosp.hospital_name}` : 'Requests'}
        maxWidth="xl"
      >
        {loadingReqs ? (
          <div className="py-6 text-center text-sm text-[#7B646C]">Loading requests...</div>
        ) : hospRequests.length === 0 ? (
          <div className="py-6 text-center text-sm text-[#7B646C]">No blood requests submitted by this hospital.</div>
        ) : (
          <table className="w-full text-left text-xs border border-[#E9DDE1] rounded-xl overflow-hidden">
            <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
              <tr>
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Patient</th>
                <th className="py-2.5 px-3">Required</th>
                <th className="py-2.5 px-3 text-right">Fulfilled</th>
                <th className="py-2.5 px-3">Urgency</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F6ECEF]">
              {hospRequests.map((r) => (
                <tr key={r.request_id}>
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#24171C]">{r.request_code}</td>
                  <td className="py-2.5 px-3">{r.patient_reference}</td>
                  <td className="py-2.5 px-3 font-mono">{r.required_blood_group} · {r.component_type}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.quantity_fulfilled}/{r.quantity_requested}</td>
                  <td className="py-2.5 px-3"><StatusTag label={r.urgency} /></td>
                  <td className="py-2.5 px-3"><StatusTag label={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}
