import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  appointments,
  businessHours,
  contactInquiries,
  services,
  staff,
  unavailableDates,
} from './src/db/schema.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  ACTIVE_BOOKING_STATUSES,
  BRANCH_TIMEZONE,
  formatTime12h,
  generateBookingCode,
  getAvailabilityForDate,
  getDayOfWeekUTC,
  getNowInIST,
  getSaturdayOccurrenceInMonth,
  intervalsOverlap,
  isValidDateStr,
  isValidTimeStr,
  minutesToTime,
  timeToMinutes,
} from './src/server/booking-engine.ts';
import {
  syncAppointmentInsertToSupabase,
  syncAppointmentUpdateToSupabase,
  syncInquiryInsertToSupabase,
} from './src/lib/supabase-sync.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function matchesCustomerContact(
  appt: { customerEmail: string; customerPhone: string },
  contact: string,
): boolean {
  const trimmed = contact.trim();
  if (!trimmed) return false;
  if (trimmed.includes('@')) {
    return normalizeEmail(appt.customerEmail) === normalizeEmail(trimmed);
  }
  const inputDigits = normalizePhone(trimmed);
  const storedDigits = normalizePhone(appt.customerPhone);
  return inputDigits.length >= 6 && inputDigits === storedDigits;
}

const createBookingSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  staffId: z.coerce.number().int().positive().nullable().optional(),
  appointmentDate: z.string().refine(isValidDateStr, 'Invalid appointment date (YYYY-MM-DD).'),
  startTime: z.string().refine(isValidTimeStr, 'Invalid time slot (HH:MM).'),
  customerName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  customerPhone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, '').length >= 10, 'Please enter a valid 10-digit phone number.')
    .max(25),
  customerEmail: z.string().trim().email('Please enter a valid email address.').max(160),
  notes: z.string().trim().max(600).optional().default(''),
});

const contactSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, '').length >= 10, 'Enter a valid phone number.')
    .max(25),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  subject: z.string().trim().min(2, 'Subject is required.').max(140),
  message: z.string().trim().min(8, 'Please enter a brief message.').max(1500),
});

const lookupActionSchema = z.object({
  bookingCode: z.string().trim().min(5).max(32),
  contact: z.string().trim().min(5).max(160),
  reason: z.string().trim().max(300).optional(),
});

const rescheduleSelfSchema = z.object({
  bookingCode: z.string().trim().min(5).max(32),
  contact: z.string().trim().min(5).max(160),
  appointmentDate: z.string().refine(isValidDateStr, 'Invalid date.'),
  startTime: z.string().refine(isValidTimeStr, 'Invalid time.'),
  staffId: z.coerce.number().int().positive().nullable().optional(),
});

// ---------------------------------------------------------------------------
// Public API Routes
// ---------------------------------------------------------------------------

app.get('/api/services', async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(services)
      .where(eq(services.isActive, true))
      .orderBy(asc(services.sortOrder), asc(services.id));
    res.json({ services: rows });
  } catch (error) {
    console.error('Failed to fetch services:', error);
    res.status(500).json({ error: 'Unable to load services right now.' });
  }
});

app.get('/api/staff', async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(staff)
      .where(eq(staff.isActive, true))
      .orderBy(asc(staff.id));
    res.json({ staff: rows });
  } catch (error) {
    console.error('Failed to fetch staff:', error);
    res.status(500).json({ error: 'Unable to load branch desks right now.' });
  }
});

app.get('/api/hours', async (_req: Request, res: Response) => {
  try {
    const [hoursRows, holidays] = await Promise.all([
      db.select().from(businessHours).orderBy(asc(businessHours.dayOfWeek)),
      db.select().from(unavailableDates).orderBy(asc(unavailableDates.date)),
    ]);
    res.json({
      timezone: BRANCH_TIMEZONE,
      hours: hoursRows,
      unavailableDates: holidays,
    });
  } catch (error) {
    console.error('Failed to fetch branch hours:', error);
    res.status(500).json({ error: 'Unable to load branch hours right now.' });
  }
});

