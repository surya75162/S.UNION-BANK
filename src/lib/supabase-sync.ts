import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function getSupabaseConfig(): { url: string; key: string; isPrivileged: boolean } | null {
  const url = process.env['SUPABASE_URL']?.trim();
  const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim();
  const publishableKey = process.env['SUPABASE_PUBLISHABLE_KEY']?.trim();

  if (!url || (!serviceKey && !publishableKey)) {
    return null;
  }

  return {
    url,
    key: serviceKey || publishableKey || '',
    isPrivileged: Boolean(serviceKey),
  };
}

function getClient(): { client: SupabaseClient; isPrivileged: boolean } | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const nextKey = `${cfg.url}|${cfg.isPrivileged ? 'svc' : 'pub'}|${cfg.key.length}`;
  if (!cachedClient || cachedConfigKey !== nextKey) {
    cachedClient = createClient(cfg.url, cfg.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigKey = nextKey;
  }

  return { client: cachedClient, isPrivileged: cfg.isPrivileged };
}

export interface SupabaseAppointmentPayload {
  bookingCode: string;
  serviceTitle: string;
  serviceCategory: string;
  staffName: string | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  status: string;
  cancellationReason?: string | null;
}

export interface SupabaseInquiryPayload {
  fullName: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  status: string;
}

export async function syncAppointmentInsertToSupabase(
  payload: SupabaseAppointmentPayload,
): Promise<{ synced: boolean; reason?: string }> {
  const entry = getClient();
  if (!entry) {
    return { synced: false, reason: 'Supabase environment variables not configured' };
  }

  try {
    const { error } = await entry.client.from('appointments').insert({
      booking_code: payload.bookingCode,
      service_title: payload.serviceTitle,
      service_category: payload.serviceCategory,
      staff_name: payload.staffName ?? 'General Branch Desk',
      appointment_date: payload.appointmentDate,
      start_time: payload.startTime,
      end_time: payload.endTime,
      duration_minutes: payload.durationMinutes,
      customer_name: payload.customerName,
      customer_phone: payload.customerPhone,
      customer_email: payload.customerEmail,
      notes: payload.notes,
      status: payload.status,
      cancellation_reason: payload.cancellationReason ?? null,
    });

    if (error) {
      console.error('Supabase appointment sync failed:', error.code, error.message);
      return { synced: false, reason: error.message };
    }
    return { synced: true };
  } catch (err) {
    console.error('Supabase appointment sync error:', err);
    return { synced: false, reason: 'Network or client error' };
  }
}

export async function syncAppointmentUpdateToSupabase(
  bookingCode: string,
  patch: {
    status?: string;
    appointmentDate?: string;
    startTime?: string;
    endTime?: string;
    staffName?: string | null;
    cancellationReason?: string | null;
  },
): Promise<{ synced: boolean; reason?: string }> {
  const entry = getClient();
  if (!entry) {
    return { synced: false, reason: 'Supabase environment variables not configured' };
  }

  // Updates require elevated server key so anonymous clients cannot modify records via RLS.
  if (!entry.isPrivileged) {
    return { synced: false, reason: 'SUPABASE_SERVICE_ROLE_KEY not configured for updates' };
  }

  const updateBody: Record<string, string | null> = {};
  if (patch.status !== undefined) updateBody.status = patch.status;
  if (patch.appointmentDate !== undefined) updateBody.appointment_date = patch.appointmentDate;
  if (patch.startTime !== undefined) updateBody.start_time = patch.startTime;
  if (patch.endTime !== undefined) updateBody.end_time = patch.endTime;
  if (patch.staffName !== undefined) updateBody.staff_name = patch.staffName;
  if (patch.cancellationReason !== undefined) {
    updateBody.cancellation_reason = patch.cancellationReason;
  }

  if (Object.keys(updateBody).length === 0) return { synced: true };
  updateBody.updated_at = new Date().toISOString();

  try {
    const { error } = await entry.client
      .from('appointments')
      .update(updateBody)
      .eq('booking_code', bookingCode);

    if (error) {
      console.error('Supabase appointment update failed:', error.code, error.message);
      return { synced: false, reason: error.message };
    }
    return { synced: true };
  } catch (err) {
    console.error('Supabase appointment update error:', err);
    return { synced: false, reason: 'Network or client error' };
  }
}

export async function syncInquiryInsertToSupabase(
  payload: SupabaseInquiryPayload,
): Promise<{ synced: boolean; reason?: string }> {
  const entry = getClient();
  if (!entry) {
    return { synced: false, reason: 'Supabase environment variables not configured' };
  }

  try {
    const { error } = await entry.client.from('contact_inquiries').insert({
      full_name: payload.fullName,
      phone: payload.phone,
      email: payload.email,
      subject: payload.subject,
      message: payload.message,
      status: payload.status,
    });

    if (error) {
      console.error('Supabase inquiry sync failed:', error.code, error.message);
      return { synced: false, reason: error.message };
    }
    return { synced: true };
  } catch (err) {
    console.error('Supabase inquiry sync error:', err);
    return { synced: false, reason: 'Network or client error' };
  }
}
