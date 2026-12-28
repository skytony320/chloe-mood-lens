const BIRTH_DATE_PARTS = { year: 2026, month: 8, day: 26 };

function getHongKongDateParts(date: Date): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? 2026);
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? 8);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? 26);
  return { year, month, day };
}

/**
 * 1-indexed day age for Chloe Lok (DOB 2026-08-26 = D1) in Asia/Hong_Kong timezone.
 */
export function getChloeDayAge(date: Date = new Date()): number {
  const birthUtc = Date.UTC(BIRTH_DATE_PARTS.year, BIRTH_DATE_PARTS.month - 1, BIRTH_DATE_PARTS.day);
  const hk = getHongKongDateParts(date);
  const targetUtc = Date.UTC(hk.year, hk.month - 1, hk.day);
  const diffDays = Math.floor((targetUtc - birthUtc) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function formatChloeDayBadge(date: Date = new Date()): string {
  return `D${getChloeDayAge(date)}`;
}
