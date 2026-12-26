import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MessageSquare,
  Printer,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AppointmentRecord,
  AvailabilityResponse,
  BusinessHour,
  ServiceItem,
  StaffMember,
  UnavailableDate,
} from '../types.ts';
import { BRANCH_INFO } from '../lib/branch-info.ts';

interface BookingWizardProps {
  isOpen: boolean;
  onClose: () => void;
  services: ServiceItem[];
  staff: StaffMember[];
  hours: BusinessHour[];
  unavailableDates: UnavailableDate[];
  initialServiceId?: number | null;
  onOpenManage: (bookingCode?: string, contact?: string) => void;
}

const STEPS = [
  'Service',
  'Date',
  'Time Slot',
  'Details',
  'Review',
  'Confirmed',
] as const;

function getTodayISTStr(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRANCH_INFO.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function getNextBusinessDates(
  count: number,
  hours: BusinessHour[],
  unavailableDates: UnavailableDate[],
): Array<{ dateStr: string; label: string; weekday: string; dayNum: string; closedReason: string | null }> {
  const today = getTodayISTStr();
  const [ty, tm, td] = today.split('-').map(Number);
  const holidayMap: Record<string, string> = {};
  for (const h of unavailableDates) holidayMap[h.date] = h.reason;

  const list: Array<{
    dateStr: string;
    label: string;
    weekday: string;
    dayNum: string;
    closedReason: string | null;
  }> = [];

  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(ty, tm - 1, td + i));
    const y = dt.getUTCFullYear();
    const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dt.getUTCDate()).padStart(2, '0');
    const dateStr = `${y}-${mo}-${day}`;
    const dow = dt.getUTCDay();
    const dayRule = hours.find((h) => h.dayOfWeek === dow);

    let closedReason: string | null = null;
    if (holidayMap[dateStr]) {
      closedReason = holidayMap[dateStr];
    } else if (dayRule && !dayRule.isOpen) {
      closedReason = `${dayRule.dayName} (Closed)`;
    } else if (dow === 6 && dayRule?.alternateSaturdayClosure) {
      const occ = Math.ceil(dt.getUTCDate() / 7);
      if (occ === 2 || occ === 4) {
        closedReason = `${occ === 2 ? '2nd' : '4th'} Saturday Holiday`;
      }
    }

    list.push({
      dateStr,
      weekday: dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
      dayNum: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      label: dt.toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      closedReason,
    });
  }

  return list;
}