app.get('/api/availability', async (req: Request, res: Response) => {
  try {
    const date = String(req.query.date ?? '').trim();
    const serviceId = Number(req.query.serviceId);
    const staffIdRaw = req.query.staffId;
    const staffId =
      staffIdRaw && staffIdRaw !== 'any' ? Number(staffIdRaw) : undefined;
    const excludeRaw = req.query.excludeAppointmentId;
    const excludeAppointmentId = excludeRaw ? Number(excludeRaw) : undefined;

    if (!isValidDateStr(date)) {
      res.status(400).json({ error: 'Please select a valid date (YYYY-MM-DD).' });
      return;
    }
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      res.status(400).json({ error: 'Please select a valid service.' });
      return;
    }

    const result = await getAvailabilityForDate({
      date,
      serviceId,
      staffId: staffId && Number.isInteger(staffId) ? staffId : undefined,
      excludeAppointmentId:
        excludeAppointmentId && Number.isInteger(excludeAppointmentId)
          ? excludeAppointmentId
          : undefined,
    });

    res.json(result);
  } catch (error) {
    console.error('Availability check error:', error);
    const message = error instanceof Error ? error.message : 'Unable to check availability.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/appointments', async (req: Request, res: Response) => {
  const parsed = createBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid booking details.',
    });
    return;
  }

  const input = parsed.data;
  const preferredStaffId = input.staffId ?? null;

  try {
    const created = await db.transaction(async (tx) => {
      // Serialize bookings for the same calendar date to guarantee zero double bookings
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${input.appointmentDate}))`,
      );

      const [service] = await tx
        .select()
        .from(services)
        .where(and(eq(services.id, input.serviceId), eq(services.isActive, true)))
        .limit(1);

      if (!service) {
        return { error: 'Selected service is no longer available.', status: 404 as const };
      }

      const { dateStr: todayIST, minutesNow } = getNowInIST();
      if (input.appointmentDate < todayIST) {
        return { error: 'Cannot book appointments on past dates.', status: 400 as const };
      }

      const [holiday] = await tx
        .select()
        .from(unavailableDates)
        .where(eq(unavailableDates.date, input.appointmentDate))
        .limit(1);

      if (holiday) {
        return {
          error: `Branch is closed on this date (${holiday.reason}).`,
          status: 409 as const,
        };
      }

      const dow = getDayOfWeekUTC(input.appointmentDate);
      const [dayRule] = await tx
        .select()
        .from(businessHours)
        .where(eq(businessHours.dayOfWeek, dow))
        .limit(1);

      if (!dayRule || !dayRule.isOpen) {
        return {
          error: `Branch is closed on ${dayRule?.dayName ?? 'this day'}.`,
          status: 409 as const,
        };
      }

      if (dow === 6 && dayRule.alternateSaturdayClosure) {
        const occurrence = getSaturdayOccurrenceInMonth(input.appointmentDate);
        if (occurrence === 2 || occurrence === 4) {
          return {
            error: `Closed on ${occurrence === 2 ? '2nd' : '4th'} Saturdays (RBI Bank Holiday).`,
            status: 409 as const,
          };
        }
      }

      const startMin = timeToMinutes(input.startTime);
      const endMin = startMin + service.durationMinutes;
      const openMin = timeToMinutes(dayRule.openTime);
      const closeMin = timeToMinutes(dayRule.closeTime);

      if (startMin < openMin || endMin > closeMin) {
        return {
          error: 'Selected time slot is outside branch operating hours.',
          status: 400 as const,
        };
      }

      if (input.appointmentDate === todayIST && startMin <= minutesNow + 15) {
        return {
          error: 'That time slot has already passed. Please choose a later slot.',
          status: 409 as const,
        };
      }

      const activeStaff = await tx
        .select()
        .from(staff)
        .where(eq(staff.isActive, true))
        .orderBy(asc(staff.id));

      const existing = await tx
        .select({
          staffId: appointments.staffId,
          startTime: appointments.startTime,
          endTime: appointments.endTime,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.appointmentDate, input.appointmentDate),
            inArray(appointments.status, [...ACTIVE_BOOKING_STATUSES]),
          ),
        );

      let assignedStaff: (typeof activeStaff)[number] | null = null;

      if (preferredStaffId !== null) {
        const found = activeStaff.find((s) => s.id === preferredStaffId);
        if (!found) {
          return { error: 'Selected service desk was not found.', status: 404 as const };
        }
        const conflict = existing.some(
          (a) =>
            intervalsOverlap(startMin, endMin, timeToMinutes(a.startTime), timeToMinutes(a.endTime)) &&
            (a.staffId === null || a.staffId === found.id),
        );
        if (conflict) {
          return {
            error: 'This time slot was just booked. Please select another slot.',
            status: 409 as const,
          };
        }
        assignedStaff = found;
      } else if (activeStaff.length > 0) {
        const freeMember = activeStaff.find(
          (member) =>
            !existing.some(
              (a) =>
                intervalsOverlap(startMin, endMin, timeToMinutes(a.startTime), timeToMinutes(a.endTime)) &&
                (a.staffId === null || a.staffId === member.id),
            ),
        );
        if (!freeMember) {
          return {
            error: 'All desks are fully booked at this time. Please choose another slot.',
            status: 409 as const,
          };
        }
        assignedStaff = freeMember;
      } else {
        const conflict = existing.some((a) =>
          intervalsOverlap(startMin, endMin, timeToMinutes(a.startTime), timeToMinutes(a.endTime)),
        );
        if (conflict) {
          return {
            error: 'This time slot is already booked. Please select another slot.',
            status: 409 as const,
          };
        }
      }

      const bookingCode = generateBookingCode(input.appointmentDate);
      const endTimeStr = minutesToTime(endMin);

      const [inserted] = await tx
        .insert(appointments)
        .values({
          bookingCode,
          serviceId: service.id,
          staffId: assignedStaff?.id ?? null,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: endTimeStr,
          durationMinutes: service.durationMinutes,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          customerEmail: normalizeEmail(input.customerEmail),
          notes: input.notes ?? '',
          status: 'confirmed',
        })
        .returning();

      return {
        status: 201 as const,
        appointment: {
          ...inserted,
          startTimeLabel: formatTime12h(inserted.startTime),
          endTimeLabel: formatTime12h(inserted.endTime),
          serviceTitle: service.title,
          serviceCategory: service.category,
          documentsRequired: service.documentsRequired,
          staffName: assignedStaff?.name ?? 'General Branch Desk',
          staffTitle: assignedStaff?.title ?? null,
        },
      };
    });

    if ('error' in created) {
      res.status(created.status).json({ error: created.error });
      return;
    }

    const appt = created.appointment;
    await syncAppointmentInsertToSupabase({
      bookingCode: appt.bookingCode,
      serviceTitle: appt.serviceTitle,
      serviceCategory: appt.serviceCategory,
      staffName: appt.staffName,
      appointmentDate: appt.appointmentDate,
      startTime: appt.startTime,
      endTime: appt.endTime,
      durationMinutes: appt.durationMinutes,
      customerName: appt.customerName,
      customerPhone: appt.customerPhone,
      customerEmail: appt.customerEmail,
      notes: appt.notes,
      status: appt.status,
      cancellationReason: appt.cancellationReason,
    });

    res.status(201).json({ appointment: appt });
  } catch (error) {
    console.error('Failed to create appointment:', error);
    res.status(500).json({ error: 'Unable to complete booking right now. Please try again.' });
  }
});

app.get('/api/appointments/lookup', async (req: Request, res: Response) => {
  const bookingCode = String(req.query.bookingCode ?? '').trim().toUpperCase();
  const contact = String(req.query.contact ?? '').trim();

  if (!bookingCode || !contact) {
    res.status(400).json({ error: 'Please provide both your booking ID and email or phone number.' });
    return;
  }

  try {
    const rows = await db
      .select({
        appointment: appointments,
        serviceTitle: services.title,
        serviceCategory: services.category,
        documentsRequired: services.documentsRequired,
        staffName: staff.name,
        staffTitle: staff.title,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .leftJoin(staff, eq(appointments.staffId, staff.id))
      .where(eq(appointments.bookingCode, bookingCode))
      .limit(1);

    if (rows.length === 0 || !matchesCustomerContact(rows[0].appointment, contact)) {
      res.status(404).json({
        error: 'No appointment matched that booking ID and contact information.',
      });
      return;
    }

    const row = rows[0];
    res.json({
      appointment: {
        ...row.appointment,
        startTimeLabel: formatTime12h(row.appointment.startTime),
        endTimeLabel: formatTime12h(row.appointment.endTime),
        serviceTitle: row.serviceTitle,
        serviceCategory: row.serviceCategory,
        documentsRequired: row.documentsRequired,
        staffName: row.staffName ?? 'General Branch Desk',
        staffTitle: row.staffTitle,
      },
    });
  } catch (error) {
    console.error('Lookup appointment error:', error);
    res.status(500).json({ error: 'Unable to retrieve booking details right now.' });
  }
});

app.post('/api/appointments/cancel', async (req: Request, res: Response) => {
  const parsed = lookupActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid booking ID and contact details.' });
    return;
  }

  const bookingCode = parsed.data.bookingCode.toUpperCase();
  const contact = parsed.data.contact;

  try {
    const [existing] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.bookingCode, bookingCode))
      .limit(1);

    if (!existing || !matchesCustomerContact(existing, contact)) {
      res.status(404).json({ error: 'Appointment not found or contact verification failed.' });
      return;
    }

    if (existing.status === 'cancelled' || existing.status === 'completed' || existing.status === 'rejected') {
      res.status(409).json({ error: `Cannot cancel an appointment marked as ${existing.status}.` });
      return;
    }

    const [updated] = await db
      .update(appointments)
      .set({
        status: 'cancelled',
        cancellationReason: parsed.data.reason || 'Cancelled by customer online',
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, existing.id))
      .returning();

    await syncAppointmentUpdateToSupabase(updated.bookingCode, {
      status: updated.status,
      cancellationReason: updated.cancellationReason,
    });

    res.json({ appointment: updated });
  } catch (error) {
    console.error('Cancel appointment error:', error);
    res.status(500).json({ error: 'Unable to cancel appointment right now.' });
  }
});

app.post('/api/appointments/reschedule', async (req: Request, res: Response) => {
  const parsed = rescheduleSelfSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reschedule request.' });
    return;
  }

  const bookingCode = parsed.data.bookingCode.toUpperCase();
  const { contact, appointmentDate, startTime, staffId } = parsed.data;

  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${appointmentDate}))`);

      const [existing] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.bookingCode, bookingCode))
        .limit(1);

      if (!existing || !matchesCustomerContact(existing, contact)) {
        return { error: 'Appointment not found or contact verification failed.', status: 404 as const };
      }

      if (existing.status === 'cancelled' || existing.status === 'completed' || existing.status === 'rejected') {
        return {
          error: `Cannot reschedule an appointment marked as ${existing.status}.`,
          status: 409 as const,
        };
      }

      const [service] = await tx
        .select()
        .from(services)
        .where(eq(services.id, existing.serviceId))
        .limit(1);

      const duration = service?.durationMinutes ?? existing.durationMinutes;
      const startMin = timeToMinutes(startTime);
      const endMin = startMin + duration;

      const { dateStr: todayIST, minutesNow } = getNowInIST();
      if (appointmentDate < todayIST || (appointmentDate === todayIST && startMin <= minutesNow + 15)) {
        return { error: 'Please pick a future date and time slot.', status: 400 as const };
      }

      const [holiday] = await tx
        .select()
        .from(unavailableDates)
        .where(eq(unavailableDates.date, appointmentDate))
        .limit(1);
      if (holiday) {
        return { error: `Branch is closed on ${appointmentDate} (${holiday.reason}).`, status: 409 as const };
      }

      const dow = getDayOfWeekUTC(appointmentDate);
      const [dayRule] = await tx
        .select()
        .from(businessHours)
        .where(eq(businessHours.dayOfWeek, dow))
        .limit(1);

      if (!dayRule || !dayRule.isOpen) {
        return { error: 'Branch is closed on the selected day.', status: 409 as const };
      }
      if (dow === 6 && dayRule.alternateSaturdayClosure) {
        const occ = getSaturdayOccurrenceInMonth(appointmentDate);
        if (occ === 2 || occ === 4) {
          return { error: 'Branch is closed on 2nd and 4th Saturdays.', status: 409 as const };
        }
      }

      if (startMin < timeToMinutes(dayRule.openTime) || endMin > timeToMinutes(dayRule.closeTime)) {
        return { error: 'Selected time is outside branch operating hours.', status: 400 as const };
      }

      const targetStaffId = staffId === undefined ? existing.staffId : staffId;
      const conflicts = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.appointmentDate, appointmentDate),
            inArray(appointments.status, [...ACTIVE_BOOKING_STATUSES]),
            ne(appointments.id, existing.id),
          ),
        );

      const activeStaff = await tx
        .select()
        .from(staff)
        .where(eq(staff.isActive, true))
        .orderBy(asc(staff.id));

      let assignedStaffId: number | null = targetStaffId;

      if (targetStaffId !== null) {
        const hasConflict = conflicts.some(
          (a) =>
            intervalsOverlap(startMin, endMin, timeToMinutes(a.startTime), timeToMinutes(a.endTime)) &&
            (a.staffId === null || a.staffId === targetStaffId),
        );
        if (hasConflict) {
          return { error: 'Selected time slot is unavailable. Please choose another.', status: 409 as const };
        }
      } else if (activeStaff.length > 0) {
        const freeMember = activeStaff.find(
          (m) =>
            !conflicts.some(
              (a) =>
                intervalsOverlap(startMin, endMin, timeToMinutes(a.startTime), timeToMinutes(a.endTime)) &&
                (a.staffId === null || a.staffId === m.id),
            ),
        );
        if (!freeMember) {
          return { error: 'All desks are booked at this time.', status: 409 as const };
        }
        assignedStaffId = freeMember.id;
      }

      const [updated] = await tx
        .update(appointments)
        .set({
          appointmentDate,
          startTime,
          endTime: minutesToTime(endMin),
          durationMinutes: duration,
          staffId: assignedStaffId,
          status: 'confirmed',
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, existing.id))
        .returning();

      const staffRow = activeStaff.find((s) => s.id === assignedStaffId);
      return {
        status: 200 as const,
        appointment: {
          ...updated,
          startTimeLabel: formatTime12h(updated.startTime),
          endTimeLabel: formatTime12h(updated.endTime),
          serviceTitle: service?.title ?? 'Banking Consultation',
          serviceCategory: service?.category ?? 'Banking',
          documentsRequired: service?.documentsRequired ?? '',
          staffName: staffRow?.name ?? 'General Branch Desk',
          staffTitle: staffRow?.title ?? null,
        },
      };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const appt = result.appointment;
    await syncAppointmentUpdateToSupabase(appt.bookingCode, {
      status: appt.status,
      appointmentDate: appt.appointmentDate,
      startTime: appt.startTime,
      endTime: appt.endTime,
      staffName: appt.staffName,
    });

    res.json({ appointment: appt });
  } catch (error) {
    console.error('Reschedule appointment error:', error);
    res.status(500).json({ error: 'Unable to reschedule appointment right now.' });
  }
});

