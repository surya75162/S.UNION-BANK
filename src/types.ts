export interface ServiceItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  shortDescription: string;
  description: string;
  durationMinutes: number;
  priceDisplay: string;
  imageUrl: string | null;
  documentsRequired: string;
  isActive: boolean;
  sortOrder: number;
}

export interface StaffMember {
  id: number;
  name: string;
  title: string;
  specialty: string;
  bio: string | null;
  avatarInitials: string;
  isActive: boolean;
}

export interface BusinessHour {
  id: number;
  dayOfWeek: number;
  dayName: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  slotIntervalMinutes: number;
  alternateSaturdayClosure: boolean;
}

export interface UnavailableDate {
  id: number;
  date: string;
  reason: string;
}

export interface SlotItem {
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
  slots: SlotItem[];
}

export interface AppointmentRecord {
  id: number;
  bookingCode: string;
  serviceId: number;
  staffId: number | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  startTimeLabel?: string;
  endTimeLabel?: string;
  durationMinutes: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected';
  cancellationReason: string | null;
  serviceTitle?: string;
  serviceCategory?: string;
  documentsRequired?: string;
  staffName?: string | null;
  staffTitle?: string | null;
  createdAt?: string;
}

export interface ContactInquiry {
  id: number;
  fullName: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface AdminOverviewStats {
  todayDate: string;
  stats: {
    totalAppointments: number;
    todayScheduled: number;
    pending: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    rejected: number;
    activeServices: number;
    newInquiries: number;
  };
  serviceBreakdown: Array<{ serviceId: number; title: string; count: number }>;
}

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
}