export function BookingWizard({
  isOpen,
  onClose,
  services,
  staff,
  hours,
  unavailableDates,
  initialServiceId,
  onOpenManage,
}: BookingWizardProps) {
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState<number | null>(initialServiceId ?? null);
  const [staffId, setStaffId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [selectedEndLabel, setSelectedEndLabel] = useState<string>('');
  const [selectedStartLabel, setSelectedStartLabel] = useState<string>('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<AppointmentRecord | null>(null);

  const quickDates = useMemo(
    () => getNextBusinessDates(21, hours, unavailableDates),
    [hours, unavailableDates],
  );

  // Reset state whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setStep(initialServiceId ? 2 : 1);
    setServiceId(initialServiceId ?? services[0]?.id ?? null);
    setStaffId(null);
    setSelectedTime('');
    setSelectedStartLabel('');
    setSelectedEndLabel('');
    setFormError(null);
    setSlotsError(null);
    setConfirmed(null);
    const firstOpen = quickDates.find((d) => !d.closedReason)?.dateStr ?? getTodayISTStr();
    setSelectedDate(firstOpen);
  }, [isOpen, initialServiceId, services, quickDates]);

  // Fetch live slot availability when entering step 3 or when date/service/staff changes
  useEffect(() => {
    if (!isOpen || !serviceId || !selectedDate || step !== 3) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSlotsError(null);
    setSelectedTime('');

    const params = new URLSearchParams({
      date: selectedDate,
      serviceId: String(serviceId),
      staffId: staffId ? String(staffId) : 'any',
    });

    fetch(`/api/availability?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load time slots.');
        return data as AvailabilityResponse;
      })
      .then((data) => {
        if (!cancelled) setAvailability(data);
      })
      .catch((err) => {
        if (!cancelled) setSlotsError(err instanceof Error ? err.message : 'Unable to check slots.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, serviceId, selectedDate, staffId, step]);

  if (!isOpen) return null;

  const selectedService = services.find((s) => s.id === serviceId) ?? null;
  const selectedStaff = staff.find((s) => s.id === staffId) ?? null;

  const validateDetails = (): boolean => {
    if (customerName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return false;
    }
    if (customerPhone.replace(/\D/g, '').length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setFormError('Please enter a valid email address.');
      return false;
    }
    setFormError(null);
    return true;
  };

  const handleConfirmBooking = async () => {
    if (!serviceId || !selectedDate || !selectedTime) return;
    setSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId,
          staffId,
          appointmentDate: selectedDate,
          startTime: selectedTime,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          setStep(3);
          setSlotsError(data.error || 'This slot was just taken. Please pick another time.');
        } else {
          setFormError(data.error || 'Could not confirm your appointment.');
        }
        return;
      }
      setConfirmed(data.appointment as AppointmentRecord);
      setStep(6);
    } catch {
      setFormError('Network error while saving your booking. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappShareUrl = confirmed
    ? `https://wa.me/?text=${encodeURIComponent(
        `Union Bank of India – Kittane Branch Appointment\nBooking ID: ${confirmed.bookingCode}\nService: ${confirmed.serviceTitle}\nDate: ${confirmed.appointmentDate}\nTime: ${confirmed.startTimeLabel} - ${confirmed.endTimeLabel} IST\nIFSC: ${BRANCH_INFO.ifsc}\nAddress: ${BRANCH_INFO.fullAddress}`,
      )}`
    : BRANCH_INFO.whatsappHref;

  const emailShareUrl = confirmed
    ? `mailto:${encodeURIComponent(confirmed.customerEmail)}?subject=${encodeURIComponent(
        `Appointment Confirmed: ${confirmed.bookingCode} – Union Bank Kittane Branch`,
      )}&body=${encodeURIComponent(
        `Dear ${confirmed.customerName},\n\nYour branch appointment is confirmed.\n\nBooking ID: ${confirmed.bookingCode}\nService: ${confirmed.serviceTitle}\nDesk: ${confirmed.staffName}\nDate: ${confirmed.appointmentDate}\nTime: ${confirmed.startTimeLabel} – ${confirmed.endTimeLabel} IST\nBranch: ${BRANCH_INFO.fullName}\nAddress: ${BRANCH_INFO.fullAddress}\nIFSC: ${BRANCH_INFO.ifsc}\nPhone: ${BRANCH_INFO.phoneDisplay}\n\nDocuments to bring: ${confirmed.documentsRequired || 'Valid photo ID and passbook if applicable.'}\n`,
      )}`
    : '#';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Book Branch Appointment"
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white">
          <div>
            <p className="text-xs font-medium text-[#0B3D91]">
              Union Bank of India · Kittane Branch ({BRANCH_INFO.ifsc})
            </p>
            <h2 className="font-display text-lg md:text-xl font-semibold text-slate-900">
              {step === 6 ? 'Appointment Confirmed' : 'Book an In-Branch Appointment'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close booking wizard"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 overflow-x-auto">
          <div className="flex items-center gap-4 min-w-max">
            {STEPS.map((label, idx) => {
              const num = idx + 1;
              const isActive = step === num;
              const isDone = step > num;
              return (
                <div key={label} className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center font-mono-tabular font-semibold ${
                      isDone
                        ? 'bg-[#0B3D91] text-white'
                        : isActive
                        ? 'bg-[#0B3D91] text-white ring-2 ring-[#0B3D91]/25'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isDone ? '✓' : num}
                  </span>
                  <span
                    className={`whitespace-nowrap ${
                      isActive ? 'font-semibold text-slate-900' : isDone ? 'text-[#0B3D91] font-medium' : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                  {idx < STEPS.length - 1 && (
                    <span className="text-slate-300" aria-hidden="true">
                      /
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {formError && (
            <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8102E]" />
              <span>{formError}</span>
            </div>
          )}

          {/* STEP 1: Select Service */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  1. Select the banking service you need
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Slot lengths automatically adjust based on your chosen service.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {services.map((svc) => {
                  const selected = serviceId === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => setServiceId(svc.id)}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        selected
                          ? 'border-[#0B3D91] bg-[#0B3D91]/[0.04] ring-1 ring-[#0B3D91]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs text-slate-500">
                        <span>{svc.category}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="font-mono-tabular">{svc.durationMinutes} min</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{svc.priceDisplay}</span>
                      </p>
                      <p className="font-display text-sm font-semibold text-slate-900 mt-1">
                        {svc.title}
                      </p>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {svc.shortDescription}
                      </p>
                    </button>
                  );
                })}
              </div>

              {staff.length > 0 && (
                <div className="pt-4 border-t border-slate-200">
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Preferred Service Desk (Optional)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStaffId(null)}
                      className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors ${
                        staffId === null
                          ? 'border-[#0B3D91] bg-[#0B3D91]/[0.04] text-[#0B3D91] font-semibold'
                          : 'border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      First Available Desk
                      <span className="block text-xs font-normal text-slate-500">
                        Recommended for fastest appointment
                      </span>
                    </button>
                    {staff.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setStaffId(member.id)}
                        className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors ${
                          staffId === member.id
                            ? 'border-[#0B3D91] bg-[#0B3D91]/[0.04] text-[#0B3D91] font-semibold'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {member.name}
                        <span className="block text-xs font-normal text-slate-500 truncate">
                          {member.specialty}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Select Date */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  2. Choose your preferred visit date
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Sundays, 2nd &amp; 4th Saturdays, and declared Karnataka bank holidays are automatically blocked.
                </p>
              </div>

              <div>
                <label htmlFor="booking-date-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pick any date (IST)
                </label>
                <input
                  id="booking-date-input"
                  type="date"
                  min={getTodayISTStr()}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full sm:w-64 px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Upcoming 3 Weeks at Kittane Branch
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {quickDates.map((d) => {
                    const isSelected = selectedDate === d.dateStr;
                    const closed = Boolean(d.closedReason);
                    return (
                      <button
                        key={d.dateStr}
                        type="button"
                        onClick={() => setSelectedDate(d.dateStr)}
                        disabled={closed}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          closed
                            ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                            : isSelected
                            ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                            : 'bg-white border-slate-200 text-slate-900 hover:border-[#0B3D91]'
                        }`}
                      >
                        <p className={`text-[11px] font-medium ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                          {d.weekday}
                        </p>
                        <p className="font-mono-tabular text-sm font-semibold mt-0.5">
                          {d.dayNum}
                        </p>
                        {closed && (
                          <p className="text-[11px] text-slate-400 mt-1 truncate">
                            {d.closedReason}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Time Slots */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    3. Select an available time slot
                  </h3>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {selectedService?.title} ({selectedService?.durationMinutes} min) ·{' '}
                    <span className="font-mono-tabular">{selectedDate}</span> · {BRANCH_INFO.timezoneLabel}
                  </p>
                </div>
              </div>

              {loadingSlots ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Checking real-time branch availability…
                </div>
              ) : slotsError ? (
                <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8102E]" />
                  <span>{slotsError}</span>
                </div>
              ) : availability && !availability.isOpen ? (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <Calendar className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                  <p className="font-display font-semibold text-slate-900">Branch Closed</p>
                  <p className="text-sm text-slate-600 mt-1">{availability.closedReason}</p>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="mt-4 px-4 py-2 text-xs font-semibold text-[#0B3D91] border border-[#0B3D91] rounded-lg hover:bg-[#0B3D91]/5"
                  >
                    Choose Another Date
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {availability?.slots.map((slot) => {
                      const isSelected = selectedTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => {
                            setSelectedTime(slot.time);
                            setSelectedStartLabel(slot.label);
                            setSelectedEndLabel(slot.endLabel);
                          }}
                          className={`px-3 py-3 rounded-lg border text-center transition-colors ${
                            !slot.available
                              ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed line-through'
                              : isSelected
                              ? 'bg-[#0B3D91] border-[#0B3D91] text-white'
                              : 'bg-white border-slate-200 text-slate-900 hover:border-[#0B3D91]'
                          }`}
                        >
                          <span className="font-mono-tabular text-sm font-semibold block">
                            {slot.label}
                          </span>
                          <span
                            className={`text-[11px] block mt-0.5 ${
                              isSelected ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {slot.available
                              ? `Until ${slot.endLabel}`
                              : slot.reason || 'Unavailable'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {availability &&
                    availability.slots.filter((s) => s.available).length === 0 && (
                      <p className="text-sm text-slate-600 text-center py-4">
                        No open slots remain for this date. Please select another day.
                      </p>
                    )}
                </>
              )}
            </div>
          )}

          {/* STEP 4: Customer Info */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  4. Enter your contact details
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  We use these details to generate your booking confirmation and let you reschedule or cancel online. Never enter account numbers, PINs, or OTPs.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="sm:col-span-2">
                  <label htmlFor="cust-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    placeholder="e.g., Ramesh Gowda"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>

                <div>
                  <label htmlFor="cust-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    required
                    placeholder="+91 98XXXXXXXX"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>

                <div>
                  <label htmlFor="cust-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cust-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Additional Requirements (Optional)
                  </label>
                  <textarea
                    id="cust-notes"
                    rows={3}
                    placeholder="Briefly describe your visit reason (do NOT enter account numbers, card details, or OTPs)."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Review */}
          {step === 5 && selectedService && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  5. Review your appointment details
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Please confirm your information before reserving the slot.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-200 bg-slate-50/50">
                <div className="p-4 flex flex-wrap justify-between gap-2">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" /> Service
                  </span>
                  <span className="text-sm font-semibold text-slate-900 text-right">
                    {selectedService.title}
                  </span>
                </div>
                <div className="p-4 flex flex-wrap justify-between gap-2">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" /> Service Desk
                  </span>
                  <span className="text-sm font-medium text-slate-900 text-right">
                    {selectedStaff ? selectedStaff.name : 'First Available Desk'}
                  </span>
                </div>
                <div className="p-4 flex flex-wrap justify-between gap-2">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> Date &amp; Time
                  </span>
                  <span className="text-sm font-mono-tabular font-semibold text-[#0B3D91] text-right">
                    {selectedDate} · {selectedStartLabel} – {selectedEndLabel} IST
                  </span>
                </div>
                <div className="p-4 flex flex-wrap justify-between gap-2">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Fee / Tariff
                  </span>
                  <span className="text-sm text-slate-900 text-right">
                    {selectedService.durationMinutes} min · {selectedService.priceDisplay}
                  </span>
                </div>
                <div className="p-4 space-y-1 text-sm">
                  <p className="text-xs text-slate-500">Customer Contact</p>
                  <p className="font-semibold text-slate-900">{customerName}</p>
                  <p className="text-slate-600 font-mono-tabular text-xs">
                    {customerPhone} · {customerEmail}
                  </p>
                  {notes && <p className="text-slate-600 text-xs pt-1">Note: {notes}</p>}
                </div>
              </div>

              {selectedService.documentsRequired && (
                <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 text-sm text-slate-700">
                  <p className="font-semibold text-[#0B3D91] text-xs mb-1">
                    Recommended Documents to Carry
                  </p>
                  <p className="text-xs leading-relaxed">{selectedService.documentsRequired}</p>
                </div>
              )}
            </div>
          )}

          {/* STEP 6: Confirmed */}
          {step === 6 && confirmed && (
            <div className="space-y-5 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6 text-emerald-700" />
              </div>

              <div>
                <h3 className="font-display text-2xl font-semibold text-slate-900">
                  Your visit is confirmed
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Save your booking ID below to reschedule or cancel online anytime.
                </p>
              </div>

              <div className="inline-block px-5 py-3 rounded-xl bg-slate-900 text-white">
                <p className="text-[11px] text-slate-400">Unique Booking ID</p>
                <p className="font-mono-tabular text-xl font-semibold tracking-wider mt-0.5">
                  {confirmed.bookingCode}
                </p>
              </div>

              <div className="text-left rounded-xl border border-slate-200 divide-y divide-slate-200 bg-slate-50/60 max-w-lg mx-auto">
                <div className="px-4 py-3 flex justify-between text-sm">
                  <span className="text-slate-500">Service</span>
                  <span className="font-semibold text-slate-900 text-right">{confirmed.serviceTitle}</span>
                </div>
                <div className="px-4 py-3 flex justify-between text-sm">
                  <span className="text-slate-500">Assigned Desk</span>
                  <span className="text-slate-900">{confirmed.staffName}</span>
                </div>
                <div className="px-4 py-3 flex justify-between text-sm">
                  <span className="text-slate-500">Date &amp; Time</span>
                  <span className="font-mono-tabular font-semibold text-[#0B3D91]">
                    {confirmed.appointmentDate} · {confirmed.startTimeLabel}
                  </span>
                </div>
                <div className="px-4 py-3 flex justify-between text-sm">
                  <span className="text-slate-500">Location</span>
                  <span className="text-slate-900 text-right">{BRANCH_INFO.addressLine1}, Hassan</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Save to WhatsApp
                </a>
                <a
                  href={emailShareUrl}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email Confirmation
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Slip
                </button>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const code = confirmed.bookingCode;
                    const email = confirmed.customerEmail;
                    onClose();
                    onOpenManage(code, email);
                  }}
                  className="text-xs font-semibold text-[#0B3D91] underline underline-offset-4 hover:text-[#082D6B]"
                >
                  Need to reschedule or cancel this appointment?
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {step < 6 && (
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                if (step === 1) onClose();
                else setStep((s) => s - 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              {step === 1 ? 'Cancel' : 'Back'}
            </button>

            {step < 5 ? (
              <button
                type="button"
                disabled={
                  (step === 1 && !serviceId) ||
                  (step === 2 && !selectedDate) ||
                  (step === 3 && !selectedTime)
                }
                onClick={() => {
                  if (step === 4 && !validateDetails()) return;
                  setFormError(null);
                  setStep((s) => s + 1);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmBooking}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Confirming…' : 'Confirm Appointment'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
