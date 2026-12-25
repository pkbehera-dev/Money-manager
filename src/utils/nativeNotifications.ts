import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { SmartAlert } from './alerts';

const DAILY_REMINDER_ID = 1001;

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const status = await LocalNotifications.requestPermissions();
    return status.display === 'granted';
  } catch {
    return false;
  }
}

export async function syncNativeReminderNotification(
  alerts: SmartAlert[],
  enabled: boolean
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: DAILY_REMINDER_ID }] });
    if (!enabled) return;

    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') return;

    const urgent = alerts.filter((a) => a.tier === 'critical' || a.tier === 'upcoming');
    if (urgent.length === 0) return;

    const top = urgent[0];
    const extra = urgent.length > 1 ? ` (+${urgent.length - 1} more)` : '';

    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_ID,
          title: `Money Manager: ${top.title}`,
          body: `${top.detail}${extra}`,
          schedule: {
            on: { hour: 9, minute: 0 },
            repeats: true,
            allowWhileIdle: true,
          },
          smallIcon: 'ic_launcher_foreground',
        },
      ],
    });
  } catch {
    // ignore notification errors on unsupported devices
  }
}
