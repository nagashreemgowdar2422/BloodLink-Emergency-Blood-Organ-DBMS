import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, BloodUnitRow } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const COMPONENTS = ['Whole Blood', 'Packed RBC', 'Fresh Frozen Plasma', 'Platelets', 'Cryoprecipitate'];
const STATUSES = ['Available', 'Reserved', 'Allocated', 'Expired', 'Discarded'];

interface InventoryViewProps {
  currentUser: AuthUser;
}

export function InventoryView({ currentUser }: InventoryViewProps) {
  const [units, setUnits] = useState<BloodUnitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [componentType, setComponentType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [expiringSoon, setExpiringSoon] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    unit_code: '',
    blood_group: 'O+',
    component_type: 'Packed RBC',
    quantity_units: '1',
    collection_date: new Date().toISOString().slice(0, 10),
    expiry_date: new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10),
    storage_location: 'Cold Vault A · Shelf 1',
    status: 'Available',
  });

  const canModify = currentUser.role === 'Administrator' || currentUser.role === 'Blood Bank Staff';

  const fetchInventory = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (bloodGroup) params.set('blood_group', bloodGroup);
      if (componentType) params.set('component_type', componentType);
      if (statusFilter) params.set('status', statusFilter);
      if (expiringSoon) params.set('expiring_soon', 'true');

      const res = await apiRequest<{ units: BloodUnitRow[] }>(`/api/inventory?${params.toString()}`);
      setUnits(res.units);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to fetch blood inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, [bloodGroup, componentType, statusFilter, expiringSoon]);

  const handleAddUnit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await apiRequest('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          quantity_units: Number(form.quantity_units),
        }),
      });
      setBanner('Added blood inventory unit and logged audit record.');
      setAddOpen(false);
      fetchInventory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add blood unit.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (unit: BloodUnitRow, newStatus: string) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/inventory/${unit.unit_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      setBanner(`Unit ${unit.unit_code} updated to ${newStatus}.`);
      fetchInventory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update unit status.');
    }
  };

  const handleDeleteUnit = async (unit: BloodUnitRow) => {
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/api/inventory/${unit.unit_id}`, { method: 'DELETE' });
      setBanner(`Removed unit ${unit.unit_code}.`);
      fetchInventory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot delete unit (referenced by an allocation).');
    }
  };

  const expiringCount = units.filter(
    (u) => u.status === 'Available' && typeof u.days_to_expiry === 'number' && u.days_to_expiry >= 0 && u.days_to_expiry <= 7
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Blood Inventory &amp; Cold Storage</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Track blood components, shelf-life expiry alerts, and allocation readiness
          </p>
        </div>

        {canModify && (
          <button
            type="button"
            onClick={() => {
              setForm({
                ...form,
                unit_code: `BL-UNIT-${Date.now().toString().slice(-5)}`,
              });
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Add Blood Unit</span>
          </button>
        )}
      </div>

      {expiringCount > 0 && (
        <div className="rounded-xl border border-[#F2D9B3] bg-[#FDF5EA] px-4 py-3 text-xs text-[#8F5212] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B76E1E] shrink-0" />
            <span>
              <strong>{expiringCount}</strong> available blood unit(s) in current view expire within 7 days. Prioritize for immediate clinical use.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpiringSoon(!expiringSoon)}
            className="font-semibold underline whitespace-nowrap"
          >
            {expiringSoon ? 'Show All Units' : 'Filter Expiring Soon'}
          </button>
        </div>
      )}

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
          fetchInventory();
        }}
        className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search unit code or storage vault..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl"
          />
        </div>
        <select
          value={bloodGroup}
          onChange={(e) => setBloodGroup(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Groups</option>
          {BLOOD_GROUPS.map((bg) => (
            <option key={bg} value={bg}>{bg}</option>
          ))}
        </select>
        <select
          value={componentType}
          onChange={(e) => setComponentType(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Components</option>
          {COMPONENTS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold">
          Search
        </button>
      </form>

      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading inventory...</span>
          </div>
        ) : units.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">No blood units match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Unit Code</th>
                  <th className="py-3 px-4 font-semibold">Group &amp; Component</th>
                  <th className="py-3 px-4 font-semibold">Collection / Expiry</th>
                  <th className="py-3 px-4 font-semibold">Storage Location</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canModify && <th className="py-3 px-4 font-semibold text-right">Update Status</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {units.map((u) => {
                  const isExpiringSoon =
                    u.status === 'Available' && typeof u.days_to_expiry === 'number' && u.days_to_expiry >= 0 && u.days_to_expiry <= 7;
                  return (
                    <tr key={u.unit_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#24171C]">{u.unit_code}</td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-sm text-[#542B3A] mr-2">{u.blood_group}</span>
                        <span className="text-[#453239]">{u.component_type}</span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <div className="text-[#7B646C]">Col: {String(u.collection_date).slice(0, 10)}</div>
                        <div className={u.is_past_expiry ? 'text-[#D94B52] font-semibold' : isExpiringSoon ? 'text-[#8F5212] font-semibold' : 'text-[#24171C]'}>
                          Exp: {String(u.expiry_date).slice(0, 10)}
                          {typeof u.days_to_expiry === 'number' && (
                            <span className="ml-1.5">
                              ({u.days_to_expiry < 0 ? 'Expired' : `${u.days_to_expiry}d`})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#453239]">{u.storage_location}</td>
                      <td className="py-3 px-4">
                        <StatusTag label={u.is_past_expiry && u.status === 'Available' ? 'Expired' : u.status} />
                      </td>
                      {canModify && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              aria-label={`Change status for ${u.unit_code}`}
                              value={u.status}
                              onChange={(e) => handleStatusChange(u, e.target.value)}
                              className="border border-[#DECED3] rounded-lg px-2 py-1 text-xs bg-white text-[#453239]"
                            >
                              {STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                            {currentUser.role === 'Administrator' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUnit(u)}
                                aria-label={`Delete ${u.unit_code}`}
                                className="p-1.5 rounded-lg border border-[#E9DDE1] hover:bg-[#FDF0F1] hover:text-[#D94B52] text-[#7B646C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Blood Inventory Unit"
        subtitle="Creates a tracked unit in PostgreSQL blood_inventory"
      >
        <form onSubmit={handleAddUnit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Unit Code *</label>
            <input
              required
              value={form.unit_code}
              onChange={(e) => setForm({ ...form, unit_code: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono"
            />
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
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Component Type *</label>
            <select
              value={form.component_type}
              onChange={(e) => setForm({ ...form, component_type: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
            >
              {COMPONENTS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Storage Location *</label>
            <input
              required
              value={form.storage_location}
              onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Collection Date *</label>
            <input
              type="date"
              required
              value={form.collection_date}
              onChange={(e) => setForm({ ...form, collection_date: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Expiry Date *</label>
            <input
              type="date"
              required
              value={form.expiry_date}
              onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Add Unit'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
