import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MailPlus, Search, UserPlus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Button, Card, Input, Modal, Select } from '@/components/ui/primitives';
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function UsersManagementPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [designation, setDesignation] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [roleName, setRoleName] = useState('DEVELOPER');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = currentUser?.roles.includes('SUPER_ADMIN');

  const { data, isLoading } = useQuery({
    queryKey: ['users', search, statusFilter, roleFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      if (roleFilter) p.set('role', roleFilter);
      return api.get<{ users: any[] }>(`/users?${p.toString()}`);
    },
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post<{ invitationLink?: string }>('/users', {
        fullName,
        email,
        employeeId,
        designation,
        departmentId: departmentId || null,
        roleName,
      }),
    onSuccess: (res) => {
      setError(null);
      setInviteLink(res.invitationLink || 'Invitation email sent.');
      setFullName('');
      setEmail('');
      setEmployeeId('');
      setDesignation('');
      invalidate();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to invite user'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/users/${id}/status`, { status }),
    onSuccess: invalidate,
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) => api.post<{ invitationLink?: string }>(`/users/${id}/resend-invitation`),
    onSuccess: (res) => {
      if (res.invitationLink) setInviteLink(res.invitationLink);
    },
  });

  if (isLoading) return <LoadingState label="Loading user directory..." />;

  const users = data?.users ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">User &amp; Role Management</h1>
          <p className="text-xs text-muted">Invite employees, assign roles, and control account access</p>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <UserPlus className="h-4 w-4" /> Invite User
        </Button>
      </div>

      {inviteLink && (
        <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs flex items-center justify-between gap-2">
          <span className="text-blue-300 break-all">
            Invitation Link (dev mode): <code>{inviteLink}</code>
          </span>
          <button onClick={() => setInviteLink(null)} className="text-muted hover:text-main">
            ✕
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative w-64">
          <Search className="h-4 w-4 text-muted absolute left-3 top-2.5" />
          <Input
            placeholder="Search name, email, EMP ID..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select className="w-40" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">All Roles</option>
          <option value="SUPER_ADMIN">Super Admin</option>
          <option value="ADMIN">Admin</option>
          <option value="TEAM_LEAD">Team Lead</option>
          <option value="DEVELOPER">Developer</option>
        </Select>
        <Select className="w-40" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_INVITE">Pending Invite</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Full Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">{u.employeeId}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.fullName}</p>
                    <p className="text-xs text-muted">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {u.department?.name || '—'}
                    {u.designation && <span className="block">{u.designation}</span>}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {u.roles.map((r: any) => (
                      <StatusBadge key={r.id} value={r.name} />
                    ))}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={u.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDate(u.createdAt)}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {u.status === 'PENDING_INVITE' && (
                      <Button size="sm" variant="ghost" onClick={() => resendMutation.mutate(u.id)}>
                        <MailPlus className="h-3.5 w-3.5" /> Resend
                      </Button>
                    )}
                    {u.id !== currentUser?.id && (
                      <Button
                        size="sm"
                        variant={u.status === 'ACTIVE' ? 'outline' : 'success'}
                        onClick={() =>
                          statusMutation.mutate({
                            id: u.id,
                            status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                          })
                        }
                      >
                        {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite New Employee">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            inviteMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input placeholder="Employee ID (e.g. EMP-102)" required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} />
          </div>
          <Input type="email" placeholder="Work Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input placeholder="Designation (e.g. Senior Backend Engineer)" value={designation} onChange={(e) => setDesignation(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Select Department</option>
              {(deptData?.departments ?? []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
            <Select value={roleName} onChange={(e) => setRoleName(e.target.value)}>
              <option value="DEVELOPER">Developer</option>
              <option value="TEAM_LEAD">Team Lead</option>
              {isSuperAdmin && <option value="ADMIN">Admin</option>}
              {isSuperAdmin && <option value="SUPER_ADMIN">Super Admin</option>}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={inviteMutation.isPending}>Send Invitation</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
