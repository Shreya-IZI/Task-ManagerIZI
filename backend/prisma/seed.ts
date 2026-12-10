import { PrismaClient, RoleName } from '@prisma/client';

const prisma = new PrismaClient();

const PERMISSIONS: Array<{ key: string; module: string; description: string }> = [
  // Users & Roles
  { key: 'users:read', module: 'users', description: 'View user directory' },
  { key: 'users:create', module: 'users', description: 'Invite and create users' },
  { key: 'users:update', module: 'users', description: 'Edit user profiles and status' },
  { key: 'users:manage_admins', module: 'users', description: 'Create and manage Admin/Super Admin accounts' },
  { key: 'roles:manage', module: 'roles', description: 'Manage roles and permission assignments' },

  // Projects
  { key: 'projects:read_all', module: 'projects', description: 'View all organisation projects' },
  { key: 'projects:read_assigned', module: 'projects', description: 'View assigned projects' },
  { key: 'projects:create', module: 'projects', description: 'Create new projects' },
  { key: 'projects:update', module: 'projects', description: 'Update project details and members' },

  // Tasks
  { key: 'tasks:read_all', module: 'tasks', description: 'View all tasks across projects' },
  { key: 'tasks:read_assigned', module: 'tasks', description: 'View assigned tasks' },
  { key: 'tasks:create', module: 'tasks', description: 'Create and assign tasks' },
  { key: 'tasks:update_any', module: 'tasks', description: 'Update any task' },
  { key: 'tasks:update_own', module: 'tasks', description: 'Update progress on assigned tasks' },

  // Proof of Work
  { key: 'proofs:submit', module: 'proofs', description: 'Submit proof of work for assigned tasks' },
  { key: 'proofs:review', module: 'proofs', description: 'Review, approve, or request changes on proof submissions' },

  // Work Logs & Ideas
  { key: 'work_updates:create', module: 'work_updates', description: 'Submit daily work updates' },
  { key: 'work_updates:read_all', module: 'work_updates', description: 'View team/organisation daily work updates' },
  { key: 'ideas:create', module: 'ideas', description: 'Submit and vote on technical ideas' },
  { key: 'ideas:review', module: 'ideas', description: 'Review, approve, and convert ideas to tasks' },

  // Analytics, Audit & System
  { key: 'reports:view_team', module: 'reports', description: 'View team performance analytics' },
  { key: 'reports:view_all', module: 'reports', description: 'View organisation-wide reports and export' },
  { key: 'audit:read', module: 'audit', description: 'View append-only audit logs' },
  { key: 'settings:manage', module: 'settings', description: 'Configure system integrations and settings' },
];

const ROLE_PERMISSION_MAP: Record<RoleName, string[]> = {
  SUPER_ADMIN: PERMISSIONS.map((p) => p.key),
  ADMIN: [
    'users:read',
    'users:create',
    'users:update',
    'projects:read_all',
    'projects:create',
    'projects:update',
    'tasks:read_all',
    'tasks:create',
    'tasks:update_any',
    'proofs:review',
    'work_updates:create',
    'work_updates:read_all',
    'ideas:create',
    'ideas:review',
    'reports:view_team',
    'reports:view_all',
    'audit:read',
  ],
  TEAM_LEAD: [
    'users:read',
    'projects:read_assigned',
    'projects:update',
    'tasks:read_assigned',
    'tasks:create',
    'tasks:update_any',
    'proofs:submit',
    'proofs:review',
    'work_updates:create',
    'work_updates:read_all',
    'ideas:create',
    'ideas:review',
    'reports:view_team',
  ],
  DEVELOPER: [
    'projects:read_assigned',
    'tasks:read_assigned',
    'tasks:update_own',
    'proofs:submit',
    'work_updates:create',
    'ideas:create',
  ],
};

const DEPARTMENTS = [
  { name: 'Software Engineering', code: 'SWE', description: 'Core application and platform engineering' },
  { name: 'AI & Machine Learning', code: 'AIML', description: 'Computer vision, autonomy, and ML pipelines' },
  { name: 'Ground Control Systems', code: 'GCS', description: 'Mission planning and telemetry interfaces' },
  { name: 'Drone Integration', code: 'DRONE', description: 'Embedded flight control, payloads, and hardware integration' },
  { name: 'Backend & Cloud', code: 'CLOUD', description: 'APIs, distributed systems, and infrastructure' },
  { name: 'Research & Development', code: 'RND', description: 'Exploratory prototyping and technical innovation' },
];

async function main() {
  console.log('Seeding DevTrack RBAC roles, permissions, departments, and defaults...');

  // 1. Upsert Permissions
  const permByKey = new Map<string, string>();
  for (const perm of PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permByKey.set(perm.key, record.id);
  }

  // 2. Upsert Roles & RolePermissions
  const roleMeta: Record<RoleName, { displayName: string; description: string }> = {
    SUPER_ADMIN: {
      displayName: 'Super Admin',
      description: 'Complete system access including admin management, integrations, and audit logs.',
    },
    ADMIN: {
      displayName: 'Admin',
      description: 'Manages employees, projects, tasks, proof reviews, and organisation reports.',
    },
    TEAM_LEAD: {
      displayName: 'Team Lead',
      description: 'Manages assigned projects, assigns tasks, and reviews proof of work.',
    },
    DEVELOPER: {
      displayName: 'Developer',
      description: 'Works on assigned tasks, submits proof of work, daily logs, and ideas.',
    },
  };

  for (const roleName of Object.values(RoleName)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: roleMeta[roleName],
      create: { name: roleName, ...roleMeta[roleName] },
    });

    const keys = ROLE_PERMISSION_MAP[roleName];
    for (const key of keys) {
      const permissionId = permByKey.get(key);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  // 3. Upsert Departments
  for (const dept of DEPARTMENTS) {
    await prisma.department.upsert({
      where: { code: dept.code },
      update: { name: dept.name, description: dept.description },
      create: dept,
    });
  }

  // 4. Default System Settings
  const defaultSettings = [
    { key: 'notifications.emailEnabled', value: { enabled: true } },
    { key: 'uploads.maxFileSizeMb', value: { maxMb: 50 } },
    { key: 'github.autoLinkTaskCodes', value: { enabled: true } },
  ];

  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
