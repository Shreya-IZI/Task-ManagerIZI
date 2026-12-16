import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, MailPlus, Search, ShieldPlus, UserPlus } from 'lucide-react';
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
  const [deptFilter, setDeptFilter] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamError, setTeamError] = useState<string | null>(null);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleBase, setNewRoleBase] = useState<'DEVELOPER' | 'TEAM_LEAD'>('DEVELOPER');
  const [roleError, setRoleError] = useState<string | null>(null);

  const [editUser, setEditUser] = useState<any | null>(null);
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editDepartmentId, setEditDepartmentId] = useState('');
  const [editRoleName, setEditRoleName] = useState('DEVELOPER');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [createMode, setCreateMode] = useState<'direct' | 'invite'>('direct');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [designation, setDesignation] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [roleName, setRoleName] = useState('DEVELOPER');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = currentUser?.roles.includes('SUPER_ADMIN');

  const { data, isLoading } = useQuery({
    queryKey: ['users', search, statusFilter, roleFilter, deptFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      if (roleFilter) p.set('role', roleFilter);
      if (deptFilter) p.set('departmentId', deptFilter);
      return api.get<{ users: any[] }>(`/users?${p.toString()}`);
    },
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get<{ roles: any[] }>('/users/meta/roles'),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post<{ invitationLink?: string; user?: { employeeId: string; email: string } }>('/users', {
        fullName,
        email,
        employeeId,
        ...(createMode === 'direct' ? { password } : {}),
        designation,
        departmentId: departmentId || null,
        roleName,
      }),
    onSuccess: (res) => {
      setError(null);
      if (createMode === 'direct' && res.user) {
        setInviteLink(
          `User created: User ID "${res.user.employeeId}" (${res.user.email}) is active and can now log in on the frontend.`
        );
        setInviteOpen(false);
      } else {
        setInviteLink(
          res.invitationLink
            ? `Invitation Link (dev mode): ${res.invitationLink}`
            : 'Invitation email sent.'
        );
      }
      setFullName('');
      setEmail('');
      setEmployeeId('');
      setPassword('');
      setDesignation('');
      invalidate();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create user'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/users/${id}/status`, { status }),
    onSuccess: invalidate,
  });

  const updateUserMutation = useMutation({
    mutationFn: () =>
      api.patch(`/users/${editUser.id}`, {
        employeeId: editEmployeeId.trim(),
        departmentId: editDepartmentId || null,
        roleName: editRoleName,
        ...(editPassword ? { password: editPassword } : {}),
      }),
    onSuccess: () => {
      setEditError(null);
      setInviteLink(`Updated user "${editUser.fullName}" (User ID: ${editEmployeeId.trim()}).`);
      setEditUser(null);
      setEditPassword('');
      invalidate();
    },
    onError: (err) => setEditError(err instanceof ApiError ? err.message : 'Failed to update user'),
  });

  const createTeamMutation = useMutation({
    mutationFn: () =>
      api.post<{ department: { id: string; name: string; code: string } }>('/users/meta/departments', {
        name: teamName,
        ...(teamCode.trim() ? { code: teamCode.trim() } : {}),
        ...(teamDesc.trim() ? { description: teamDesc.trim() } : {}),
      }),
    onSuccess: (res) => {
      setTeamError(null);
      setTeamName('');
      setTeamCode('');
      setTeamDesc('');
      setTeamModalOpen(false);
      setDepartmentId(res.department.id);
      setInviteLink(`New team "${res.department.name}" (${res.department.code}) created.`);
      queryClient.invalidateQueries({ queryKey: ['departments'] });
    },
    onError: (err) => setTeamError(err instanceof ApiError ? err.message : 'Failed to create team'),
  });

  const createRoleMutation = useMutation({
    mutationFn: () =>
      api.post<{ role: { id: string; name: string; displayName: string } }>('/users/meta/roles', {
        displayName: newRoleName,
        ...(newRoleDesc.trim() ? { description: newRoleDesc.trim() } : {}),
        baseRole: newRoleBase,
      }),
    onSuccess: (res) => {
      setRoleError(null);
      setNewRoleName('');
      setNewRoleDesc('');
      setNewRoleBase('DEVELOPER');
      setRoleModalOpen(false);
      setRoleName(res.role.name);
      setInviteLink(`New role "${res.role.displayName}" (${res.role.name}) created.`);
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) => setRoleError(err instanceof ApiError ? err.message : 'Failed to create role'),
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) => api.post<{ invitationLink?: string }>(`/users/${id}/resend-invitation`),
    onSuccess: (res) => {
      if (res.invitationLink) setInviteLink(res.invitationLink);
    },
  });

  const users = data?.users ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">User &amp; Role Management</h1>
          <p className="text-xs text-muted">Invite employees, assign roles, and control account access</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => { setTeamError(null); setTeamModalOpen(true); }}>
            <FolderPlus className="h-4 w-4" /> Add New Team
          </Button>
          <Button variant="outline" onClick={() => { setRoleError(null); setRoleModalOpen(true); }}>
            <ShieldPlus className="h-4 w-4" /> Add New Role
          </Button>
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" /> Create User
          </Button>
        </div>
      </div>

      {inviteLink && (
        <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs flex items-center justify-between gap-2">
          <span className="text-blue-700 dark:text-blue-300 break-all font-medium">
            {inviteLink}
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
        <Select className="w-44" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">All Teams</option>
          {(deptData?.departments ?? []).map((d: any) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>
        <Select className="w-40" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">All Roles</option>
          {(rolesData?.roles ?? []).map((r: any) => (
            <option key={r.id} value={r.name}>{r.displayName}</option>
          ))}
        </Select>
        <Select className="w-40" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_INVITE">Pending Invite</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
      </div>

      {isLoading ? (
        <LoadingState label="Loading user directory..." />
      ) : (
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
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditUser(u);
                        setEditEmployeeId(u.employeeId);
                        setEditDepartmentId(u.department?.id ?? '');
                        setEditRoleName(u.roles?.[0]?.name ?? 'DEVELOPER');
                        setEditPassword('');
                        setEditError(null);
                      }}
                    >
                      Edit / Password
                    </Button>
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
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Create / Invite User">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            inviteMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="flex rounded-lg bg-panel p-1 border border-subtle text-xs">
            <button
              type="button"
              onClick={() => setCreateMode('direct')}
              className={`flex-1 py-1.5 rounded-md font-medium transition ${
                createMode === 'direct' ? 'bg-[#6347F5] text-white' : 'text-muted hover:text-main'
              }`}
            >
              User ID &amp; Password
            </button>
            <button
              type="button"
              onClick={() => setCreateMode('invite')}
              className={`flex-1 py-1.5 rounded-md font-medium transition ${
                createMode === 'invite' ? 'bg-[#6347F5] text-white' : 'text-muted hover:text-main'
              }`}
            >
              Email Invitation
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Full Name" autoComplete="off" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input placeholder="User ID (e.g. EMP-0002)" autoComplete="off" required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} />
          </div>
          <Input type="email" placeholder="Work Email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {createMode === 'direct' && (
            <Input
              type="password"
              placeholder="Password (min 6 characters)"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <Input placeholder="Designation (e.g. Senior Backend Engineer)" value={designation} onChange={(e) => setDesignation(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">Select Team / Department</option>
                {(deptData?.departments ?? []).map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => { setTeamError(null); setTeamModalOpen(true); }}
                className="text-[11px] text-blue-500 hover:underline font-medium"
              >
                + Add new team
              </button>
            </div>
            <div className="space-y-1">
              <Select value={roleName} onChange={(e) => setRoleName(e.target.value)}>
                {(rolesData?.roles ?? [])
                  .filter((r: any) => isSuperAdmin || (r.name !== 'ADMIN' && r.name !== 'SUPER_ADMIN'))
                  .map((r: any) => (
                    <option key={r.id} value={r.name}>{r.displayName}</option>
                  ))}
              </Select>
              <button
                type="button"
                onClick={() => { setRoleError(null); setRoleModalOpen(true); }}
                className="text-[11px] text-blue-500 hover:underline font-medium"
              >
                + Add new role
              </button>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={inviteMutation.isPending}>
              {createMode === 'direct' ? 'Create User' : 'Send Invitation'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editUser)} onClose={() => setEditUser(null)} title={`Edit User — ${editUser?.fullName ?? ''}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateUserMutation.mutate();
          }}
          className="space-y-3"
        >
          {editError && <ErrorState message={editError} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">User ID</label>
            <Input
              placeholder="e.g. EMP-0002"
              autoComplete="off"
              required
              value={editEmployeeId}
              onChange={(e) => setEditEmployeeId(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Team / Department</label>
              <Select value={editDepartmentId} onChange={(e) => setEditDepartmentId(e.target.value)}>
                <option value="">No Team</option>
                {(deptData?.departments ?? []).map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Role</label>
              <Select value={editRoleName} onChange={(e) => setEditRoleName(e.target.value)}>
                {(rolesData?.roles ?? [])
                  .filter((r: any) => isSuperAdmin || (r.name !== 'ADMIN' && r.name !== 'SUPER_ADMIN'))
                  .map((r: any) => (
                    <option key={r.id} value={r.name}>{r.displayName}</option>
                  ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">New Password (leave blank to keep current)</label>
            <Input
              type="password"
              placeholder="Min 6 characters"
              autoComplete="new-password"
              minLength={6}
              value={editPassword}
              onChange={(e) => setEditPassword(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="submit" disabled={updateUserMutation.isPending}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      <Modal open={teamModalOpen} onClose={() => setTeamModalOpen(false)} title="Add New Team">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTeamMutation.mutate();
          }}
          className="space-y-3"
        >
          {teamError && <ErrorState message={teamError} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Team Name</label>
            <Input
              placeholder="e.g. Mobile Engineering, QA Team"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Team Code (optional)</label>
            <Input
              placeholder="e.g. MOBILE (auto-generated if blank)"
              value={teamCode}
              onChange={(e) => setTeamCode(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Description (optional)</label>
            <Input
              placeholder="What does this team own?"
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTeamModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createTeamMutation.isPending}>Create Team</Button>
          </div>
        </form>
      </Modal>

      <Modal open={roleModalOpen} onClose={() => setRoleModalOpen(false)} title="Add New Role">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRoleMutation.mutate();
          }}
          className="space-y-3"
        >
          {roleError && <ErrorState message={roleError} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Role Name</label>
            <Input
              placeholder="e.g. QA Engineer, UI/UX Designer"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Permission Preset</label>
            <Select value={newRoleBase} onChange={(e) => setNewRoleBase(e.target.value as 'DEVELOPER' | 'TEAM_LEAD')}>
              <option value="DEVELOPER">Developer Access (Tasks, Proofs, Work Logs, Ideas)</option>
              <option value="TEAM_LEAD">Team Lead Access (Includes Proof Review &amp; Task Assignment)</option>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Description (optional)</label>
            <Input
              placeholder="Role responsibilities"
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRoleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createRoleMutation.isPending}>Create Role</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
