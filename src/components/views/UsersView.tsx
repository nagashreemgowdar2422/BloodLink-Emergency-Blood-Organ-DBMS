import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Power,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, HospitalRow, ManagedUserRow, UserRole } from '../../types';
import { Modal } from '../Modal';
import { StatusTag } from '../StatusTag';

const ROLES: UserRole[] = ['Administrator', 'Blood Bank Staff', 'Hospital Staff'];

interface UsersViewProps {
  currentUser: AuthUser;
}

export function UsersView({ currentUser }: UsersViewProps) {
  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'Hospital Staff' as UserRole,
    hospital_id: '',
    phone: '',
  });

  // Edit user modal
  const [editUser, setEditUser] = useState<ManagedUserRow | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    role: 'Blood Bank Staff' as UserRole,
    hospital_id: '',
    phone: '',
    is_active: true,
  });

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<ManagedUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const fetchUsersAndHospitals = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);

      const [usersRes, hospRes] = await Promise.all([
        apiRequest<{ users: ManagedUserRow[] }>(`/api/auth/users?${params.toString()}`),
        apiRequest<{ hospitals: HospitalRow[] }>('/api/hospitals'),
      ]);
      setUsers(usersRes.users);
      setHospitals(hospRes.hospitals);
      if (!createForm.hospital_id && hospRes.hospitals.length > 0) {
        setCreateForm((prev) => ({
          ...prev,
          hospital_id: String(hospRes.hospitals.find((h) => h.is_active)?.hospital_id || hospRes.hospitals[0].hospital_id),
        }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load staff user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsersAndHospitals();
  }, [roleFilter, statusFilter]);

  const activeHospitals = hospitals.filter((h) => h.is_active);
  const activeAdminsCount = users.filter((u) => u.role === 'Administrator' && u.is_active).length;

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setBanner(null);

    if (createForm.role === 'Hospital Staff' && !createForm.hospital_id) {
      setCreateError('Please select an associated hospital for Hospital Staff accounts.');
      return;
    }

    setCreating(true);
    try {
      const res = await apiRequest<{ user: ManagedUserRow }>('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: createForm.full_name.trim(),
          email: createForm.email.trim(),
          password: createForm.password,
          role: createForm.role,
          hospital_id: createForm.role === 'Hospital Staff' ? Number(createForm.hospital_id) : null,
          phone: createForm.phone.trim() || null,
        }),
      });
      setBanner(`Created account for ${res.user.full_name} (${res.user.email}) as ${res.user.role}.`);
      setCreateOpen(false);
      setCreateForm({
        full_name: '',
        email: '',
        password: '',
        role: 'Hospital Staff',
        hospital_id: activeHospitals[0] ? String(activeHospitals[0].hospital_id) : '',
        phone: '',
      });
      fetchUsersAndHospitals();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create user account.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: ManagedUserRow) => {
    setEditUser(u);
    setEditError(null);
    setEditForm({
      full_name: u.full_name,
      role: u.role,
      hospital_id: u.hospital_id
        ? String(u.hospital_id)
        : activeHospitals[0]
          ? String(activeHospitals[0].hospital_id)
          : '',
      phone: u.phone || '',
      is_active: u.is_active,
    });
  };

  const handleUpdateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setEditError(null);
    setBanner(null);

    if (editForm.role === 'Hospital Staff' && !editForm.hospital_id) {
      setEditError('Hospital Staff accounts must be linked to a hospital.');
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiRequest<{ user: ManagedUserRow }>(`/api/auth/users/${editUser.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: editForm.full_name.trim(),
          role: editForm.role,
          hospital_id: editForm.role === 'Hospital Staff' ? Number(editForm.hospital_id) : null,
          phone: editForm.phone.trim() || null,
          is_active: editForm.is_active,
        }),
      });
      setBanner(`Updated ${res.user.email} (${res.user.role}, ${res.user.is_active ? 'Active' : 'Inactive'}).`);
      setEditUser(null);
      fetchUsersAndHospitals();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update user account.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (u: ManagedUserRow) => {
    setError(null);
    setBanner(null);
    try {
      const nextActive = !u.is_active;
      await apiRequest(`/api/auth/users/${u.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      setBanner(`Account ${u.email} has been ${nextActive ? 'activated' : 'deactivated'}.`);
      fetchUsersAndHospitals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update account status.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setBanner(null);

    if (resetPassword !== confirmResetPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setResetting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/auth/users/${resetTarget.user_id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPassword }),
      });
      setBanner(res.message);
      setResetTarget(null);
      setResetPassword('');
      setConfirmResetPassword('');
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Failed to reset password.');
    } finally {
      setResetting(false);
    }
  };

  const totalCount = users.length;
  const activeCount = users.filter((u) => u.is_active).length;
  const hospitalStaffCount = users.filter((u) => u.role === 'Hospital Staff').length;
  const bloodBankCount = users.filter((u) => u.role === 'Blood Bank Staff').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">User &amp; Role Access Management</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            Create individual staff accounts, bind Hospital Staff to facilities, manage account status, and reset passwords in PostgreSQL
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold shadow-sm transition-colors"
        >
          <UserPlus className="h-4 w-4 text-[#F3E5E7]" />
          <span>Create User Account</span>
        </button>
      </div>

      {/* Role Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#E9DDE1] rounded-2xl p-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] flex items-center justify-between">
          <div>
            <div className="text-[11px] font-medium text-[#7B646C]">Visible Accounts</div>
            <div className="text-xl font-bold font-mono text-[#24171C] mt-0.5">{totalCount}</div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-[#F3E5E7] text-[#542B3A] flex items-center justify-center">
            <Users className="h-4 w-4" />
          </div>
        </div>
        <div className="bg-white border border-[#E9DDE1] rounded-2xl p-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] flex items-center justify-between">
          <div>
            <div className="text-[11px] font-medium text-[#7B646C]">Active Accounts</div>
            <div className="text-xl font-bold font-mono text-[#185D43] mt-0.5">{activeCount}</div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-[#EEF7F2] text-[#1E7F5C] flex items-center justify-center">
            <UserCheck className="h-4 w-4" />
          </div>
        </div>
        <div className="bg-white border border-[#E9DDE1] rounded-2xl p-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] flex items-center justify-between">
          <div>
            <div className="text-[11px] font-medium text-[#7B646C]">Active Admins</div>
            <div className="text-xl font-bold font-mono text-[#542B3A] mt-0.5">{activeAdminsCount}</div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-[#F3E5E7] text-[#542B3A] flex items-center justify-center">
            <ShieldCheck className="h-4 w-4" />
          </div>
        </div>
        <div className="bg-white border border-[#E9DDE1] rounded-2xl p-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] flex items-center justify-between">
          <div>
            <div className="text-[11px] font-medium text-[#7B646C]">Hospital / Blood Bank</div>
            <div className="text-xl font-bold font-mono text-[#24171C] mt-0.5">
              {hospitalStaffCount} / {bloodBankCount}
            </div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-[#FAF6F2] text-[#A77C91] flex items-center justify-center">
            <Building2 className="h-4 w-4" />
          </div>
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

      {/* Search & Filter */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchUsersAndHospitals();
        }}
        className="bg-white border border-[#E9DDE1] rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-[0_2px_10px_-3px_rgba(84,43,58,0.05)]"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[#A77C91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or hospital..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#DECED3] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#542B3A]/30 focus:border-[#542B3A]"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-sm border border-[#DECED3] rounded-xl px-3 py-2 bg-white text-[#453239]"
        >
          <option value="">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Deactivated Only</option>
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold"
        >
          Search
        </button>
      </form>

      {/* Users Table */}
      <div className="bg-white border border-[#E9DDE1] rounded-2xl overflow-hidden shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7B646C] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#542B3A]" />
            <span>Loading staff accounts...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B646C]">No user accounts match the current filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6F2] border-b border-[#E9DDE1] text-[#5E4B52]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Staff Member</th>
                  <th className="py-3 px-4 font-semibold">Email</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Associated Hospital</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Created</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6ECEF]">
                {users.map((u) => {
                  const isSelf = u.user_id === currentUser.user_id;
                  const isLastActiveAdmin = u.role === 'Administrator' && u.is_active && activeAdminsCount <= 1;
                  const disableDeactivate = isSelf || isLastActiveAdmin;

                  return (
                    <tr key={u.user_id} className="hover:bg-[#FAF6F2]/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#24171C] flex items-center gap-1.5">
                          <span>{u.full_name}</span>
                          {isSelf && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F3E5E7] text-[#542B3A] text-[10px] font-semibold">
                              You
                            </span>
                          )}
                        </div>
                        {u.phone && <div className="text-[11px] text-[#7B646C] mt-0.5">{u.phone}</div>}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#453239]">{u.email}</td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={u.role}
                          tone={
                            u.role === 'Administrator'
                              ? 'info'
                              : u.role === 'Blood Bank Staff'
                                ? 'success'
                                : 'warning'
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        {u.hospital_name ? (
                          <span className="text-[#24171C] font-medium">{u.hospital_name}</span>
                        ) : (
                          <span className="text-[#9E8790]">System-wide</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag label={u.is_active ? 'Active' : 'Inactive'} tone={u.is_active ? 'success' : 'danger'} />
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#7B646C] whitespace-nowrap">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E9DDE1] hover:border-[#C58F9D] hover:bg-[#F3E5E7]/60 text-[#542B3A] font-medium transition-colors"
                            title="Edit role, hospital, or status"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPassword('');
                              setConfirmResetPassword('');
                              setResetError(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E9DDE1] hover:border-[#C58F9D] hover:bg-[#FAF6F2] text-[#453239] font-medium transition-colors"
                            title="Reset user password"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-[#A77C91]" />
                            <span>Reset</span>
                          </button>
                          <button
                            type="button"
                            disabled={disableDeactivate && u.is_active}
                            onClick={() => handleToggleActive(u)}
                            title={
                              isSelf
                                ? 'Cannot deactivate your own account'
                                : isLastActiveAdmin
                                  ? 'Cannot deactivate the last active Administrator'
                                  : u.is_active
                                    ? 'Deactivate account'
                                    : 'Activate account'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                              u.is_active
                                ? 'border-[#F4C4C7] text-[#A8272E] hover:bg-[#FDF0F1]'
                                : 'border-[#C5E3D3] text-[#185D43] hover:bg-[#EEF7F2]'
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>{u.is_active ? 'Deactivate' : 'Activate'}</span>
                          </button>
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

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Staff Account"
        subtitle="Creates a real authenticated user in PostgreSQL users with scrypt password hashing"
      >
        <form onSubmit={handleCreateUser} className="space-y-4 text-sm">
          {createError && (
            <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-3.5 py-2.5 text-xs text-[#A8272E] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0 mt-0.5" />
              <span>{createError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Full Name *</label>
            <input
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. Dr. Ananya Deshmukh"
              value={createForm.full_name}
              onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Email Address *</label>
              <input
                type="email"
                required
                placeholder="staff.member@hospital.org"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Phone (Optional)</label>
              <input
                placeholder="+1-555-0199"
                value={createForm.phone}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Role *</label>
              <select
                value={createForm.role}
                onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">
                Associated Hospital {createForm.role === 'Hospital Staff' ? '*' : '(Hospital Staff only)'}
              </label>
              <select
                required={createForm.role === 'Hospital Staff'}
                disabled={createForm.role !== 'Hospital Staff'}
                value={createForm.role === 'Hospital Staff' ? createForm.hospital_id : ''}
                onChange={(e) => setCreateForm({ ...createForm, hospital_id: e.target.value })}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white disabled:bg-[#FAF6F2] disabled:text-[#9E8790]"
              >
                {createForm.role !== 'Hospital Staff' ? (
                  <option value="">System-wide (No hospital lock)</option>
                ) : (
                  <>
                    <option value="">Select hospital...</option>
                    {activeHospitals.map((h) => (
                      <option key={h.hospital_id} value={h.hospital_id}>
                        {h.hospital_name} ({h.city})
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#453239] mb-1">Temporary Password *</label>
            <input
              type="password"
              required
              minLength={8}
              value={createForm.password}
              onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
              placeholder="Min 8 chars, upper, lower, number, symbol"
              className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
            />
            <p className="text-[11px] text-[#7B646C] mt-1">
              Must contain at least 8 characters including uppercase, lowercase, a digit, and a special symbol.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
              className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
            >
              {creating ? 'Creating Account...' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={editUser ? `Manage Account · ${editUser.email}` : 'Manage Account'}
        subtitle="Update role assignment, hospital binding, and active status"
      >
        {editUser && (
          <form onSubmit={handleUpdateUser} className="space-y-4 text-sm">
            {editError && (
              <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-3.5 py-2.5 text-xs text-[#A8272E] flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Full Name *</label>
              <input
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#453239] mb-1">Role *</label>
                <select
                  disabled={editUser.user_id === currentUser.user_id}
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                  className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white disabled:bg-[#FAF6F2] disabled:text-[#9E8790]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                {editUser.user_id === currentUser.user_id && (
                  <p className="text-[11px] text-[#8F5212] mt-1">Self-demotion is blocked for safety.</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#453239] mb-1">Associated Hospital</label>
                <select
                  required={editForm.role === 'Hospital Staff'}
                  disabled={editForm.role !== 'Hospital Staff'}
                  value={editForm.role === 'Hospital Staff' ? editForm.hospital_id : ''}
                  onChange={(e) => setEditForm({ ...editForm, hospital_id: e.target.value })}
                  className="w-full rounded-xl border border-[#DECED3] px-3 py-2 bg-white disabled:bg-[#FAF6F2] disabled:text-[#9E8790]"
                >
                  {editForm.role !== 'Hospital Staff' ? (
                    <option value="">System-wide</option>
                  ) : (
                    activeHospitals.map((h) => (
                      <option key={h.hospital_id} value={h.hospital_id}>
                        {h.hospital_name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-medium text-[#453239] mb-1">Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
                />
              </div>
              <label className="flex items-center gap-2.5 text-xs font-medium text-[#453239] pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={editUser.user_id === currentUser.user_id}
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="rounded border-[#DECED3] accent-[#542B3A]"
                />
                <span>Account Active (permitted to sign in)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={resetTarget ? `Reset Password · ${resetTarget.email}` : 'Reset Password'}
        subtitle="Replaces password_hash in PostgreSQL users using scrypt"
      >
        {resetTarget && (
          <form onSubmit={handleResetPassword} className="space-y-4 text-sm">
            {resetError && (
              <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-3.5 py-2.5 text-xs text-[#A8272E] flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-[#D94B52] shrink-0 mt-0.5" />
                <span>{resetError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">New Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower, number, symbol"
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#453239] mb-1">Confirm New Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmResetPassword}
                onChange={(e) => setConfirmResetPassword(e.target.value)}
                className="w-full rounded-xl border border-[#DECED3] px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E9DDE1] text-xs font-medium text-[#5E4B52]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-4 py-2 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-xs font-semibold disabled:opacity-60"
              >
                {resetting ? 'Updating...' : 'Reset Password'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
