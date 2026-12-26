import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('customer'), // 'admin' | 'staff' | 'customer'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  shortDescription: text('short_description').notNull(),
  description: text('description').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  priceDisplay: text('price_display').notNull(),
  imageUrl: text('image_url'),
  documentsRequired: text('documents_required').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const staff = pgTable('staff', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  specialty: text('specialty').notNull(),
  bio: text('bio'),
  avatarInitials: text('avatar_initials').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const businessHours = pgTable('business_hours', {
  id: serial('id').primaryKey(),
  dayOfWeek: integer('day_of_week').notNull().unique(), // 0=Sunday ... 6=Saturday
  dayName: text('day_name').notNull(),
  isOpen: boolean('is_open').notNull().default(true),
  openTime: text('open_time').notNull().default('10:00'), // HH:MM (24h, IST)
  closeTime: text('close_time').notNull().default('16:00'),
  slotIntervalMinutes: integer('slot_interval_minutes').notNull().default(30),
  alternateSaturdayClosure: boolean('alternate_saturday_closure').notNull().default(false),
});

export const unavailableDates = pgTable('unavailable_dates', {
  id: serial('id').primaryKey(),
  date: text('date').notNull().unique(), // YYYY-MM-DD
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  bookingCode: text('booking_code').notNull().unique(),
  serviceId: integer('service_id')
    .references(() => services.id, { onDelete: 'restrict' })
    .notNull(),
  staffId: integer('staff_id').references(() => staff.id, { onDelete: 'set null' }),
  appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:MM
  endTime: text('end_time').notNull(), // HH:MM
  durationMinutes: integer('duration_minutes').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('confirmed'), // 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected'
  cancellationReason: text('cancellation_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // 'new' | 'reviewed' | 'resolved'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const servicesRelations = relations(services, ({ many }) => ({
  appointments: many(appointments),
}));

export const staffRelations = relations(staff, ({ many }) => ({
  appointments: many(appointments),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  service: one(services, {
    fields: [appointments.serviceId],
    references: [services.id],
  }),
  staffMember: one(staff, {
    fields: [appointments.staffId],
    references: [staff.id],
  }),
}));
