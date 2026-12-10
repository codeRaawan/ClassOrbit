import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const ACADEMIC_MONTHS = [
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
  "January",
  "February",
  "March",
] as const;

export type AcademicMonth = (typeof ACADEMIC_MONTHS)[number];

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, symbol: string = "₹"): string {
  if (isNaN(amount)) return `${symbol}0`;
  return `${symbol}${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateString?: string | Date | null): string {
  if (!dateString) return "—";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function getAcademicMonthIndex(date: Date): number {
  const m = date.getMonth(); // 0 = Jan, 1 = Feb, ..., 10 = Nov, 11 = Dec
  if (m >= 3) {
    // April (3) -> 0, May (4) -> 1, ..., Nov (10) -> 7, Dec (11) -> 8
    return m - 3;
  } else {
    // Jan (0) -> 9, Feb (1) -> 10, Mar (2) -> 11
    return m + 9;
  }
}

export function getApplicableMonthsForStudent(
  admissionDate: Date | string,
  presentDate: Date = new Date()
): string[] {
  const admDate = new Date(admissionDate);
  const now = new Date(presentDate);

  let admIndex = getAcademicMonthIndex(admDate);
  const presIndex = getAcademicMonthIndex(now);

  const admYear = admDate.getFullYear();
  const currentYear = now.getFullYear();
  if (admYear < currentYear - 1) {
    admIndex = 0;
  }

  const startIndex = Math.max(0, Math.min(admIndex, 11));
  const endIndex = Math.max(startIndex, Math.min(presIndex, 11));

  const applicable: string[] = [];
  for (let i = startIndex; i <= endIndex; i++) {
    applicable.push(ACADEMIC_MONTHS[i]);
  }
  return applicable;
}

export function getAcademicMonthBillingDate(
  feeMonth: string,
  sessionStartDate: Date | string = new Date()
): Date {
  const start = new Date(sessionStartDate);
  const startYear = isNaN(start.getFullYear()) ? new Date().getFullYear() : start.getFullYear();
  const monthIdx = ACADEMIC_MONTHS.indexOf(feeMonth as any);
  if (monthIdx === -1) return new Date();

  // ACADEMIC_MONTHS: 0: April, 1: May, ..., 8: December -> startYear
  // 9: January, 10: February, 11: March -> startYear + 1
  if (monthIdx <= 8) {
    const calendarMonth = monthIdx + 3; // April = 3, Dec = 11
    return new Date(Date.UTC(startYear, calendarMonth, 1));
  } else {
    const calendarMonth = monthIdx - 9; // Jan = 0, Feb = 1, Mar = 2
    return new Date(Date.UTC(startYear + 1, calendarMonth, 1));
  }
}

