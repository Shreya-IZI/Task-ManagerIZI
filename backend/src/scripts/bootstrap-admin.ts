import 'dotenv/config';
import bcrypt from 'bcryptjs';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { AccountStatus, PrismaClient, RoleName } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const existingSuperAdmin = await prisma.userRole.findFirst({
    where: { role: { name: RoleName.SUPER_ADMIN } },
    include: { user: true },
  });

  if (existingSuperAdmin) {
    console.log(`Super Admin already exists (${existingSuperAdmin.user.email}). Bootstrap aborted.`);
    return;
  }

  let email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  let fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const employeeId = process.env.BOOTSTRAP_ADMIN_EMPLOYEE_ID?.trim() || 'EMP-0001';

  if (!email || !fullName || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!fullName) fullName = (await rl.question('Super Admin Full Name: ')).trim();
      if (!email) email = (await rl.question('Super Admin Email: ')).trim().toLowerCase();
      if (!password) password = await rl.question('Super Admin Password (min 12 chars): ');
    } finally {
      rl.close();
    }
  }

  if (!email || !fullName || !password || password.length < 12) {
    throw new Error('Valid email, fullName, and password (min 12 characters) are required.');
  }

  const superAdminRole = await prisma.role.findUnique({ where: { name: RoleName.SUPER_ADMIN } });
  if (!superAdminRole) {
    throw new Error('SUPER_ADMIN role not found. Run `npm run db:seed` first.');
  }

  const rounds = Number(process.env.BCRYPT_ROUNDS || 12);
  const passwordHash = await bcrypt.hash(password, rounds);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        employeeId,
        fullName,
        email: email!.toLowerCase(),
        passwordHash,
        designation: 'Platform Super Administrator',
        status: AccountStatus.ACTIVE,
      },
    });

    await tx.userRole.create({
      data: {
        userId: created.id,
        roleId: superAdminRole.id,
      },
    });

    await tx.activityLog.create({
      data: {
        userId: created.id,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        entityType: 'USER',
        entityId: created.id,
        newValue: { email: created.email, employeeId: created.employeeId },
      },
    });

    return created;
  });

  console.log(`Initial Super Admin created successfully: ${user.email} (${user.employeeId})`);
}

main()
  .catch((err) => {
    console.error('Bootstrap failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