app.post('/api/contact', async (req: Request, res: Response) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inquiry fields.' });
    return;
  }

  try {
    const [inserted] = await db
      .insert(contactInquiries)
      .values({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        email: normalizeEmail(parsed.data.email),
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning();

    await syncInquiryInsertToSupabase({
      fullName: inserted.fullName,
      phone: inserted.phone,
      email: inserted.email,
      subject: inserted.subject,
      message: inserted.message,
      status: inserted.status,
    });

    res.status(201).json({ inquiry: inserted });
  } catch (error) {
    console.error('Contact inquiry error:', error);
    res.status(500).json({ error: 'Unable to submit your message right now.' });
  }
});

// ---------------------------------------------------------------------------
// Authenticated & Admin API Routes
// ---------------------------------------------------------------------------

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: req.appUser });
});

app.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const { dateStr: todayIST } = getNowInIST();

    const [allAppts, allServices, allInquiries] = await Promise.all([
      db
        .select({
          status: appointments.status,
          appointmentDate: appointments.appointmentDate,
          serviceId: appointments.serviceId,
        })
        .from(appointments),
      db.select({ id: services.id, title: services.title, isActive: services.isActive }).from(services),
      db.select({ status: contactInquiries.status }).from(contactInquiries),
    ]);

    const statusCounts: Record<string, number> = {
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      rejected: 0,
    };
    const byService: Record<number, number> = {};
    let todayCount = 0;

    for (const a of allAppts) {
      statusCounts[a.status] = (statusCounts[a.status] ?? 0) + 1;
      byService[a.serviceId] = (byService[a.serviceId] ?? 0) + 1;
      if (a.appointmentDate === todayIST && (a.status === 'pending' || a.status === 'confirmed')) {
        todayCount++;
      }
    }

    const serviceBreakdown = allServices
      .map((s) => ({
        serviceId: s.id,
        title: s.title,
        count: byService[s.id] ?? 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const newInquiries = allInquiries.filter((i) => i.status === 'new').length;

    res.json({
      todayDate: todayIST,
      stats: {
        totalAppointments: allAppts.length,
        todayScheduled: todayCount,
        pending: statusCounts.pending,
        confirmed: statusCounts.confirmed,
        completed: statusCounts.completed,
        cancelled: statusCounts.cancelled,
        rejected: statusCounts.rejected,
        activeServices: allServices.filter((s) => s.isActive).length,
        newInquiries,
      },
      serviceBreakdown,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Unable to load dashboard summary.' });
  }
});

app.get('/api/admin/appointments', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const statusFilter = String(req.query.status ?? '').trim();
    const dateFilter = String(req.query.date ?? '').trim();

    const rows = await db
      .select({
        id: appointments.id,
        bookingCode: appointments.bookingCode,
        serviceId: appointments.serviceId,
        staffId: appointments.staffId,
        appointmentDate: appointments.appointmentDate,
        startTime: appointments.startTime,
        endTime: appointments.endTime,
        durationMinutes: appointments.durationMinutes,
        customerName: appointments.customerName,
        customerPhone: appointments.customerPhone,
        customerEmail: appointments.customerEmail,
        notes: appointments.notes,
        status: appointments.status,
        cancellationReason: appointments.cancellationReason,
        createdAt: appointments.createdAt,
        serviceTitle: services.title,
        staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .leftJoin(staff, eq(appointments.staffId, staff.id))
      .orderBy(desc(appointments.appointmentDate), asc(appointments.startTime));

    const filtered = rows.filter((r) => {
      if (statusFilter && statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (dateFilter && r.appointmentDate !== dateFilter) return false;
      return true;
    });

    res.json({
      appointments: filtered.map((r) => ({
        ...r,
        startTimeLabel: formatTime12h(r.startTime),
        endTimeLabel: formatTime12h(r.endTime),
      })),
    });
  } catch (error) {
    console.error('Admin appointments fetch error:', error);
    res.status(500).json({ error: 'Unable to fetch appointments.' });
  }
});

const adminUpdateAppointmentSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'completed', 'cancelled', 'rejected']).optional(),
  cancellationReason: z.string().trim().max(300).nullable().optional(),
  appointmentDate: z.string().refine(isValidDateStr).optional(),
  startTime: z.string().refine(isValidTimeStr).optional(),
  staffId: z.coerce.number().int().positive().nullable().optional(),
});

