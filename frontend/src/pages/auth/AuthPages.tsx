import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, CheckCircle2, Lock, Mail, Terminal } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, CardContent, Input } from '@/components/ui/primitives';
import { ErrorState } from '@/components/shared/StateViews';

const loginSchema = z.object({
  identifier: z.string().min(1, 'User ID or email is required'),
  password: z.string().min(1, 'Password is required'),
});

export function LoginPage() {
  const navigate = useNavigate();
  const { refetchUser } = useAuth();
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
      await refetchUser();
      const isAdmin = res.user.roles.some((r) => r === 'SUPER_ADMIN' || r === 'ADMIN');
      navigate(isAdmin ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex items-center justify-center bg-white rounded-2xl px-4 py-2 shadow-sm border border-subtle">
            <img src="/devtrack-logo.png" alt="DevTrack" className="h-9 w-auto object-contain" />
          </div>
          <p className="text-sm text-muted">
            Internal Engineering, Task &amp; Proof of Work Platform
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-4">
            {error && <ErrorState message={error} />}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted">User ID or Work Email</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-muted absolute left-3 top-2.5" />
                  <Input
                    type="text"
                    placeholder="EMP-0002 or engineer@company.internal"
                    className="pl-9"
                    {...register('identifier')}
                  />
                </div>
                {errors.identifier && (
                  <p className="text-xs text-red-400">{errors.identifier.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted">Password</label>
                  <Link to="/forgot-password" className="text-xs text-blue-400 hover:underline">
                    Forgot password?
                  </Link>
                </div>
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
                {isSubmitting ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <p className="text-[11px] text-center text-muted pt-2 border-t border-subtle">
              Access is invitation-only. Contact your Administrator if you need an account.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

const passwordSetSchema = z
  .object({
    password: z.string().min(10, 'Password must be at least 10 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof passwordSetSchema>>({
    resolver: zodResolver(passwordSetSchema),
  });

  const onSubmit = async (values: z.infer<typeof passwordSetSchema>) => {
    setError(null);
    try {
      await api.post('/auth/accept-invitation', { token, password: values.password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to activate account');
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 space-y-4">
          <h1 className="text-xl font-bold text-main">Activate Your DevTrack Account</h1>
          {!token && <ErrorState message="Missing invitation token in URL." />}
          {error && <ErrorState message={error} />}
          {done ? (
            <div className="space-y-4 text-center py-4">
              <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
              <p className="text-sm text-main">Your account is now active.</p>
              <Link to="/login">
                <Button className="w-full">Proceed to Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted">Choose Password (min 10 chars)</label>
                <Input type="password" {...register('password')} />
                {errors.password && <p className="text-xs text-red-400">{errors.password.message}</p>}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted">Confirm Password</label>
                <Input type="password" {...register('confirmPassword')} />
                {errors.confirmPassword && (
                  <p className="text-xs text-red-400">{errors.confirmPassword.message}</p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting || !token}>
                {isSubmitting ? 'Activating...' : 'Set Password & Activate'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 space-y-4">
          <h1 className="text-xl font-bold text-main">Reset Password</h1>
          {sent ? (
            <div className="space-y-4">
              <p className="text-sm text-muted">
                If an active account matches <strong className="text-main">{email}</strong>, a reset
                link has been dispatched.
              </p>
              <Link to="/login">
                <Button variant="outline" className="w-full">Back to Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSend} className="space-y-4">
              <Input
                type="email"
                required
                placeholder="Enter your work email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Sending...' : 'Send Reset Link'}
              </Button>
              <Link to="/login" className="block text-center text-xs text-muted hover:text-main">
                Back to Sign In
              </Link>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof passwordSetSchema>>({
    resolver: zodResolver(passwordSetSchema),
  });

  const onSubmit = async (values: z.infer<typeof passwordSetSchema>) => {
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, password: values.password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset password');
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 space-y-4">
          <h1 className="text-xl font-bold text-main">Set New Password</h1>
          {error && <ErrorState message={error} />}
          {done ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
              <p className="text-sm text-main">Password updated successfully.</p>
              <Link to="/login">
                <Button className="w-full">Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input type="password" placeholder="New password (min 10 chars)" {...register('password')} />
              {errors.password && <p className="text-xs text-red-400">{errors.password.message}</p>}
              <Input type="password" placeholder="Confirm password" {...register('confirmPassword')} />
              {errors.confirmPassword && (
                <p className="text-xs text-red-400">{errors.confirmPassword.message}</p>
              )}
              <Button type="submit" className="w-full" disabled={isSubmitting || !token}>
                {isSubmitting ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
