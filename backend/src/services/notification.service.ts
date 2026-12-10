import { NotificationType } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { sendEmail } from './email.service.js';
import { logger } from '../config/logger.js';

export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl?: string;
}): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true, emailNotify: true, fullName: true },
    });

    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        linkUrl: input.linkUrl ?? null,
      },
    });

    if (user?.emailNotify && user.email) {
      const setting = await prisma.systemSetting.findUnique({
        where: { key: 'notifications.emailEnabled' },
      });
      const enabled = (setting?.value as { enabled?: boolean } | null)?.enabled ?? true;
      if (enabled) {
        await sendEmail({
          to: user.email,
          subject: `[DevTrack] ${input.title}`,
          html: `<p>Hi ${user.fullName},</p><p>${input.message}</p>${
            input.linkUrl ? `<p><a href="${input.linkUrl}">View in DevTrack</a></p>` : ''
          }`,
          text: `${input.title}\n\n${input.message}`,
        });
      }
    }
  } catch (err) {
    logger.error('Failed to dispatch notification', {
      userId: input.userId,
      type: input.type,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
