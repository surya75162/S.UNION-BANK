-- Run this script once in your Supabase Dashboard -> SQL Editor
-- Project ID: genqphwqzdstgwqrxvvo

CREATE TABLE IF NOT EXISTS public.appointments (
  id BIGSERIAL PRIMARY KEY,
  booking_code TEXT NOT NULL UNIQUE,
  service_title TEXT NOT NULL,
  service_category TEXT NOT NULL,
  staff_name TEXT,
  appointment_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS) so customer personal data is never publicly readable
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

-- Allow only validated INSERT operations from the server's publishable key.
-- Reading, updating, and deleting records remain restricted to the Supabase dashboard / service_role key.
DROP POLICY IF EXISTS "allow_insert_appointments" ON public.appointments;
CREATE POLICY "allow_insert_appointments"
  ON public.appointments
  FOR INSERT
  TO anon
  WITH CHECK (
    char_length(booking_code) >= 5
    AND char_length(customer_name) >= 2
    AND char_length(customer_email) >= 5
  );

DROP POLICY IF EXISTS "allow_insert_inquiries" ON public.contact_inquiries;
CREATE POLICY "allow_insert_inquiries"
  ON public.contact_inquiries
  FOR INSERT
  TO anon
  WITH CHECK (
    char_length(full_name) >= 2
    AND char_length(email) >= 5
    AND char_length(message) >= 5
  );
