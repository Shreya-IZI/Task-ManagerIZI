import React, { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from './api';

export type RoleName = 'SUPER_ADMIN' | 'ADMIN' | 'TEAM_LEAD' | 'DEVELOPER';

export interface AuthUser {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  designation: string | null;
  status: string;
  emailNotify: boolean;
  department?: { id: string; name: string; code: string } | null;
  roles: RoleName[];
  permissions: string[];
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAdmin: boolean;
  isLeadOrAbove: boolean;
  hasPermission: (perm: string) => boolean;
  logout: () => Promise<void>;
  refetchUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const res = await api.get<{ user: AuthUser }>('/auth/me');
        return res.user;
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const user = data ?? null;
  const isAdmin = Boolean(user?.roles.some((r) => r === 'SUPER_ADMIN' || r === 'ADMIN'));
  const isLeadOrAbove = Boolean(
    user?.roles.some((r) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'TEAM_LEAD')
  );

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.roles.includes('SUPER_ADMIN')) return true;
    return user.permissions.includes(perm);
  };

  const logout = async () => {
    await api.post('/auth/logout');
    queryClient.setQueryData(['auth', 'me'], null);
    queryClient.clear();
  };

  const refetchUser = async () => {
    await refetch();
  };

  return (
    <AuthContext.Provider
      value={{ user, isLoading, isAdmin, isLeadOrAbove, hasPermission, logout, refetchUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: RoleName[];
}) {
  const { user, isLoading, logout } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-app flex items-center justify-center">
        <div className="flex items-center gap-3 text-muted text-sm">
          <div className="h-5 w-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !user.roles.some((r) => allowedRoles.includes(r))) {
    return (
      <div className="min-h-screen bg-app flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-subtle bg-panel p-6 text-center space-y-4">
          <h2 className="text-lg font-bold text-main">Admin Access Required</h2>
          <p className="text-sm text-muted">
            You are currently signed in as <span className="font-medium text-main">{user.fullName}</span> ({user.employeeId}), which does not have Admin Panel access.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full py-2 px-4 rounded-lg bg-[#6347F5] text-white text-sm font-medium hover:opacity-90 transition"
          >
            Sign Out &amp; Switch Account
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
