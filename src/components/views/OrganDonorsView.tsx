import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Plus, Search, ShieldAlert } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, HospitalRow, OrganDonorRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const ORGANS = ['Kidney', 'Liver', 'Heart', 'Lung', 'Cornea', 'Pancreas'];

interface OrganDonorsViewProps {
  currentUser: AuthUser;
}

export function OrganDonorsView({ currentUser }: OrganDonorsViewProps) {
  const [donors, setDonors] = useState<OrganDonorRow[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [organFilter, setOrganFilter] = useState('');
  const [consentFilter, setConsentFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    age: '35',
    blood_group: 'O-',
    organ_type: 'Kidney',
    hospital_id: currentUser.hospital_id ? String(currentUser.hospital_id) : '',
    donor_type: 'Living',
    consent_status: 'Verified',
    hla_a: 'A*02:01',
    hla_b: 'B*44:02',
    hla_dr: 'DRB1*04:01',
    virology_cleared: true,
    compatibility_notes: '',
  });

  const isAuthorized = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';
  const canVerifyConsent = isAuthorized;

  const formatApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 403) {
      return 'Access denied (HTTP 403): Organ donor records are restricted to Administrator and Blood Bank Staff.';
    }
    return err instanceof ApiError ? err.message : fallback;
  };

  const fetchData = async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (organFilter) params.set('organ_type', organFilter);
      if (consentFilter) params.set('consent_status', consentFilter);

      const [donorsRes, hospRes] = await Promise.all([
        apiRequest<{ donors: OrganDonorRow[] }>(`/api/organs/donors?${params.toString()}`),
        apiRequest<{ hospitals: HospitalRow[] }>('/api/hospitals'),
      ]);
      setDonors(donorsRes.donors);
      setHospitals(hospRes.hospitals);
      if (!form.hospital_id && hospRes.hospitals.length > 0) {
        setForm((prev) => ({ ...prev, hospital_id: String(hospRes.hospitals[0].hospital_id) }));
      }
    } catch (err) {
      setError(formatApiError(err, 'Failed to load organ donors.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    fetchData();
  }, [organFilter, consentFilter, isAuthorized]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await apiRequest('/api/organs/donors', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          age: Number(form.age),
          hospital_id: Number(form.hospital_id),
        }),
      });
      setBanner(`Registered organ donor ${form.full_name} (${form.organ_type}).`);
      setCreateOpen(false);
      fetchData();
    } catch (err) {
      setError(formatApiError(err, 'Failed to register organ donor.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConsentChange = async (donor: OrganDonorRow, consentStatus: string) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/organs/donors/${donor.organ_donor_id}/consent`, {
        method: 'PATCH',
        body: JSON.stringify({ consent_status: consentStatus }),
      });
      setBanner(`Updated consent status for ${donor.donor_code} to ${consentStatus}.`);
      fetchData();
    } catch (err) {
      setError(formatApiError(err, 'Failed to update consent status.'));
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white border border-[#F4C4C7] rounded-2xl p-6 text-center space-y-2.5 shadow-sm">
        <ShieldAlert className="h-8 w-8 text-[#D94B52] mx-auto" />
        <h2 className="text-base font-bold text-[#24171C]">Access Restricted (HTTP 403)</h2>
        <p className="text-xs text-[#5E4B52] max-w-md mx-auto">
          The Organ Donor Registry is restricted to Administrator and Blood Bank Staff accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Organ Donor Registry</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Track consent verification, HLA tissue typing, virology clearance, and hospital origin
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="h-4 w-4" />
          <span>Register Organ Donor</span>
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
          fetchData();
        }}
        className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search donor code, name, or hospital..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl"
          />
        </div>
        <select
          value={organFilter}
          onChange={(e) => setOrganFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Organs</option>
          {ORGANS.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <select
          value={consentFilter}
          onChange={(e) => setConsentFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Consent</option>
          <option value="Verified">Verified</option>
          <option value="Pending">Pending</option>
          <option value="Revoked">Revoked</option>
        </select>
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold">
          Search
        </button>
      </form>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading organ donors...</span>
          </div>
        ) : donors.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">No organ donors match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donor</th>
                  <th className="py-3 px-4 font-semibold">Organ &amp; Group</th>
                  <th className="py-3 px-4 font-semibold">HLA Profile (A / B / DR)</th>
                  <th className="py-3 px-4 font-semibold">Hospital</th>
                  <th className="py-3 px-4 font-semibold">Consent</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canVerifyConsent && <th className="py-3 px-4 font-semibold text-right">Consent Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {donors.map((d) => (
                  <tr key={d.organ_donor_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#24171C]">{d.full_name}</div>
                      <div className="text-[11px] font-mono text-[#7B646C]">
                        {d.donor_code} · {d.age} yrs · {d.donor_type}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#24171C]">{d.organ_type}</span>
                      <span className="mx-1.5 text-[#C58F9D]">·</span>
                      <span className="font-mono font-bold text-[#542B3A]">{d.blood_group}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#453239]">
                      {d.hla_a} / {d.hla_b} / {d.hla_dr}
                      <div className="text-[#7B646C] mt-0.5">
                        Virology: {d.virology_cleared ? 'Cleared' : 'Pending'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#453239]">{d.hospital_name}</td>
                    <td className="py-3 px-4"><StatusTag label={d.consent_status} /></td>
                    <td className="py-3 px-4"><StatusTag label={d.donor_status} /></td>
                    {canVerifyConsent && (
                      <td className="py-3 px-4 text-right">
                        <select
                          aria-label={`Consent status for ${d.donor_code}`}
                          value={d.consent_status}
                          onChange={(e) => handleConsentChange(d, e.target.value)}
                          className="border border-[#DECED3] rounded-lg px-2 py-1 text-xs bg-white text-[#453239]"
                        >
                          <option value="Verified">Verified</option>
                          <option value="Pending">Pending</option>
                          <option value="Revoked">Revoked</option>
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register Organ Donor"
        subtitle="Academic organ donor registry record"
      >
        <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Full Name *</label>
            <input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Age (18-80) *</label>
            <input
              type="number"
              min={18}
              max={80}
              required
              value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Donor Type *</label>
            <select
              value={form.donor_type}
              onChange={(e) => setForm({ ...form, donor_type: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              <option value="Living">Living</option>
              <option value="Deceased">Deceased</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Organ Type *</label>
            <select
              value={form.organ_type}
              onChange={(e) => setForm({ ...form, organ_type: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {ORGANS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Blood Group *</label>
            <select
              value={form.blood_group}
              onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">
              Associated Hospital *
            </label>
            <select
              required
              value={form.hospital_id}
              onChange={(e) => setForm({ ...form, hospital_id: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {hospitals.map((h) => (
                <option key={h.hospital_id} value={h.hospital_id}>{h.hospital_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-A Allele *</label>
            <input
              required
              value={form.hla_a}
              onChange={(e) => setForm({ ...form, hla_a: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-B Allele *</label>
            <input
              required
              value={form.hla_b}
              onChange={(e) => setForm({ ...form, hla_b: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-DR Allele *</label>
            <input
              required
              value={form.hla_dr}
              onChange={(e) => setForm({ ...form, hla_dr: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Consent Status</label>
            <select
              value={form.consent_status}
              onChange={(e) => setForm({ ...form, consent_status: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              <option value="Pending">Pending</option>
              <option value="Verified">Verified</option>
            </select>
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
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Register Organ Donor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
