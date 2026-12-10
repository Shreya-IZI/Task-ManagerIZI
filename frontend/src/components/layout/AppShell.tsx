import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  ChevronRight,
  Layers,
  LogOut,
  Menu,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

const PROJECT_DOT_COLORS = [
  'bg-[#6347F5]',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-rose-500',
];

export function AppShell({
  workspaceTitle,
  workspaceAccent = 'violet',
  navItems,
  switchLink,
}: {
  workspaceTitle: string;
  workspaceAccent?: 'violet' | 'emerald' | 'blue';
  navItems: NavItem[];
  switchLink?: { to: string; label: string };
}) {
  const { user, isLeadOrAbove, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ notifications: unknown[]; unreadCount: number }>('/notifications'),
    refetchInterval: 30_000,
  });

  const { data: projData } = useQuery({
    queryKey: ['projects', 'sidebar'],
    queryFn: () => api.get<{ projects: Array<{ id: string; code: string; name: string }> }>('/projects'),
    staleTime: 60_000,
  });

  const unreadCount = notifData?.unreadCount ?? 0;
  const sidebarProjects = (projData?.projects ?? []).slice(0, 5);

  const initials = (user?.fullName || 'DT')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const breadcrumbs = location.pathname
    .split('/')
    .filter(Boolean)
    .map((seg) => seg.replace(/-/g, ' '));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-app text-main flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-panel border-r border-subtle flex flex-col transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div
              className={cn(
                'h-8 w-8 rounded-xl flex items-center justify-center text-white shadow-xs',
                workspaceAccent === 'emerald' ? 'bg-emerald-600' : 'bg-[#6347F5]'
              )}
            >
              {workspaceAccent === 'emerald' ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Layers className="h-4 w-4" />
              )}
            </div>
            <span className="font-bold tracking-tight text-base text-main">DevTrack</span>
          </Link>
          <button
            className="lg:hidden text-muted hover:text-main"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace Card */}
        <div className="px-4 pb-3">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-app border border-subtle">
            <div className="h-8 w-8 rounded-lg bg-[#F4F3FF] dark:bg-violet-500/20 text-[#6347F5] dark:text-violet-300 font-bold text-xs flex items-center justify-center">
              {workspaceAccent === 'emerald' ? 'AD' : 'DT'}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-main truncate">DevTrack Studio</p>
              <p className="text-[11px] text-muted truncate">{workspaceTitle}</p>
            </div>
          </div>
        </div>

        <div className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
          {/* Workspace Nav */}
          <div>
            <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
              Workspace
            </p>
            <nav className="space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/admin'}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-[#F4F3FF] text-[#6347F5] dark:bg-violet-500/15 dark:text-violet-300'
                          : 'text-muted hover:text-main hover:bg-muted-surface'
                      )
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#6347F5] text-white">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {/* Live Projects List */}
          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Projects
              </span>
              {isLeadOrAbove && (
                <Link
                  to="/admin/projects"
                  title="New Project"
                  className="text-muted hover:text-main"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
            <div className="space-y-0.5">
              {sidebarProjects.length === 0 ? (
                <p className="px-3 py-1.5 text-xs text-muted">No active projects</p>
              ) : (
                sidebarProjects.map((p, idx) => (
                  <Link
                    key={p.id}
                    to={`/projects/${p.id}`}
                    onClick={() => setSidebarOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-medium text-muted hover:text-main hover:bg-muted-surface transition-colors"
                  >
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full shrink-0',
                        PROJECT_DOT_COLORS[idx % PROJECT_DOT_COLORS.length]
                      )}
                    />
                    <span className="truncate">{p.name}</span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Bottom Switcher + Profile */}
        <div className="p-3 border-t border-subtle space-y-2">
          {switchLink && (
            <Link
              to={switchLink.to}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium bg-app border border-subtle hover:border-[#6347F5]/40 text-main transition-colors"
            >
              <span>{switchLink.label}</span>
              <ChevronRight className="h-3.5 w-3.5 text-muted" />
            </Link>
          )}
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-muted-surface transition-colors">
            <div className="h-8 w-8 rounded-full bg-[#F4F3FF] dark:bg-violet-500/20 text-[#6347F5] dark:text-violet-300 text-xs font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-main truncate">{user?.fullName}</p>
              <p className="text-[11px] text-muted truncate">
                {user?.roles[0]?.replace(/_/g, ' ') || 'Personal workspace'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 px-4 lg:px-8 bg-panel/80 backdrop-blur-xs border-b border-subtle flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden p-2 rounded-xl text-muted hover:text-main hover:bg-muted-surface"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-muted capitalize">
              <span>DevTrack</span>
              {breadcrumbs.map((b, i) => (
                <React.Fragment key={i}>
                  <ChevronRight className="h-3.5 w-3.5" />
                  <span className={i === breadcrumbs.length - 1 ? 'text-main font-medium' : ''}>
                    {b}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleTheme}
              title="Toggle Dark / Light mode"
              className="p-2 rounded-xl text-muted hover:text-main hover:bg-muted-surface cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              to="/notifications"
              className="relative p-2 rounded-xl text-muted hover:text-main hover:bg-muted-surface"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 h-4 min-w-4 px-1 rounded-full bg-[#6347F5] text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </Link>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-muted hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
