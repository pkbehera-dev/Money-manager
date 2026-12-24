export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function getNextMonthlyDateInfo(dayOfMonth: number): {
  label: string;
  daysLeft: number;
  countdown: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const makeClamped = (year: number, month: number, day: number) => {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(Math.max(1, day), lastDay));
  };

  let target = makeClamped(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (target < today) {
    target = makeClamped(today.getFullYear(), today.getMonth() + 1, dayOfMonth);
  }

  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const label = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const countdown =
    daysLeft === 0 ? 'TODAY' : daysLeft === 1 ? 'Tomorrow' : `in ${daysLeft}d`;

  return { label, daysLeft, countdown };
}

export function getIsoDateInfo(isoDate: string): {
  label: string;
  daysLeft: number;
  countdown: string;
} {
  const target = new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(target.getTime())) {
    return { label: isoDate, daysLeft: 999, countdown: '' };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const label = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const countdown =
    daysLeft < 0
      ? `${Math.abs(daysLeft)}d overdue`
      : daysLeft === 0
        ? 'TODAY'
        : daysLeft === 1
          ? 'Tomorrow'
          : `in ${daysLeft}d`;

  return { label, daysLeft, countdown };
}
