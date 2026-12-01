import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  ClipboardList,
  Database,
  Droplets,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ScrollText,
  ShieldAlert,
  Siren,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api';
import { AuthUser, UserRole } from './types';
import { LoginPage } from './components/LoginPage';
import { DashboardView } from './components/views/DashboardView';
import { DonorsView } from './components/views/DonorsView';
import { InventoryView } from './components/views/InventoryView';
import { RequestsView } from './components/views/RequestsView';
import { HospitalsView } from './components/views/HospitalsView';
import { OrganDonorsView } from './components/views/OrganDonorsView';
import { OrganMatchingView } from './components/views/OrganMatchingView';
import { AllocationsView } from './components/views/AllocationsView';
import { AuditLogsView } from './components/views/AuditLogsView';
import { DbmsLabView } from './components/views/DbmsLabView';
import { UsersView } from './components/views/UsersView';

interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, roles: ['Administrator', 'Blood Bank Staff', 'Hospital Staff'] },
  { id: 'donors', label: 'Donor Management', icon: Users, roles: ['Administrator', 'Blood Bank Staff'] },
  { id: 'inventory', label: 'Blood Inventory', icon: Droplets, roles: ['Administrator', 'Blood Bank Staff', 'Hospital Staff'] },
  { id: 'requests', label: 'Emergency Requests', icon: Siren, roles: ['Administrator', 'Blood Bank Staff', 'Hospital Staff'] },
  { id: 'hospitals', label: 'Hospitals', icon: Building2, roles: ['Administrator', 'Blood Bank Staff'] },
  { id: 'organ-donors', label: 'Organ Donors', icon: HeartHandshake, roles: ['Administrator', 'Blood Bank Staff'] },
  { id: 'organ-matching', label: 'Organ Matching', icon: Activity, roles: ['Administrator', 'Blood Bank Staff'] },
  { id: 'allocations', label: 'Allocation History', icon: ClipboardList, roles: ['Administrator', 'Blood Bank Staff', 'Hospital Staff'] },
  { id: 'users', label: 'User Management', icon: UserCog, roles: ['Administrator'] },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText, roles: ['Administrator'] },
  { id: 'dbms-lab', label: 'DBMS Lab & Demo', icon: Database, roles: ['Administrator', 'Blood Bank Staff'] },
];

const NAV_IDS = new Set(NAV_ITEMS.map((item) => item.id));

export function parseTabFromLocation(pathname: string, search = '', hash = ''): string {
  const params = new URLSearchParams(search);
  const queryTab = params.get('tab')?.trim().toLowerCase();
  if (queryTab && NAV_IDS.has(queryTab)) {
    return queryTab;
  }

  const hashTab = hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (hashTab && NAV_IDS.has(hashTab)) {
    return hashTab;
  }

  const cleanPath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!cleanPath || cleanPath === 'index.html') {
    return 'dashboard';
  }
  const firstSegment = cleanPath.split('/')[0];
  return NAV_IDS.has(firstSegment) ? firstSegment : 'dashboard';
}

export function isTabAllowedForRole(tabId: string, role: UserRole): boolean {
  const item = NAV_ITEMS.find((nav) => nav.id === tabId);
  return item ? item.roles.includes(role) : false;
}

