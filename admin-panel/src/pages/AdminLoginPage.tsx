import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Lock, ShieldCheck, User } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, CardContent, Input } from '@/components/ui/primitives';
import { ErrorState } from '@/components/shared/StateViews';

const loginSchema = z.object({
  identifier: z.string().min(1, 'Admin User ID or email is required'),
  password: z.string().min(1, 'Password is required'),
});

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'TEAM_LEAD'];

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { refetchUser, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setError(null);
    try {
      const res = await api.post<{ user: { roles: string[] } }>('/auth/login', values);
      const hasAdminAccess = res.user.roles.some((r) => ADMIN_ROLES.includes(r));
      if (!hasAdminAccess) {
        await logout();
        setError('Access denied. Administrator or Team Lead role required.');
        return;
      }
      await refetchUser();
      navigate('/admin');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex items-center justify-center bg-white rounded-2xl px-4 py-2 shadow-sm border border-subtle">
            <img src="/devtrack-logo.png" alt="DevTrack Admin" className="h-9 w-auto object-contain" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-main">Admin Panel</h1>
          <p className="text-sm text-muted">
            User Provisioning, Project Control &amp; Proof Review
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-4">
            {error && <ErrorState message={error} />}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted">Admin User ID or Email</label>
                <div className="relative">
                  <User className="h-4 w-4 text-muted absolute left-3 top-2.5" />
                  <Input
                    type="text"
                    placeholder="EMP-0001 or admin@company.internal"
                    className="pl-9"
                    {...register('identifier')}
                  />
                </div>
                {errors.identifier && (
                  <p className="text-xs text-red-400">{errors.identifier.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted">Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-muted absolute left-3 top-2.5" />
                  <Input
                    type="password"
                    placeholder="••••••••••••"
                    className="pl-9"
                    {...register('password')}
                  />
                </div>
                {errors.password && (
                  <p className="text-xs text-red-400">{errors.password.message}</p>
                )}
              </div>

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign In to Admin Panel'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
