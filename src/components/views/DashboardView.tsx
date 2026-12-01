import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Droplets,
  HeartHandshake,
  Hourglass,
  RefreshCw,
  Siren,
  Users,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { AuthUser, DashboardData } from '../../types';
import { BloodGroupInventoryChart, RequestStatusChart } from '../Charts';
import { StatusTag } from '../StatusTag';

interface DashboardViewProps {
  currentUser: AuthUser;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ currentUser, onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-[#E9DDE1] rounded-2xl animate-pulse p-5" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 h-72 bg-white border border-[#E9DDE1] rounded-2xl animate-pulse" />
          <div className="lg:col-span-5 h-72 bg-white border border-[#E9DDE1] rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#F4C4C7] rounded-2xl p-6 text-center space-y-3 shadow-sm">
        <AlertTriangle className="h-8 w-8 text-[#D94B52] mx-auto" />
        <h3 className="text-base font-semibold text-[#24171C]">Unable to load dashboard</h3>
        <p className="text-sm text-[#5E4B52]">{error || 'Database error'}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#542B3A] text-white text-xs font-medium hover:bg-[#42202D]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const s = data.stats;

  const isHospitalStaff = currentUser.role === 'Hospital Staff';

  const kpis = [
    {
      label: 'Total Donors',
      value: s.total_donors,
      sub: 'Registered blood donors',
      icon: Users,
      accent: 'text-[#542B3A] bg-[#F3E5E7]',
      target: 'donors',
    },
    {
      label: 'Registered Hospitals',
      value: s.registered_hospitals,
      sub: 'Active network facilities',
      icon: Building2,
      accent: 'text-[#6D3D50] bg-[#FAF6F2]',
      target: 'hospitals',
    },
    {
      label: 'Available Blood Units',
      value: s.available_blood_units,
      sub: 'Non-expired ready stock',
      icon: Droplets,
      accent: 'text-[#185D43] bg-[#EEF7F2]',
      target: 'inventory',
    },
    {
      label: 'Active Emergency Requests',
      value: s.active_emergency_requests,
      sub: 'Pending or partial fulfillment',
      icon: Siren,
      accent: s.active_emergency_requests > 0 ? 'text-[#D94B52] bg-[#FDF0F1]' : 'text-[#542B3A] bg-[#F3E5E7]',
      target: 'requests',
    },
    {
      label: 'Organ Donors',
      value: s.organ_donors,
      sub: 'Available or matched registry',
      icon: HeartHandshake,
      accent: 'text-[#542B3A] bg-[#F3E5E7]',
      target: 'organ-donors',
    },
    {
      label: 'Pending Organ Requests',
      value: s.pending_organ_requests,
      sub: 'Recipients on waitlist',
      icon: Activity,
      accent: 'text-[#8F5212] bg-[#FDF5EA]',
      target: 'organ-matching',
    },
    {
      label: 'Units Nearing Expiry',
      value: s.units_nearing_expiry,
      sub: 'Expiring within 7 days',
      icon: Hourglass,
      accent: s.units_nearing_expiry > 0 ? 'text-[#D94B52] bg-[#FDF0F1]' : 'text-[#5E4B52] bg-[#FAF6F2]',
      target: 'inventory',
    },
  ].filter((kpi) => !isHospitalStaff || !['organ-donors', 'organ-matching'].includes(kpi.target));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#24171C]">Clinical Operations Overview</h2>
          <p className="text-xs text-[#7B646C] mt-0.5">
            {isHospitalStaff
              ? 'Live database-aggregated metrics across blood supply and hospital emergency requests'
              : 'Live database-aggregated metrics across blood supply, emergency requests, and organ matching'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E9DDE1] bg-white hover:bg-[#F3E5E7]/50 text-xs font-medium text-[#542B3A] transition-colors shadow-xs"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#C58F9D]" />
          <span>Refresh Live Stats</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          const canNavigateTarget =
            !isHospitalStaff || !['donors', 'hospitals', 'organ-donors', 'organ-matching'].includes(kpi.target);
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => {
                if (canNavigateTarget) onNavigate(kpi.target);
              }}
              className={`text-left bg-white border border-[#E9DDE1] rounded-2xl p-5 transition-all duration-200 flex items-start justify-between gap-3 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] ${
                canNavigateTarget
                  ? 'hover:border-[#C58F9D] hover:shadow-[0_6px_18px_-6px_rgba(84,43,58,0.14)] cursor-pointer'
                  : 'cursor-default'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-[#7B646C]">{kpi.label}</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#24171C] mt-1.5">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[#9E8790] mt-1">{kpi.sub}</div>
              </div>
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${kpi.accent}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <BloodGroupInventoryChart data={data.bloodGroupChart} />
        </div>
        <div className="lg:col-span-5">
          <RequestStatusChart statuses={data.requestStatusChart} urgencies={data.urgencyBreakdown} />
        </div>
      </div>

      {/* Alerts & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-[#E9DDE1] rounded-2xl p-6 space-y-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#24171C]">Expiry &amp; Low-Stock Alerts</h3>
              <p className="text-xs text-[#7B646C]">Units expiring within 7 days &amp; blood groups below 2 available units</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#542B3A] hover:underline"
            >
              Manage Inventory
            </button>
          </div>

          {data.lowStockGroups.length > 0 && (
            <div className="rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] p-3.5">
              <div className="text-xs font-semibold text-[#A8272E] mb-1.5 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-[#D94B52]" />
                <span>Low Stock Blood Groups (&lt; 2 units)</span>
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-[#A8272E] font-mono tabular-nums">
                {data.lowStockGroups.map((g) => (
                  <span key={g.blood_group}>
                    {g.blood_group}: <strong>{g.available_count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.expiringUnits.length === 0 ? (
            <p className="text-sm text-[#7B646C] py-4 text-center">No available units expiring in the next 7 days.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#F3E5E7] text-[#7B646C]">
                    <th className="py-2 font-medium">Unit</th>
                    <th className="py-2 font-medium">Group / Component</th>
                    <th className="py-2 font-medium text-right">Days Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6ECEF]">
                  {data.expiringUnits.map((u) => (
                    <tr key={u.unit_id} className="hover:bg-[#FAF6F2]">
                      <td className="py-2.5 font-mono font-medium text-[#24171C]">{u.unit_code}</td>
                      <td className="py-2.5 text-[#5E4B52]">
                        <span className="font-semibold text-[#542B3A]">{u.blood_group}</span> · {u.component_type}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#D94B52]">
                        {u.days_remaining}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E9DDE1] rounded-2xl p-6 space-y-4 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#24171C]">Recent Database Activity</h3>
              <p className="text-xs text-[#7B646C]">Real-time events recorded in audit_logs</p>
            </div>
            {currentUser.role === 'Administrator' && (
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-semibold text-[#542B3A] hover:underline"
              >
                View All Logs
              </button>
            )}
          </div>

          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-[#7B646C] py-4 text-center">No audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#F6ECEF]">
              {data.recentActivity.slice(0, 6).map((log) => (
                <div key={log.log_id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#24171C] truncate">{log.summary}</div>
                    <div className="text-[11px] text-[#7B646C] mt-0.5 flex items-center gap-1.5">
                      <span className="font-mono text-[#542B3A]">{log.table_name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{log.actor_email || 'DB Trigger'}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusTag label={log.action_type} tone={log.action_type === 'ROLLBACK_TEST' ? 'warning' : 'neutral'} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