function getTabPath(tabId: string): string {
  return tabId === 'dashboard' ? '/' : `/${tabId}`;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [activeTab, setActiveTab] = useState<string>(() =>
    typeof window !== 'undefined'
      ? parseTabFromLocation(window.location.pathname, window.location.search, window.location.hash)
      : 'dashboard'
  );
  const [accessDeniedNotice, setAccessDeniedNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const resolveTabAccess = useCallback((requestedTab: string, currentUser: AuthUser) => {
    if (isTabAllowedForRole(requestedTab, currentUser.role)) {
      setActiveTab(requestedTab);
      setAccessDeniedNotice(null);
      return;
    }

    const navItem = NAV_ITEMS.find((n) => n.id === requestedTab);
    setActiveTab('dashboard');
    setAccessDeniedNotice(
      navItem
        ? `Access restricted (HTTP 403): ${currentUser.role} accounts cannot access ${navItem.label}.`
        : 'Access restricted (HTTP 403): You do not have permission to open that module.'
    );
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const navigateToTab = useCallback(
    (tabId: string) => {
      if (!user) return;
      if (!isTabAllowedForRole(tabId, user.role)) {
        const navItem = NAV_ITEMS.find((n) => n.id === tabId);
        setAccessDeniedNotice(
          navItem
            ? `Access restricted (HTTP 403): ${user.role} accounts cannot access ${navItem.label}.`
            : 'Access restricted (HTTP 403): You do not have permission to open that module.'
        );
        setActiveTab('dashboard');
        if (typeof window !== 'undefined' && window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
        return;
      }

      setAccessDeniedNotice(null);
      setActiveTab(tabId);
      if (typeof window !== 'undefined') {
        const nextPath = getTabPath(tabId);
        if (window.location.pathname !== nextPath || window.location.search || window.location.hash) {
          window.history.pushState(null, '', nextPath);
        }
      }
    },
    [user]
  );

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/auth/me');
        if (!cancelled && res.user) {
          setUser(res.user);
        }
      } catch {
        // No active session cookie or session expired
      } finally {
        if (!cancelled) {
          setRestoringSession(false);
        }
      }
    };
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const initialTab = parseTabFromLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
    resolveTabAccess(initialTab, user);

    const handleUrlChange = () => {
      const nextTab = parseTabFromLocation(
        window.location.pathname,
        window.location.search,
        window.location.hash
      );
      resolveTabAccess(nextTab, user);
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [user, resolveTabAccess]);

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-[#FAF6F2] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E9DDE1] rounded-2xl px-6 py-5 shadow-sm flex items-center gap-3 text-sm text-[#542B3A] font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[#C58F9D]" />
          <span>Verifying BloodLink session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLoginSuccess={(u) => {
          setUser(u);
          const requestedTab =
            typeof window !== 'undefined'
              ? parseTabFromLocation(window.location.pathname, window.location.search, window.location.hash)
              : 'dashboard';
          resolveTabAccess(requestedTab, u);
        }}
      />
    );
  }

  const allowedNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const safeActiveTab = allowedNavItems.some((item) => item.id === activeTab) ? activeTab : 'dashboard';

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear client state even if network call fails
    }
    setAuthToken(null);
    setUser(null);
    setAccessDeniedNotice(null);
    setActiveTab('dashboard');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  };

  const activeNav = allowedNavItems.find((n) => n.id === safeActiveTab) || allowedNavItems[0];

  const renderContent = () => {
    switch (safeActiveTab) {
      case 'dashboard':
        return <DashboardView currentUser={user} onNavigate={navigateToTab} />;
      case 'donors':
        return <DonorsView currentUser={user} />;
      case 'inventory':
        return <InventoryView currentUser={user} />;
      case 'requests':
        return <RequestsView currentUser={user} />;
      case 'hospitals':
        return <HospitalsView currentUser={user} />;
      case 'organ-donors':
        return <OrganDonorsView currentUser={user} />;
      case 'organ-matching':
        return <OrganMatchingView currentUser={user} />;
      case 'allocations':
        return <AllocationsView currentUser={user} />;
      case 'users':
        return <UsersView currentUser={user} />;
      case 'audit':
        return <AuditLogsView />;
      case 'dbms-lab':
        return <DbmsLabView currentUser={user} />;
      default:
        return <DashboardView currentUser={user} onNavigate={navigateToTab} />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#542B3A] via-[#4B2533] to-[#3B1C28] text-[#FAF6F2]">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#F3E5E7] flex items-center justify-center text-[#542B3A] shrink-0 shadow-sm">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold text-white tracking-tight">BloodLink</div>
            <div className="text-[11px] text-[#DFC4CC]">Blood &amp; Organ DBMS</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#DFC4CC] hover:text-white"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {allowedNavItems.map((item) => {
          const Icon = item.icon;
          const active = safeActiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigateToTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                active
                  ? 'bg-[#F3E5E7] text-[#542B3A] font-semibold shadow-sm'
                  : 'text-[#EAD6DC] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-[#542B3A]' : 'text-[#C58F9D]'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3 bg-[#3A1B27]/50">
        <div className="text-xs">
          <div className="font-semibold text-white truncate">{user.full_name}</div>
          <div className="text-[11px] text-[#C58F9D] font-medium mt-0.5">{user.role}</div>
          {user.hospital_name && (
            <div className="text-[11px] text-[#F3E5E7] truncate mt-0.5">{user.hospital_name}</div>
          )}
          <div className="text-[11px] text-[#DFC4CC]/80 truncate">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-[#FAF6F2] transition-colors"
        >
          <LogOut className="h-3.5 w-3.5 text-[#C58F9D]" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF6F2] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#42202D] sticky top-0 h-screen shadow-md">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#24171C]/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[#E9DDE1] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E9DDE1] text-[#542B3A] hover:bg-[#F3E5E7]/60"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#7B646C] truncate">
              <span className="font-semibold text-[#542B3A]">BloodLink</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#24171C] font-medium truncate">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#7B646C]">
              {user.role}
              {user.hospital_name ? ` (${user.hospital_name})` : ''} · {user.email}
            </span>
            <button
              type="button"
              onClick={() => navigateToTab('requests')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D94B52] hover:bg-[#C23B42] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors shadow-sm"
            >
              <Siren className="h-3.5 w-3.5" />
              <span>Emergency Queue</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {accessDeniedNotice && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-4 py-3 text-xs text-[#A8272E] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#D94B52] shrink-0" />
                <span>{accessDeniedNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setAccessDeniedNotice(null)}
                className="p-1 text-[#A8272E] hover:text-[#542B3A]"
                aria-label="Dismiss access notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {renderContent()}
        </main>
      </div>
    </div>
  );
}
