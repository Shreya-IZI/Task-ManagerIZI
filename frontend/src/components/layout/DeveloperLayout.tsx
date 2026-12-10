import {
  Bell,
  ClipboardCheck,
  FolderGit2,
  GitBranch,
  LayoutGrid,
  Lightbulb,
  ListTodo,
  Settings,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { AppShell, type NavItem } from './AppShell';

export function DeveloperLayout() {
  const { isLeadOrAbove } = useAuth();

  const navItems: NavItem[] = [
    { to: '/dashboard', label: 'Overview', icon: LayoutGrid },
    { to: '/tasks', label: 'My Tasks', icon: ListTodo },
    { to: '/projects', label: 'Projects', icon: FolderGit2 },
    { to: '/work-logs', label: 'Daily Work Logs', icon: ClipboardCheck },
    { to: '/github-activity', label: 'GitHub Activity', icon: GitBranch },
    { to: '/ideas', label: 'Ideas & Innovation', icon: Lightbulb },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  return (
    <AppShell
      workspaceTitle="Developer Workspace"
      workspaceAccent="violet"
      navItems={navItems}
      switchLink={isLeadOrAbove ? { to: '/admin', label: 'Open Admin Panel' } : undefined}
    />
  );
}
