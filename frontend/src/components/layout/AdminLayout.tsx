import {
  Activity,
  BarChart3,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { AppShell, type NavItem } from './AppShell';

export function AdminLayout() {
  const { isAdmin, hasPermission } = useAuth();

  const navItems: NavItem[] = [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard },
    ...(hasPermission('users:read')
      ? [{ to: '/admin/users', label: 'Users & Roles', icon: Users }]
      : []),
    { to: '/admin/projects', label: 'Projects', icon: FolderKanban },
    { to: '/admin/tasks', label: 'Task Assignment', icon: ClipboardList },
    { to: '/admin/proof-reviews', label: 'Proof Review Queue', icon: ShieldCheck },
    { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    ...(isAdmin ? [{ to: '/admin/audit-logs', label: 'Audit Logs', icon: Activity }] : []),
    ...(hasPermission('settings:manage')
      ? [{ to: '/admin/settings', label: 'System Config', icon: Settings2 }]
      : []),
  ];

  return (
    <AppShell
      workspaceTitle="Admin Control Plane"
      workspaceAccent="emerald"
      navItems={navItems}
      switchLink={{ to: '/dashboard', label: 'Developer Workspace' }}
    />
  );
}
