import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { SmartAlert } from './alerts';

const DAILY_REMINDER_ID = 1001;
const TEST_NOTIFICATION_ID = 1099;
const REMINDER_CHANNEL_ID = 'mm_reminders';

function parseReminderTime(timeStr?: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeStr ?? '').trim());
  if (!m) return { hour: 9, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(m[1])));
  const minute = Math.max(0, Math.min(59, Number(m[2])));
  return { hour, minute };
}

async function ensureReminderChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Bills & EMI Reminders',
      description: 'Daily offline reminders for upcoming EMIs, credit card bills, and alerts',
      importance: 4, // HIGH — shows heads-up notification properly on Android 8+
      sound: 'default',
      vibration: true,
    });
  } catch {
    // ignore on platforms without channels
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await ensureReminderChannel();
    const status = await LocalNotifications.requestPermissions();
    return status.display === 'granted';
  } catch {
    return false;
  }
}

export async function sendTestNativeNotification(): Promise<{ ok: boolean; message: string }> {
  if (!Capacitor.isNativePlatform()) {
    return {
      ok: false,
      message: 'Test push notifications run inside the installed Android APK.',
    };
  }
  try {
    const granted = await requestNativeNotificationPermission();
    if (!granted) {
      return {
        ok: false,
        message: 'Notification permission is denied. Enable it in Android Settings → Apps → Money Manager.',
      };
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          channelId: REMINDER_CHANNEL_ID,
          title: 'Money Manager Reminder',
          body: 'Notifications are working properly on this device!',
          schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true },
        },
      ],
    });
    return { ok: true, message: 'Test notification sent! You should see it in ~2 seconds.' };
  } catch {
    return { ok: false, message: 'Could not schedule test notification.' };
  }
}

export async function syncNativeReminderNotification(
  alerts: SmartAlert[],
  enabled: boolean,
  reminderTime = '09:00'
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: DAILY_REMINDER_ID }] });
    if (!enabled) return;

    await ensureReminderChannel();
    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') return;

    const urgent = alerts.filter((a) => a.tier === 'critical' || a.tier === 'upcoming');
    if (urgent.length === 0) return;

    const top = urgent[0];
    const extra = urgent.length > 1 ? ` (+${urgent.length - 1} more)` : '';
    const { hour, minute } = parseReminderTime(reminderTime);

    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_ID,
          channelId: REMINDER_CHANNEL_ID,
          title: `Money Manager: ${top.title}`,
          body: `${top.detail}${extra}`,
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch {
    // ignore notification errors on unsupported devices
  }
}
