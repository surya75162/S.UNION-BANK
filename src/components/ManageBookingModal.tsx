import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AppointmentRecord, AvailabilityResponse } from '../types.ts';
import { BRANCH_INFO } from '../lib/branch-info.ts';

interface ManageBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
  initialContact?: string;
}

function getTodayISTStr(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRANCH_INFO.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')?.value ?? '2026'}-${
    parts.find((p) => p.type === 'month')?.value ?? '01'
  }-${parts.find((p) => p.type === 'day')?.value ?? '01'}`;
}

export function ManageBookingModal({
  isOpen,
  onClose,
  initialCode = '',
  initialContact = '',
}: ManageBookingModalProps) {
  const [bookingCode, setBookingCode] = useState(initialCode);
  const [contact, setContact] = useState(initialContact);
  const [appointment, setAppointment] = useState<AppointmentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [rescheduleMode, setRescheduleMode] = useState(false);
  const [newDate, setNewDate] = useState(getTodayISTStr());
  const [newTime, setNewTime] = useState('');
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setBookingCode(initialCode);
    setContact(initialContact);
    setAppointment(null);
    setError(null);
    setSuccessMsg(null);
    setRescheduleMode(false);
  }, [isOpen, initialCode, initialContact]);

  useEffect(() => {
    if (!rescheduleMode || !appointment || !newDate) return;
    let cancelled = false;
    setLoadingSlots(true);
    setNewTime('');

    const params = new URLSearchParams({
      date: newDate,
      serviceId: String(appointment.serviceId),
      staffId: appointment.staffId ? String(appointment.staffId) : 'any',
      excludeAppointmentId: String(appointment.id),
    });

    fetch(`/api/availability?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setAvailability(data as AvailabilityResponse);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rescheduleMode, appointment, newDate]);

  if (!isOpen) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setRescheduleMode(false);

    try {
      const params = new URLSearchParams({
        bookingCode: bookingCode.trim().toUpperCase(),
        contact: contact.trim(),
      });
      const res = await fetch(`/api/appointments/lookup?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking not found.');
      setAppointment(data.appointment as AppointmentRecord);
      setNewDate(data.appointment.appointmentDate);
    } catch (err) {
      setAppointment(null);
      setError(err instanceof Error ? err.message : 'Unable to locate booking.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!appointment) return;
    setSubmittingAction(true);
    setError(null);
    try {
      const res = await fetch('/api/appointments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: appointment.bookingCode,
          contact: contact.trim(),
          reason: cancelReason.trim() || 'Cancelled by customer',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not cancel booking.');
      setAppointment({ ...appointment, ...data.appointment });
      setSuccessMsg('Your appointment has been cancelled and the slot is released.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleReschedule = async () => {
    if (!appointment || !newDate || !newTime) return;
    setSubmittingAction(true);
    setError(null);
    try {
      const res = await fetch('/api/appointments/reschedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: appointment.bookingCode,
          contact: contact.trim(),
          appointmentDate: newDate,
          startTime: newTime,
          staffId: appointment.staffId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reschedule booking.');
      setAppointment(data.appointment as AppointmentRecord);
      setRescheduleMode(false);
      setSuccessMsg('Appointment rescheduled successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const canModify =
    appointment && (appointment.status === 'confirmed' || appointment.status === 'pending');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Appointment"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-[#0B3D91]">Self-Service Portal</p>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Manage Your Appointment
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close manage booking modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <form onSubmit={handleLookup} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="lookup-code" className="block text-xs font-semibold text-slate-700 mb-1">
                  Booking ID
                </label>
                <input
                  id="lookup-code"
                  type="text"
                  required
                  placeholder="UBIN-2026-XXXXXX"
                  value={bookingCode}
                  onChange={(e) => setBookingCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-tabular uppercase focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                />
              </div>
              <div>
                <label htmlFor="lookup-contact" className="block text-xs font-semibold text-slate-700 mb-1">
                  Email or Phone Number
                </label>
                <input
                  id="lookup-contact"
                  type="text"
                  required
                  placeholder="Email or mobile used"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-60 transition-colors"
            >
              <Search className="w-4 h-4" />
              {loading ? 'Searching…' : 'Find Appointment'}
            </button>
          </form>

          {error && (
            <div className="flex items-start gap-2 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8102E]" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          {appointment && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
              <div className="p-4 flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono-tabular text-sm font-semibold text-slate-900">
                    {appointment.bookingCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {appointment.serviceTitle}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold capitalize ${
                    appointment.status === 'confirmed'
                      ? 'text-emerald-700'
                      : appointment.status === 'cancelled' || appointment.status === 'rejected'
                      ? 'text-[#C8102E]'
                      : 'text-[#0B3D91]'
                  }`}
                >
                  {appointment.status}
                </span>
              </div>

              <div className="p-4 text-sm space-y-1">
                <p className="font-mono-tabular text-slate-900 font-medium">
                  {appointment.appointmentDate} · {appointment.startTimeLabel ?? appointment.startTime} –{' '}
                  {appointment.endTimeLabel ?? appointment.endTime} IST
                </p>
                <p className="text-xs text-slate-600">
                  Desk: {appointment.staffName ?? 'Branch Desk'} · {appointment.customerName}
                </p>
              </div>

              {canModify && !rescheduleMode && (
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setRescheduleMode(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      Reschedule Slot
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Optional cancellation reason"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-red-200"
                    />
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={handleCancel}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#C8102E] bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Cancel Appointment
                    </button>
                  </div>
                </div>
              )}

              {canModify && rescheduleMode && (
                <div className="p-4 space-y-3 bg-white rounded-b-xl">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      New Preferred Date
                    </label>
                    <input
                      type="date"
                      min={getTodayISTStr()}
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-tabular"
                    />
                  </div>

                  {loadingSlots ? (
                    <p className="text-xs text-slate-500">Checking available slots…</p>
                  ) : availability && !availability.isOpen ? (
                    <p className="text-xs text-[#C8102E]">{availability.closedReason}</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {availability?.slots
                        .filter((s) => s.available)
                        .map((s) => (
                          <button
                            key={s.time}
                            type="button"
                            onClick={() => setNewTime(s.time)}
                            className={`px-2 py-2 rounded-lg border text-xs font-mono-tabular font-semibold ${
                              newTime === s.time
                                ? 'bg-[#0B3D91] border-[#0B3D91] text-white'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-[#0B3D91]'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      disabled={!newTime || submittingAction}
                      onClick={handleReschedule}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-40"
                    >
                      {submittingAction ? 'Updating…' : 'Confirm New Slot'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRescheduleMode(false)}
                      className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
