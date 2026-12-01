import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Syringe,
  Trash2,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, DonationRow, DonorRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const COMPONENTS = ['Whole Blood', 'Packed RBC', 'Fresh Frozen Plasma', 'Platelets', 'Cryoprecipitate'];

interface DonorsViewProps {
  currentUser: AuthUser;
}

export function DonorsView({ currentUser }: DonorsViewProps) {
  const [donors, setDonors] = useState<DonorRow[]>([]);
  const [cooldownDays, setCooldownDays] = useState(90);
  const [cooldownInput, setCooldownInput] = useState('90');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterEligibility, setFilterEligibility] = useState('');

  const [donorModalOpen, setDonorModalOpen] = useState(false);
  const [editingDonor, setEditingDonor] = useState<DonorRow | null>(null);
  const [savingDonor, setSavingDonor] = useState(false);
  const [formState, setFormState] = useState({
    full_name: '',
    date_of_birth: '1995-01-15',
    gender: 'Male',
    blood_group: 'O+',
    phone: '',
    email: '',
    city: '',
    address: '',
    weight_kg: '65',
    eligibility_status: 'Eligible',
    medical_notes: '',
  });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedDonor, setSelectedDonor] = useState<DonorRow | null>(null);
  const [donations, setDonations] = useState<DonationRow[]>([]);
  const [eligibilityInfo, setEligibilityInfo] = useState<{
    is_eligible: boolean;
    reason: string;
    next_eligible_date: string | null;
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [recordingDonation, setRecordingDonation] = useState(false);
  const [donationForm, setDonationForm] = useState({
    donation_date: new Date().toISOString().slice(0, 10),
    volume_ml: '450',
    hemoglobin_g_dl: '14.0',
    blood_pressure: '120/80',
    screening_status: 'Passed',
    remarks: '',
    add_to_inventory: true,
    component_type: 'Packed RBC',
    storage_location: 'Cold Vault A · Shelf 1',
  });

  const canModify = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';

  const fetchDonors = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (filterGroup) params.set('blood_group', filterGroup);
      if (filterEligibility) params.set('eligibility', filterEligibility);

      const res = await apiRequest<{ donors: DonorRow[]; cooldown_days: number }>(
        `/api/donors?${params.toString()}`
      );
      setDonors(res.donors);
      setCooldownDays(res.cooldown_days);
      setCooldownInput(String(res.cooldown_days));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load donors.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDonors();
  }, [filterGroup, filterEligibility]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    fetchDonors();
  };

  const handleUpdateCooldown = async () => {
    setError(null);
    setBanner(null);
    try {
      const res = await apiRequest<{ cooldown_days: number }>('/api/donors/config', {
        method: 'PATCH',
        body: JSON.stringify({ cooldown_days: Number(cooldownInput) }),
      });
      setCooldownDays(res.cooldown_days);
      setBanner(`Cooldown rule updated to ${res.cooldown_days} days and recalculated via fn_check_donor_eligibility.`);
      fetchDonors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update cooldown setting.');
    }
  };

  const openCreateModal = () => {
    setEditingDonor(null);
    setFormState({
      full_name: '',
      date_of_birth: '1995-01-15',
      gender: 'Male',
      blood_group: 'O+',
      phone: '',
      email: '',
      city: '',
      address: '',
      weight_kg: '65',
      eligibility_status: 'Eligible',
      medical_notes: '',
    });
    setDonorModalOpen(true);
  };

  const openEditModal = (donor: DonorRow) => {
    setEditingDonor(donor);
    setFormState({
      full_name: donor.full_name,
      date_of_birth: String(donor.date_of_birth).slice(0, 10),
      gender: donor.gender,
      blood_group: donor.blood_group,
      phone: donor.phone,
      email: donor.email || '',
      city: donor.city,
      address: donor.address || '',
      weight_kg: String(donor.weight_kg),
      eligibility_status: donor.eligibility_status,
      medical_notes: donor.medical_notes || '',
    });
    setDonorModalOpen(true);
  };

  const handleSaveDonor = async (e: FormEvent) => {
    e.preventDefault();
    setSavingDonor(true);
    setError(null);
    setBanner(null);
    try {
      const payload = { ...formState, weight_kg: Number(formState.weight_kg) };
      if (editingDonor) {
        await apiRequest(`/api/donors/${editingDonor.donor_id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner(`Updated donor ${formState.full_name}.`);
      } else {
        await apiRequest('/api/donors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner(`Registered new donor ${formState.full_name}.`);
      }
      setDonorModalOpen(false);
      fetchDonors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save donor.');
    } finally {
      setSavingDonor(false);
    }
  };

  const handleDeleteDonor = async (donor: DonorRow) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/donors/${donor.donor_id}`, { method: 'DELETE' });
      setBanner(`Deleted donor ${donor.full_name}.`);
      fetchDonors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete donor.');
    }
  };

  const openHistoryModal = async (donor: DonorRow) => {
    setSelectedDonor(donor);
    setHistoryOpen(true);
    setLoadingHistory(true);
    setError(null);
    try {
      const res = await apiRequest<{
        donor: DonorRow;
        donations: DonationRow[];
        eligibility: { is_eligible: boolean; reason: string; next_eligible_date: string | null };
      }>(`/api/donors/${donor.donor_id}/donations`);
      setDonations(res.donations);
      setEligibilityInfo(res.eligibility);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load donation history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleRecordDonation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDonor) return;
    setRecordingDonation(true);
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/donors/${selectedDonor.donor_id}/donations`, {
        method: 'POST',
        body: JSON.stringify({
          ...donationForm,
          volume_ml: Number(donationForm.volume_ml),
          hemoglobin_g_dl: Number(donationForm.hemoglobin_g_dl),
        }),
      });
      setBanner(`Donation recorded for ${selectedDonor.full_name}. Trigger synced cooldown status.`);
      await openHistoryModal(selectedDonor);
      await fetchDonors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Donation recording blocked.');
    } finally {
      setRecordingDonation(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Donor Registry &amp; Cooldown Validation</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Live eligibility verified by PostgreSQL function <code className="font-mono text-[#542B3A]">fn_check_donor_eligibility</code> ({cooldownDays}-day interval)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canModify && (
            <div className="flex items-center gap-1.5 bg-white border border-[#E9DDE1] rounded-xl px-3 py-1.5 shadow-xs">
              <Settings2 className="h-3.5 w-3.5 text-[#C58F9D]" />
              <label htmlFor="cooldown-days" className="text-xs text-[#5E4B52] whitespace-nowrap">
                Cooldown (days):
              </label>
              <input
                id="cooldown-days"
                type="number"
                min={1}
                max={365}
                value={cooldownInput}
                onChange={(e) => setCooldownInput(e.target.value)}
                className="w-14 text-xs font-mono border border-[#DECED3] rounded-md px-1.5 py-1 text-[#24171C]"
              />
              <button
                type="button"
                onClick={handleUpdateCooldown}
                className="text-xs font-semibold text-[#542B3A] hover:underline px-1.5"
              >
                Apply
              </button>
            </div>
          )}

          {canModify && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold transition-colors whitespace-nowrap shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Register Donor</span>
            </button>
          )}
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

      <form onSubmit={handleSearchSubmit} className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by donor name, phone, email, or city..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#542B3A]/30 focus:border-[#542B3A]"
          />
        </div>

        <select
          value={filterGroup}
          onChange={(e) => setFilterGroup(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Blood Groups</option>
          {BLOOD_GROUPS.map((bg) => (
            <option key={bg} value={bg}>{bg}</option>
          ))}
        </select>

        <select
          value={filterEligibility}
          onChange={(e) => setFilterEligibility(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Eligibility</option>
          <option value="Eligible">Eligible</option>
          <option value="Cooldown">Cooldown</option>
          <option value="Temporarily Deferred">Temporarily Deferred</option>
          <option value="Permanently Deferred">Permanently Deferred</option>
        </select>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold transition-colors"
        >
          Search
        </button>
      </form>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading donors from PostgreSQL...</span>
          </div>
        ) : donors.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#24171C]">No donors match your criteria</p>
            <p className="text-xs text-[#7B646C]">Adjust your search filters or register a new donor.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donor</th>
                  <th className="py-3 px-4 font-semibold">Group</th>
                  <th className="py-3 px-4 font-semibold">Contact &amp; City</th>
                  <th className="py-3 px-4 font-semibold text-right">Donations</th>
                  <th className="py-3 px-4 font-semibold">Cooldown Validation ({cooldownDays}d)</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {donors.map((d) => (
                  <tr key={d.donor_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#24171C]">{d.full_name}</div>
                      <div className="text-[11px] text-[#7B646C] mt-0.5">
                        {d.gender} · {Number(d.weight_kg).toFixed(1)} kg
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-sm text-[#542B3A]">{d.blood_group}</td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[#24171C]">{d.phone}</div>
                      <div className="text-[11px] text-[#7B646C]">{d.city}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#24171C]">{d.total_donations ?? 0}</div>
                      <div className="text-[11px] text-[#7B646C]">{d.total_volume_ml ?? 0} mL</div>
                    </td>
                    <td className="py-3 px-4 max-w-[240px]">
                      <div className={`font-medium ${d.calculated_eligible ? 'text-[#185D43]' : 'text-[#8F5212]'}`}>
                        {d.calculated_eligible ? 'Cleared to Donate' : 'Cooldown / Deferred'}
                      </div>
                      <div className="text-[11px] text-[#7B646C] truncate" title={d.eligibility_reason}>
                        {d.eligibility_reason}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag label={d.eligibility_status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openHistoryModal(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#F3E5E7]/60 text-[#542B3A] font-medium transition-colors"
                        >
                          <History className="h-3.5 w-3.5 text-[#C58F9D]" />
                          <span>Donations</span>
                        </button>
                        {canModify && (
                          <button
                            type="button"
                            onClick={() => openEditModal(d)}
                            aria-label={`Edit ${d.full_name}`}
                            className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#F3E5E7]/60 text-[#542B3A]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {currentUser.role === 'Administrator' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDonor(d)}
                            aria-label={`Delete ${d.full_name}`}
                            className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#FDF0F1] hover:text-[#D94B52] text-[#7B646C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={donorModalOpen}
        onClose={() => setDonorModalOpen(false)}
        title={editingDonor ? `Edit Donor: ${editingDonor.full_name}` : 'Register New Blood Donor'}
        subtitle="Persisted directly to PostgreSQL donors table"
      >
        <form onSubmit={handleSaveDonor} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Full Name *</label>
            <input
              required
              value={formState.full_name}
              onChange={(e) => setFormState({ ...formState, full_name: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Date of Birth *</label>
            <input
              type="date"
              required
              value={formState.date_of_birth}
              onChange={(e) => setFormState({ ...formState, date_of_birth: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Gender *</label>
            <select
              value={formState.gender}
              onChange={(e) => setFormState({ ...formState, gender: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Blood Group *</label>
            <select
              value={formState.blood_group}
              onChange={(e) => setFormState({ ...formState, blood_group: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Weight (kg, min 45) *</label>
            <input
              type="number"
              step="0.1"
              min={45}
              required
              value={formState.weight_kg}
              onChange={(e) => setFormState({ ...formState, weight_kg: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Phone *</label>
            <input
              required
              value={formState.phone}
              onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Email</label>
            <input
              type="email"
              value={formState.email}
              onChange={(e) => setFormState({ ...formState, email: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">City *</label>
            <input
              required
              value={formState.city}
              onChange={(e) => setFormState({ ...formState, city: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Eligibility Status</label>
            <select
              value={formState.eligibility_status}
              onChange={(e) => setFormState({ ...formState, eligibility_status: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              <option value="Eligible">Eligible</option>
              <option value="Cooldown">Cooldown</option>
              <option value="Temporarily Deferred">Temporarily Deferred</option>
              <option value="Permanently Deferred">Permanently Deferred</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Medical Notes</label>
            <textarea
              rows={2}
              value={formState.medical_notes}
              onChange={(e) => setFormState({ ...formState, medical_notes: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDonorModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingDonor}
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingDonor ? 'Saving...' : editingDonor ? 'Update Donor' : 'Register Donor'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={selectedDonor ? `Donation History · ${selectedDonor.full_name} (${selectedDonor.blood_group})` : 'Donations'}
        subtitle={`Cooldown validation window: ${cooldownDays} days`}
        maxWidth="xl"
      >
        {loadingHistory ? (
          <div className="py-8 text-center text-sm text-[#7B646C]">Loading history...</div>
        ) : (
          <div className="space-y-6">
            {eligibilityInfo && (
              <div
                className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                  eligibilityInfo.is_eligible
                    ? 'border-[#C5E3D3] bg-[#EEF7F2] text-[#185D43]'
                    : 'border-[#F2D9B3] bg-[#FDF5EA] text-[#8F5212]'
                }`}
              >
                <Syringe className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    {eligibilityInfo.is_eligible ? 'Eligible for Collection' : 'Donation Blocked by Cooldown / Deferral'}
                  </div>
                  <div className="mt-0.5">{eligibilityInfo.reason}</div>
                  {!eligibilityInfo.is_eligible && eligibilityInfo.next_eligible_date && (
                    <div className="mt-0.5 font-mono">
                      Next eligible date: {String(eligibilityInfo.next_eligible_date).slice(0, 10)}
                    </div>
                  )}
                </div>
              </div>
            )}

            {canModify && (
              <form onSubmit={handleRecordDonation} className="border border-[#E9DDE1] rounded-2xl p-4 bg-[#FAF6F2] space-y-3">
                <h4 className="text-xs font-semibold text-[#24171C]">Record New Donation (Triggers Donor Sync &amp; Audit)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[#5E4B52] mb-1">Date</label>
                    <input
                      type="date"
                      required
                      value={donationForm.donation_date}
                      onChange={(e) => setDonationForm({ ...donationForm, donation_date: e.target.value })}
                      className="w-full rounded-lg border border-[#DECED3] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[#5E4B52] mb-1">Volume (mL)</label>
                    <input
                      type="number"
                      min={200}
                      max={550}
                      required
                      value={donationForm.volume_ml}
                      onChange={(e) => setDonationForm({ ...donationForm, volume_ml: e.target.value })}
                      className="w-full rounded-lg border border-[#DECED3] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[#5E4B52] mb-1">Hemoglobin (g/dL)</label>
                    <input
                      type="number"
                      step="0.1"
                      min={12}
                      required
                      value={donationForm.hemoglobin_g_dl}
                      onChange={(e) => setDonationForm({ ...donationForm, hemoglobin_g_dl: e.target.value })}
                      className="w-full rounded-lg border border-[#DECED3] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[#5E4B52] mb-1">Screening</label>
                    <select
                      value={donationForm.screening_status}
                      onChange={(e) => setDonationForm({ ...donationForm, screening_status: e.target.value })}
                      className="w-full rounded-lg border border-[#DECED3] bg-white px-2.5 py-1.5"
                    >
                      <option value="Passed">Passed</option>
                      <option value="Pending">Pending</option>
                      <option value="Failed">Failed</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 text-[#453239] font-medium">
                    <input
                      type="checkbox"
                      checked={donationForm.add_to_inventory}
                      onChange={(e) => setDonationForm({ ...donationForm, add_to_inventory: e.target.checked })}
                      className="rounded border-[#DECED3] accent-[#542B3A]"
                    />
                    <span>Create Available Inventory Unit automatically</span>
                  </label>
                  {donationForm.add_to_inventory && (
                    <select
                      value={donationForm.component_type}
                      onChange={(e) => setDonationForm({ ...donationForm, component_type: e.target.value })}
                      className="rounded-lg border border-[#DECED3] bg-white px-2.5 py-1"
                    >
                      {COMPONENTS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="submit"
                    disabled={recordingDonation}
                    className="ml-auto px-3.5 py-1.5 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white font-semibold disabled:opacity-60"
                  >
                    {recordingDonation ? 'Recording...' : 'Submit Donation'}
                  </button>
                </div>
              </form>
            )}

            <div>
              <h4 className="text-xs font-semibold text-[#453239] mb-2">Past Donations ({donations.length})</h4>
              {donations.length === 0 ? (
                <p className="text-xs text-[#7B646C] py-3">No previous donations recorded for this donor.</p>
              ) : (
                <table className="w-full text-left text-xs border border-[#E9DDE1] rounded-xl overflow-hidden">
                  <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Volume</th>
                      <th className="py-2 px-3">Hb</th>
                      <th className="py-2 px-3">Screening</th>
                      <th className="py-2 px-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F6ECEF]">
                    {donations.map((dn) => (
                      <tr key={dn.donation_id}>
                        <td className="py-2 px-3 font-mono">{String(dn.donation_date).slice(0, 10)}</td>
                        <td className="py-2 px-3 font-mono tabular-nums">{dn.volume_ml} mL</td>
                        <td className="py-2 px-3 font-mono tabular-nums">{dn.hemoglobin_g_dl} g/dL</td>
                        <td className="py-2 px-3"><StatusTag label={dn.screening_status} /></td>
                        <td className="py-2 px-3 text-[#5E4B52]">{dn.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
