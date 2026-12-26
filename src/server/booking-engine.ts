import { and, eq, inArray, ne } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from '../db/index.ts';
import {
  appointments,
  businessHours,
  services,
  staff,
  unavailableDates,
} from '../db/schema.ts';

export const BRANCH_TIMEZONE = 'Asia/Kolkata';

export const ACTIVE_BOOKING_STATUSES = ['pending', 'confirmed'] as const;

export function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeStr(timeStr: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Returns current date (YYYY-MM-DD) and minutes since midnight in Asia/Kolkata (IST).
 */
export function getNowInIST(): { dateStr: string; minutesNow: number } {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRANCH_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: BRANCH_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const y = dateParts.find((p) => p.type === 'year')?.value ?? '2026';
  const mo = dateParts.find((p) => p.type === 'month')?.value ?? '01';
  const d = dateParts.find((p) => p.type === 'day')?.value ?? '01';
  const hh = Number(timeParts.find((p) => p.type === 'hour')?.value ?? '0');
  const mm = Number(timeParts.find((p) => p.type === 'minute')?.value ?? '0');

  return {
    dateStr: `${y}-${mo}-${d}`,
    minutesNow: (hh === 24 ? 0 : hh) * 60 + mm,
  };
}

export function getDayOfWeekUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getSaturdayOccurrenceInMonth(dateStr: string): number {
  const dayOfMonth = Number(dateStr.split('-')[2]);
  return Math.ceil(dayOfMonth / 7);
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function generateBookingCode(dateStr: string): string {
  const year = dateStr.slice(0, 4);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `UBIN-${year}-${suffix}`;
}

export interface SlotResult {
  time: string;
  label: string;
  endTime: string;
  endLabel: string;
  available: boolean;
  availableStaffIds: number[];
  reason?: string;
}

export interface AvailabilityResponse {
  date: string;
  timezone: string;
  isOpen: boolean;
  closedReason: string | null;
  openTime: string | null;
  closeTime: string | null;
  durationMinutes: number;
  slots: SlotResult[];
}

export async function getAvailabilityForDate(params: {
  date: string;
  serviceId: number;
  staffId?: number | null;
  excludeAppointmentId?: number | null;
}): Promise<AvailabilityResponse> {
  const { date, serviceId, staffId, excludeAppointmentId } = params;

  if (!isValidDateStr(date)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }

  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.isActive, true)))
    .limit(1);

  if (!service) {
    throw new Error('Selected service is not available.');
  }

  const duration = service.durationMinutes;
  const { dateStr: todayIST, minutesNow } = getNowInIST();

  if (date < todayIST) {
    return {
      date,
      timezone: BRANCH_TIMEZONE,
      isOpen: false,
      closedReason: 'Past dates cannot be booked.',
      openTime: null,
      closeTime: null,
      durationMinutes: duration,
      slots: [],
    };
  }

  // Check holidays / unavailable dates
  const [holiday] = await db
    .select()
    .from(unavailableDates)
    .where(eq(unavailableDates.date, date))
    .limit(1);

  if (holiday) {
    return {
      date,
      timezone: BRANCH_TIMEZONE,
      isOpen: false,
      closedReason: `Branch closed: ${holiday.reason}`,
      openTime: null,
      closeTime: null,
      durationMinutes: duration,
      slots: [],
    };
  }

  // Check day of week hours
  const dow = getDayOfWeekUTC(date);
  const [dayRule] = await db
    .select()
    .from(businessHours)
    .where(eq(businessHours.dayOfWeek, dow))
    .limit(1);

  if (!dayRule || !dayRule.isOpen) {
    return {
      date,
      timezone: BRANCH_TIMEZONE,
      isOpen: false,
      closedReason: `Branch is closed on ${dayRule?.dayName ?? 'this day'}.`,
      openTime: null,
      closeTime: null,
      durationMinutes: duration,
      slots: [],
    };
  }

  // RBI mandate: 2nd and 4th Saturdays are bank holidays
  if (dow === 6 && dayRule.alternateSaturdayClosure) {
    const occurrence = getSaturdayOccurrenceInMonth(date);
    if (occurrence === 2 || occurrence === 4) {
      return {
        date,
        timezone: BRANCH_TIMEZONE,
        isOpen: false,
        closedReason: `Closed (${occurrence === 2 ? '2nd' : '4th'} Saturday RBI Bank Holiday).`,
        openTime: null,
        closeTime: null,
        durationMinutes: duration,
        slots: [],
      };
    }
  }

  // Fetch active staff pool
  const activeStaff = await db
    .select({ id: staff.id, name: staff.name })
    .from(staff)
    .where(eq(staff.isActive, true));

  const candidateStaff = staffId
    ? activeStaff.filter((s) => s.id === staffId)
    : activeStaff;

  if (staffId && candidateStaff.length === 0) {
    throw new Error('Selected desk/officer is not available.');
  }

  // Fetch active appointments on that date
  const conditions = [
    eq(appointments.appointmentDate, date),
    inArray(appointments.status, [...ACTIVE_BOOKING_STATUSES]),
  ];
  if (excludeAppointmentId) {
    conditions.push(ne(appointments.id, excludeAppointmentId));
  }

  const existing = await db
    .select({
      id: appointments.id,
      staffId: appointments.staffId,
      startTime: appointments.startTime,
      endTime: appointments.endTime,
    })
    .from(appointments)
    .where(and(...conditions));

  const openMin = timeToMinutes(dayRule.openTime);
  const closeMin = timeToMinutes(dayRule.closeTime);
  const interval = Math.max(10, dayRule.slotIntervalMinutes || 30);

  const slots: SlotResult[] = [];
  for (let start = openMin; start + duration <= closeMin; start += interval) {
    const end = start + duration;
    const timeStr = minutesToTime(start);
    const endStr = minutesToTime(end);

    // Block slots that have already passed today (give a 15-minute lead buffer)
    if (date === todayIST && start <= minutesNow + 15) {
      slots.push({
        time: timeStr,
        label: formatTime12h(timeStr),
        endTime: endStr,
        endLabel: formatTime12h(endStr),
        available: false,
        availableStaffIds: [],
        reason: 'Time elapsed',
      });
      continue;
    }

    if (candidateStaff.length === 0) {
      // Single branch capacity fallback if no staff rows exist
      const hasConflict = existing.some((appt) =>
        intervalsOverlap(
          start,
          end,
          timeToMinutes(appt.startTime),
          timeToMinutes(appt.endTime),
        ),
      );
      slots.push({
        time: timeStr,
        label: formatTime12h(timeStr),
        endTime: endStr,
        endLabel: formatTime12h(endStr),
        available: !hasConflict,
        availableStaffIds: [],
        reason: hasConflict ? 'Booked' : undefined,
      });
    } else {
      const freeStaffIds = candidateStaff
        .filter((member) => {
          return !existing.some((appt) => {
            const overlaps = intervalsOverlap(
              start,
              end,
              timeToMinutes(appt.startTime),
              timeToMinutes(appt.endTime),
            );
            if (!overlaps) return false;
            return appt.staffId === null || appt.staffId === member.id;
          });
        })
        .map((m) => m.id);

      slots.push({
        time: timeStr,
        label: formatTime12h(timeStr),
        endTime: endStr,
        endLabel: formatTime12h(endStr),
        available: freeStaffIds.length > 0,
        availableStaffIds: freeStaffIds,
        reason: freeStaffIds.length > 0 ? undefined : 'Fully booked',
      });
    }
  }

  return {
    date,
    timezone: BRANCH_TIMEZONE,
    isOpen: true,
    closedReason: null,
    openTime: dayRule.openTime,
    closeTime: dayRule.closeTime,
    durationMinutes: duration,
    slots,
  };
}