app.patch('/api/admin/appointments/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid appointment ID.' });
    return;
  }

  const parsed = adminUpdateAppointmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.id, id))
        .limit(1);

      if (!existing) {
        return { error: 'Appointment not found.', status: 404 as const };
      }

      const nextDate = parsed.data.appointmentDate ?? existing.appointmentDate;
      const nextStart = parsed.data.startTime ?? existing.startTime;
      const nextStaffId =
        parsed.data.staffId !== undefined ? parsed.data.staffId : existing.staffId;
      const nextStatus = parsed.data.status ?? existing.status;

      const nextEnd = minutesToTime(timeToMinutes(nextStart) + existing.durationMinutes);

      // Overlap check when changing date/time/staff or re-activating
      const timeChanged =
        nextDate !== existing.appointmentDate ||
        nextStart !== existing.startTime ||
        nextStaffId !== existing.staffId;
      const becomingActive =
        (nextStatus === 'confirmed' || nextStatus === 'pending') &&
        existing.status !== 'confirmed' &&
        existing.status !== 'pending';

      if ((timeChanged || becomingActive) && (nextStatus === 'confirmed' || nextStatus === 'pending')) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${nextDate}))`);
        const overlaps = await tx
          .select()
          .from(appointments)
          .where(
            and(
              eq(appointments.appointmentDate, nextDate),
              inArray(appointments.status, [...ACTIVE_BOOKING_STATUSES]),
              ne(appointments.id, existing.id),
            ),
          );

        const conflict = overlaps.some(
          (a) =>
            intervalsOverlap(
              timeToMinutes(nextStart),
              timeToMinutes(nextEnd),
              timeToMinutes(a.startTime),
              timeToMinutes(a.endTime),
            ) &&
            (nextStaffId === null || a.staffId === null || a.staffId === nextStaffId),
        );

        if (conflict) {
          return {
            error: 'Another active appointment already occupies that slot for the selected desk.',
            status: 409 as const,
          };
        }
      }

      const [updated] = await tx
        .update(appointments)
        .set({
          status: nextStatus,
          appointmentDate: nextDate,
          startTime: nextStart,
          endTime: nextEnd,
          staffId: nextStaffId,
          cancellationReason:
            parsed.data.cancellationReason !== undefined
              ? parsed.data.cancellationReason
              : existing.cancellationReason,
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, id))
        .returning();

      return { status: 200 as const, appointment: updated };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await syncAppointmentUpdateToSupabase(result.appointment.bookingCode, {
      status: result.appointment.status,
      appointmentDate: result.appointment.appointmentDate,
      startTime: result.appointment.startTime,
      endTime: result.appointment.endTime,
      cancellationReason: result.appointment.cancellationReason,
    });

    res.json({ appointment: result.appointment });
  } catch (error) {
    console.error('Admin update appointment error:', error);
    res.status(500).json({ error: 'Unable to update appointment.' });
  }
});

// Services CRUD
const serviceInputSchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  shortDescription: z.string().trim().min(4).max(240),
  description: z.string().trim().min(4).max(1000),
  durationMinutes: z.coerce.number().int().min(10).max(180),
  priceDisplay: z.string().trim().min(2).max(80),
  imageUrl: z.string().trim().max(400).nullable().optional(),
  documentsRequired: z.string().trim().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(10),
});

app.get('/api/admin/services', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(services)
      .orderBy(asc(services.sortOrder), asc(services.id));
    res.json({ services: rows });
  } catch (error) {
    console.error('Admin services fetch error:', error);
    res.status(500).json({ error: 'Unable to fetch services.' });
  }
});

app.post('/api/admin/services', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = serviceInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid service data.' });
    return;
  }

  try {
    const slugBase = parsed.data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);
    const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

    const [created] = await db
      .insert(services)
      .values({
        slug,
        title: parsed.data.title,
        category: parsed.data.category,
        shortDescription: parsed.data.shortDescription,
        description: parsed.data.description,
        durationMinutes: parsed.data.durationMinutes,
        priceDisplay: parsed.data.priceDisplay,
        imageUrl: parsed.data.imageUrl || '/src/assets/images/banking_lounge_interior_1798299857789.jpg',
        documentsRequired: parsed.data.documentsRequired,
        isActive: parsed.data.isActive,
        sortOrder: parsed.data.sortOrder,
      })
      .returning();
    res.status(201).json({ service: created });
  } catch (error) {
    console.error('Create service error:', error);
    res.status(500).json({ error: 'Unable to create service.' });
  }
});

app.patch('/api/admin/services/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid service ID.' });
    return;
  }

  const parsed = serviceInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid service update.' });
    return;
  }

  try {
    const [updated] = await db
      .update(services)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(services.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    res.json({ service: updated });
  } catch (error) {
    console.error('Update service error:', error);
    res.status(500).json({ error: 'Unable to update service.' });
  }
});

app.delete('/api/admin/services/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid service ID.' });
    return;
  }
  try {
    const linked = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(eq(appointments.serviceId, id))
      .limit(1);

    if (linked.length > 0) {
      const [deactivated] = await db
        .update(services)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(services.id, id))
        .returning();
      res.json({ deactivated: true, service: deactivated });
      return;
    }

    await db.delete(services).where(eq(services.id, id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete service error:', error);
    res.status(500).json({ error: 'Unable to remove service.' });
  }
});

// Staff CRUD
const staffInputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  title: z.string().trim().min(2).max(100),
  specialty: z.string().trim().min(2).max(140),
  bio: z.string().trim().max(400).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

app.get('/api/admin/staff', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(staff).orderBy(asc(staff.id));
    res.json({ staff: rows });
  } catch (error) {
    console.error('Admin staff fetch error:', error);
    res.status(500).json({ error: 'Unable to fetch desks/staff.' });
  }
});

app.post('/api/admin/staff', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = staffInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid staff details.' });
    return;
  }

  try {
    const initials = parsed.data.name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'UB';

    const [created] = await db
      .insert(staff)
      .values({
        name: parsed.data.name,
        title: parsed.data.title,
        specialty: parsed.data.specialty,
        bio: parsed.data.bio ?? null,
        avatarInitials: initials,
        isActive: parsed.data.isActive,
      })
      .returning();

    res.status(201).json({ staffMember: created });
  } catch (error) {
    console.error('Create staff error:', error);
    res.status(500).json({ error: 'Unable to add staff desk.' });
  }
});

app.patch('/api/admin/staff/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid staff ID.' });
    return;
  }

  const parsed = staffInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  try {
    const patchData: Partial<typeof staff.$inferInsert> = { ...parsed.data };
    if (parsed.data.name) {
      patchData.avatarInitials = parsed.data.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('') || 'UB';
    }
    const [updated] = await db.update(staff).set(patchData).where(eq(staff.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Staff desk not found.' });
      return;
    }
    res.json({ staffMember: updated });
  } catch (error) {
    console.error('Update staff error:', error);
    res.status(500).json({ error: 'Unable to update staff desk.' });
  }
});

// Business Hours
const hoursUpdateSchema = z.object({
  hours: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      isOpen: z.boolean(),
      openTime: z.string().refine(isValidTimeStr),
      closeTime: z.string().refine(isValidTimeStr),
      slotIntervalMinutes: z.coerce.number().int().min(10).max(120),
      alternateSaturdayClosure: z.boolean(),
    }),
  ),
});

app.put('/api/admin/hours', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = hoursUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid business hours payload.' });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      for (const h of parsed.data.hours) {
        if (timeToMinutes(h.openTime) >= timeToMinutes(h.closeTime) && h.isOpen) {
          throw new Error('Opening time must be earlier than closing time.');
        }
        await tx
          .update(businessHours)
          .set({
            isOpen: h.isOpen,
            openTime: h.openTime,
            closeTime: h.closeTime,
            slotIntervalMinutes: h.slotIntervalMinutes,
            alternateSaturdayClosure: h.alternateSaturdayClosure,
          })
          .where(eq(businessHours.dayOfWeek, h.dayOfWeek));
      }
    });
    const updated = await db.select().from(businessHours).orderBy(asc(businessHours.dayOfWeek));
    res.json({ hours: updated });
  } catch (error) {
    console.error('Update business hours error:', error);
    const msg = error instanceof Error ? error.message : 'Unable to save hours.';
    res.status(400).json({ error: msg });
  }
});

// Unavailable dates / holidays
const unavailableDateSchema = z.object({
  date: z.string().refine(isValidDateStr, 'Use YYYY-MM-DD format.'),
  reason: z.string().trim().min(2, 'Enter a reason.').max(140),
});

app.get('/api/admin/unavailable-dates', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(unavailableDates).orderBy(asc(unavailableDates.date));
    res.json({ unavailableDates: rows });
  } catch (error) {
    console.error('Unavailable dates fetch error:', error);
    res.status(500).json({ error: 'Unable to fetch holidays.' });
  }
});

app.post('/api/admin/unavailable-dates', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = unavailableDateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid date.' });
    return;
  }

  try {
    const [created] = await db
      .insert(unavailableDates)
      .values({ date: parsed.data.date, reason: parsed.data.reason })
      .onConflictDoUpdate({
        target: unavailableDates.date,
        set: { reason: parsed.data.reason },
      })
      .returning();
    res.status(201).json({ unavailableDate: created });
  } catch (error) {
    console.error('Create unavailable date error:', error);
    res.status(500).json({ error: 'Unable to block date.' });
  }
});

app.delete('/api/admin/unavailable-dates/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }
  try {
    await db.delete(unavailableDates).where(eq(unavailableDates.id, id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete unavailable date error:', error);
    res.status(500).json({ error: 'Unable to remove blocked date.' });
  }
});

// Inquiries
app.get('/api/admin/inquiries', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(contactInquiries)
      .orderBy(desc(contactInquiries.createdAt));
    res.json({ inquiries: rows });
  } catch (error) {
    console.error('Admin inquiries fetch error:', error);
    res.status(500).json({ error: 'Unable to load inquiries.' });
  }
});

app.patch('/api/admin/inquiries/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  if (!Number.isInteger(id) || !['new', 'reviewed', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid inquiry status.' });
    return;
  }
  try {
    const [updated] = await db
      .update(contactInquiries)
      .set({ status })
      .where(eq(contactInquiries.id, id))
      .returning();
    res.json({ inquiry: updated });
  } catch (error) {
    console.error('Update inquiry error:', error);
    res.status(500).json({ error: 'Unable to update inquiry.' });
  }
});

// ---------------------------------------------------------------------------
// Frontend Hosting (Vite dev middleware or static dist)
// ---------------------------------------------------------------------------

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Union Bank Kittane Branch server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
