import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, HeartHandshake, Loader2, Plus, ShieldAlert, Sparkles } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, HospitalRow, OrganMatchRow, OrganRecipientRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const ORGANS = ['Kidney', 'Liver', 'Heart', 'Lung', 'Cornea', 'Pancreas'];

interface OrganMatchingViewProps {
  currentUser: AuthUser;
}

export function OrganMatchingView({ currentUser }: OrganMatchingViewProps) {
  const [recipients, setRecipients] = useState<OrganRecipientRow[]>([]);
  const [matches, setMatches] = useState<OrganMatchRow[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [addRecipientOpen, setAddRecipientOpen] = useState(false);
  const [savingRecipient, setSavingRecipient] = useState(false);
  const [recForm, setRecForm] = useState({
    patient_reference: '',
    age: '42',
    blood_group: 'A+',
    required_organ: 'Kidney',
    hospital_id: currentUser.hospital_id ? String(currentUser.hospital_id) : '',
    urgency: 'High',
    hla_a: 'A*02:01',
    hla_b: 'B*44:02',
    hla_dr: 'DRB1*04:01',
    meld_or_priority_score: '80',
    clinical_notes: '',
  });

  const isAuthorized = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';
  const canAllocate = isAuthorized;

  const formatApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 403) {
      return 'Access denied (HTTP 403): Organ matching and recipient records are restricted to Administrator and Blood Bank Staff.';
    }
    return err instanceof ApiError ? err.message : fallback;
  };

  const fetchAll = async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [recRes, matchRes, hospRes] = await Promise.all([
        apiRequest<{ recipients: OrganRecipientRow[] }>('/api/organs/recipients'),
        apiRequest<{ matches: OrganMatchRow[] }>('/api/organs/matches'),
        apiRequest<{ hospitals: HospitalRow[] }>('/api/hospitals'),
      ]);
      setRecipients(recRes.recipients);
      setMatches(matchRes.matches);
      setHospitals(hospRes.hospitals);
      if (!recForm.hospital_id && hospRes.hospitals.length > 0) {
        setRecForm((prev) => ({ ...prev, hospital_id: String(hospRes.hospitals[0].hospital_id) }));
      }
    } catch (err) {
      setError(formatApiError(err, 'Failed to load organ matching data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    fetchAll();
  }, [isAuthorized]);

  const handleRegisterRecipient = async (e: FormEvent) => {
    e.preventDefault();
    setSavingRecipient(true);
    setError(null);
    setBanner(null);
    try {
      await apiRequest('/api/organs/recipients', {
        method: 'POST',
        body: JSON.stringify({
          ...recForm,
          age: Number(recForm.age),
          hospital_id: Number(recForm.hospital_id),
          meld_or_priority_score: Number(recForm.meld_or_priority_score),
        }),
      });
      setBanner(`Registered organ recipient ${recForm.patient_reference}.`);
      setAddRecipientOpen(false);
      setRecForm({ ...recForm, patient_reference: '', clinical_notes: '' });
      fetchAll();
    } catch (err) {
      setError(formatApiError(err, 'Failed to register organ recipient.'));
    } finally {
      setSavingRecipient(false);
    }
  };

  const handleEvaluateMatches = async () => {
    setEvaluating(true);
    setError(null);
    setBanner(null);
    try {
      const res = await apiRequest<{ matches: OrganMatchRow[] }>('/api/organs/matches/evaluate', {
        method: 'POST',
      });
      setMatches(res.matches);
      setBanner(`Evaluated organ donor-recipient matrix via PostgreSQL fn_calculate_organ_compatibility. Found ${res.matches.length} match record(s).`);
    } catch (err) {
      setError(formatApiError(err, 'Failed to evaluate compatibility matches.'));
    } finally {
      setEvaluating(false);
    }
  };

  const handleAllocateOrgan = async (match: OrganMatchRow) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/organs/matches/${match.match_id}/allocate`, {
        method: 'POST',
        body: JSON.stringify({
          remarks: `Allocated ${match.organ_type} (${match.donor_code} -> ${match.recipient_code})`,
        }),
      });
      setBanner(`Allocated ${match.organ_type} from ${match.donor_code} to ${match.recipient_code} inside a PostgreSQL transaction.`);
      fetchAll();
    } catch (err) {
      setError(formatApiError(err, 'Organ allocation failed.'));
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white border border-[#F4C4C7] rounded-2xl p-6 text-center space-y-2.5 shadow-sm">
        <ShieldAlert className="h-8 w-8 text-[#D94B52] mx-auto" />
        <h2 className="text-base font-bold text-[#24171C]">Access Restricted (HTTP 403)</h2>
        <p className="text-xs text-[#5E4B52] max-w-md mx-auto">
          Organ recipients, compatibility matching, and organ allocations are restricted to Administrator and Blood Bank Staff accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#F2D9B3] bg-[#FDF5EA] px-4 py-3 text-xs text-[#8F5212] flex items-start gap-3">
        <AlertTriangle className="h-4 w-4 text-[#B76E1E] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Academic Simulation Notice:</span> This organ compatibility scoring module is an educational DBMS demonstration and is not a clinically validated organ-allocation system. All real clinical decisions must be made by qualified medical professionals.
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Organ Recipients &amp; Compatibility Matching</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Scored in PostgreSQL using ABO compatibility, HLA-A/B/DR allele matching, and recipient urgency
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAllocate && (
            <button
              type="button"
              onClick={handleEvaluateMatches}
              disabled={evaluating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#A77C91] hover:bg-[#946A7F] text-white text-xs font-semibold disabled:opacity-60 shadow-sm"
            >
              {evaluating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>Run Compatibility Engine</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAddRecipientOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Register Recipient</span>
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

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        <div className="px-5 py-4 border-b border-[#E9DDE1] bg-[#FAF6F2]/60 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#24171C]">Ranked Potential Organ Matches</h3>
            <p className="text-xs text-[#7B646C]">Generated from <code className="font-mono text-[#542B3A]">vw_organ_matching_board</code></p>
          </div>
          <span className="text-xs font-mono text-[#542B3A] font-semibold">{matches.length} pair(s)</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C]">Loading compatibility board...</div>
        ) : matches.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#7B646C]">
            No matches computed yet. Click &ldquo;Run Compatibility Engine&rdquo; to evaluate Verified donors against Waiting recipients.
          </div>
        ) : (
          <div className="divide-y divide-[#F6ECEF]">
            {matches.map((m) => (
              <div key={m.match_id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF6F2]/70 transition-colors">
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#24171C]">{m.organ_type}</span>
                    <span className="text-[#C58F9D]">·</span>
                    <span className="text-xs font-mono text-[#453239]">
                      Donor {m.donor_code} ({m.donor_blood_group}) → Recipient {m.recipient_code} ({m.recipient_blood_group})
                    </span>
                    <StatusTag label={m.recipient_urgency} />
                    <StatusTag label={m.match_status} />
                  </div>
                  <p className="text-xs text-[#5E4B52] leading-relaxed">{m.match_explanation}</p>
                  <div className="text-[11px] text-[#7B646C]">
                    Donor Hospital: {m.donor_hospital_name} · Recipient Hospital: {m.recipient_hospital_name}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="text-[11px] text-[#7B646C]">Compatibility Score</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#542B3A]">
                      {m.compatibility_score}/100
                    </div>
                    <div className="text-[11px] font-mono text-[#A77C91] font-medium">
                      {m.hla_matches_count}/6 HLA loci
                    </div>
                  </div>
                  {canAllocate && m.match_status !== 'Allocated' && m.donor_status !== 'Allocated' && (
                    <button
                      type="button"
                      onClick={() => handleAllocateOrgan(m)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-xs"
                    >
                      <HeartHandshake className="h-3.5 w-3.5 text-[#C58F9D]" />
                      <span>Allocate</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        <div className="px-5 py-4 border-b border-[#E9DDE1] bg-[#FAF6F2]/60 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#24171C]">Organ Recipient Waitlist</h3>
            <p className="text-xs text-[#7B646C]">Prioritized by urgency and clinical priority score</p>
          </div>
          <span className="text-xs font-mono text-[#542B3A] font-semibold">{recipients.length} recipient(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
              <tr>
                <th className="py-3 px-4 font-semibold">Recipient</th>
                <th className="py-3 px-4 font-semibold">Required Organ &amp; ABO</th>
                <th className="py-3 px-4 font-semibold">HLA Profile</th>
                <th className="py-3 px-4 font-semibold">Hospital</th>
                <th className="py-3 px-4 font-semibold text-right">Priority</th>
                <th className="py-3 px-4 font-semibold">Urgency / Waitlist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F6ECEF]">
              {recipients.map((r) => (
                <tr key={r.recipient_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#24171C]">{r.patient_reference}</div>
                    <div className="text-[11px] font-mono text-[#7B646C]">{r.recipient_code} · {r.age} yrs</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-semibold text-[#24171C]">{r.required_organ}</span>
                    <span className="mx-1.5 text-[#C58F9D]">·</span>
                    <span className="font-mono font-bold text-[#542B3A]">{r.blood_group}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#453239]">
                    {r.hla_a} / {r.hla_b} / {r.hla_dr}
                  </td>
                  <td className="py-3 px-4 text-[#453239]">{r.hospital_name}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#24171C]">
                    {r.meld_or_priority_score}
                  </td>
                  <td className="py-3 px-4 space-y-1">
                    <div><StatusTag label={r.urgency} /></div>
                    <div><StatusTag label={r.waitlist_status} /></div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={addRecipientOpen}
        onClose={() => setAddRecipientOpen(false)}
        title="Register Organ Recipient"
        subtitle="Adds recipient to PostgreSQL organ_recipients waitlist"
      >
        <form onSubmit={handleRegisterRecipient} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">Patient Reference *</label>
            <input
              required
              placeholder="e.g. Patient R-902 (Renal)"
              value={recForm.patient_reference}
              onChange={(e) => setRecForm({ ...recForm, patient_reference: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Age *</label>
            <input
              type="number"
              min={1}
              max={85}
              required
              value={recForm.age}
              onChange={(e) => setRecForm({ ...recForm, age: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Required Organ *</label>
            <select
              value={recForm.required_organ}
              onChange={(e) => setRecForm({ ...recForm, required_organ: e.target.value })}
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
              value={recForm.blood_group}
              onChange={(e) => setRecForm({ ...recForm, blood_group: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Urgency *</label>
            <select
              value={recForm.urgency}
              onChange={(e) => setRecForm({ ...recForm, urgency: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Normal">Normal</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#453239] mb-1">
              Hospital *
            </label>
            <select
              required
              value={recForm.hospital_id}
              onChange={(e) => setRecForm({ ...recForm, hospital_id: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {hospitals.map((h) => (
                <option key={h.hospital_id} value={h.hospital_id}>{h.hospital_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-A *</label>
            <input
              required
              value={recForm.hla_a}
              onChange={(e) => setRecForm({ ...recForm, hla_a: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-B *</label>
            <input
              required
              value={recForm.hla_b}
              onChange={(e) => setRecForm({ ...recForm, hla_b: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">HLA-DR *</label>
            <input
              required
              value={recForm.hla_dr}
              onChange={(e) => setRecForm({ ...recForm, hla_dr: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Priority Score (1-100)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={recForm.meld_or_priority_score}
              onChange={(e) => setRecForm({ ...recForm, meld_or_priority_score: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddRecipientOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingRecipient}
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingRecipient ? 'Saving...' : 'Register Recipient'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
