import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Inbox,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase.ts';
import type {
  AdminOverviewStats,
  AppointmentRecord,
  AppUser,
  BusinessHour,
  ContactInquiry,
  ServiceItem,
  StaffMember,
  UnavailableDate,
} from '../types.ts';
import { BRANCH_INFO } from '../lib/branch-info.ts';

interface AdminDashboardProps {
  onExit: () => void;
  onPublicDataChanged: () => void;
}

type TabKey = 'overview' | 'appointments' | 'services' | 'staff' | 'hours' | 'inquiries';

export function AdminDashboard({ onExit, onPublicDataChanged }: AdminDashboardProps) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<TabKey>('overview');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [hours, setHours] = useState<BusinessHour[]>([]);
  const [holidays, setHolidays] = useState<UnavailableDate[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  // Service editor modal
  const [editingService, setEditingService] = useState<Partial<ServiceItem> | null>(null);
  // Staff editor modal
  const [editingStaff, setEditingStaff] = useState<Partial<StaffMember> | null>(null);
  // Appointment reschedule modal
  const [rescheduling, setRescheduling] = useState<AppointmentRecord | null>(null);
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('10:00');
  // New holiday input
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayReason, setNewHolidayReason] = useState('');

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setAuthError(null);
      if (!u) {
        setAppUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const res = await authFetch('/api/auth/me');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not verify session.');
        setAppUser(data.user as AppUser);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Session error.');
        setAppUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const loadAllAdminData = useCallback(async () => {
    if (!appUser || appUser.role !== 'admin') return;
    try {
      const apptParams = new URLSearchParams();
      if (statusFilter !== 'all') apptParams.set('status', statusFilter);
      if (dateFilter) apptParams.set('date', dateFilter);

      const [ovR, apR, svR, stR, hrR, hlR, inR] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch(`/api/admin/appointments?${apptParams.toString()}`),
        authFetch('/api/admin/services'),
        authFetch('/api/admin/staff'),
        fetch('/api/hours'),
        authFetch('/api/admin/unavailable-dates'),
        authFetch('/api/admin/inquiries'),
      ]);

      if (ovR.ok) setOverview(await ovR.json());
      if (apR.ok) setAppointments((await apR.json()).appointments ?? []);
      if (svR.ok) setServices((await svR.json()).services ?? []);
      if (stR.ok) setStaff((await stR.json()).staff ?? []);
      if (hrR.ok) setHours((await hrR.json()).hours ?? []);
      if (hlR.ok) setHolidays((await hlR.json()).unavailableDates ?? []);
      if (inR.ok) setInquiries((await inR.json()).inquiries ?? []);
    } catch {
      flash('err', 'Failed to refresh branch data.');
    }
  }, [appUser, statusFilter, dateFilter]);

  useEffect(() => {
    if (appUser?.role === 'admin') {
      loadAllAdminData();
    }
  }, [appUser, loadAllAdminData]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const updateApptStatus = async (
    id: number,
    status: AppointmentRecord['status'],
    cancellationReason?: string,
  ) => {
    try {
      const res = await authFetch(`/api/admin/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancellationReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update appointment.');
      flash('ok', `Appointment marked as ${status}.`);
      await loadAllAdminData();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleAdminReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduling) return;
    try {
      const res = await authFetch(`/api/admin/appointments/${rescheduling.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          appointmentDate: reschedDate,
          startTime: reschedTime,
          status: 'confirmed',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reschedule failed.');
      setRescheduling(null);
      flash('ok', 'Appointment rescheduled.');
      await loadAllAdminData();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not reschedule.');
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    const isNew = !editingService.id;
    try {
      const url = isNew ? '/api/admin/services' : `/api/admin/services/${editingService.id}`;
      const res = await authFetch(url, {
        method: isNew ? 'POST' : 'PATCH',
        body: JSON.stringify({
          title: editingService.title,
          category: editingService.category,
          shortDescription: editingService.shortDescription,
          description: editingService.description || editingService.shortDescription,
          durationMinutes: Number(editingService.durationMinutes || 30),
          priceDisplay: editingService.priceDisplay || 'Ask for Tariff',
          documentsRequired: editingService.documentsRequired ?? '',
          isActive: editingService.isActive ?? true,
          sortOrder: Number(editingService.sortOrder ?? 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      setEditingService(null);
      flash('ok', isNew ? 'Service created.' : 'Service updated.');
      await loadAllAdminData();
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not save service.');
    }
  };

  const handleDeleteService = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/services/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');
      flash(
        'ok',
        data.deactivated
          ? 'Service has existing bookings, so it was deactivated.'
          : 'Service removed.',
      );
      await loadAllAdminData();
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    const isNew = !editingStaff.id;
    try {
      const url = isNew ? '/api/admin/staff' : `/api/admin/staff/${editingStaff.id}`;
      const res = await authFetch(url, {
        method: isNew ? 'POST' : 'PATCH',
        body: JSON.stringify({
          name: editingStaff.name,
          title: editingStaff.title,
          specialty: editingStaff.specialty,
          bio: editingStaff.bio ?? '',
          isActive: editingStaff.isActive ?? true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      setEditingStaff(null);
      flash('ok', isNew ? 'Desk/officer added.' : 'Desk/officer updated.');
      await loadAllAdminData();
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not save staff.');
    }
  };

  const handleSaveHours = async () => {
    try {
      const res = await authFetch('/api/admin/hours', {
        method: 'PUT',
        body: JSON.stringify({
          hours: hours.map((h) => ({
            dayOfWeek: h.dayOfWeek,
            isOpen: h.isOpen,
            openTime: h.openTime,
            closeTime: h.closeTime,
            slotIntervalMinutes: Number(h.slotIntervalMinutes),
            alternateSaturdayClosure: h.alternateSaturdayClosure,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save hours.');
      setHours(data.hours);
      flash('ok', 'Branch operating hours saved.');
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not save hours.');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayReason.trim()) return;
    try {
      const res = await authFetch('/api/admin/unavailable-dates', {
        method: 'POST',
        body: JSON.stringify({ date: newHolidayDate, reason: newHolidayReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not block date.');
      setNewHolidayDate('');
      setNewHolidayReason('');
      flash('ok', 'Holiday date blocked.');
      await loadAllAdminData();
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not add holiday.');
    }
  };

  const handleDeleteHoliday = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/unavailable-dates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove date.');
      flash('ok', 'Blocked date removed.');
      await loadAllAdminData();
      onPublicDataChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Remove failed.');
    }
  };

  const handleInquiryStatus = async (id: number, status: ContactInquiry['status']) => {
    try {
      const res = await authFetch(`/api/admin/inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Could not update inquiry.');
      flash('ok', `Inquiry marked ${status}.`);
      await loadAllAdminData();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  // Auth Loading / Sign-In Gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-sm text-slate-600">
        Verifying session…
      </div>
    );
  }

  if (!firebaseUser || !appUser) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D91]/10 flex items-center justify-center mx-auto mb-4">
            <ShieldCheck className="w-5 h-5 text-[#0B3D91]" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Branch Admin Portal
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Sign in with your authorized Google account to manage appointments, services, desks, operating hours, and bank holidays for{' '}
            <strong>{BRANCH_INFO.branchName}</strong>.
          </p>

          {authError && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 text-left flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8102E]" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="mt-6 w-full px-5 py-2.5 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-60 transition-colors"
          >
            {signingIn ? 'Signing in…' : 'Sign in with Google'}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to public website
          </button>
        </div>
      </div>
    );
  }

  if (appUser.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <AlertCircle className="w-8 h-8 text-[#C8102E] mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Access Restricted
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            Signed in as <span className="font-mono-tabular">{appUser.email}</span>, which does not have branch administrator permissions.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => logOut()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Back to Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'appointments', label: 'Appointments', icon: Calendar },
    { key: 'services', label: 'Services', icon: Edit3 },
    { key: 'staff', label: 'Desks & Staff', icon: Users },
    { key: 'hours', label: 'Hours & Holidays', icon: Clock },
    { key: 'inquiries', label: 'Inquiries', icon: Inbox },
  ];

  const maxSvcCount = Math.max(
    1,
    ...(overview?.serviceBreakdown.map((b) => b.count) ?? [1]),
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Admin Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Public Site
          </button>
          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
          <h1 className="font-display text-sm md:text-base font-semibold text-slate-900 truncate">
            Union Bank · Kittane Admin
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-500 font-mono-tabular">
            {appUser.email}
          </span>
          <button
            type="button"
            onClick={loadAllAdminData}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            title="Refresh data"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => logOut()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {notice && (
          <div
            className={`mb-5 px-4 py-3 rounded-lg border text-sm flex items-center gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#C8102E]" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Segmented Tab Nav */}
        <nav className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-6 border-b border-slate-200">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0B3D91] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* OVERVIEW */}
        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Today's Scheduled", value: overview.stats.todayScheduled, note: overview.todayDate },
                { label: 'Total Appointments', value: overview.stats.totalAppointments, note: 'All time' },
                { label: 'Confirmed', value: overview.stats.confirmed, note: 'Active bookings' },
                { label: 'New Inquiries', value: overview.stats.newInquiries, note: 'Pending review' },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-white p-5 rounded-xl border border-slate-200">
                  <p className="text-xs text-slate-500 font-medium">{kpi.label}</p>
                  <p className="font-mono-tabular text-3xl font-semibold text-slate-900 mt-2">
                    {kpi.value}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">{kpi.note}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-xl border border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
                  Appointment Status Summary
                </h2>
                <div className="divide-y divide-slate-100 text-sm">
                  {[
                    ['Pending Review', overview.stats.pending],
                    ['Confirmed', overview.stats.confirmed],
                    ['Completed', overview.stats.completed],
                    ['Cancelled', overview.stats.cancelled],
                    ['Rejected', overview.stats.rejected],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-600">{label}</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">{val}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white p-6 rounded-xl border border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
                  Demand by Banking Service
                </h2>
                <div className="space-y-3.5">
                  {overview.serviceBreakdown.map((item) => (
                    <div key={item.serviceId}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-700 font-medium truncate pr-4">{item.title}</span>
                        <span className="font-mono-tabular text-slate-900 font-semibold shrink-0">
                          {item.count}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#0B3D91] rounded-full transition-all"
                          style={{ width: `${(item.count / maxSvcCount) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* APPOINTMENTS */}
        {tab === 'appointments' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                {['all', 'confirmed', 'pending', 'completed', 'cancelled', 'rejected'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                      statusFilter === st
                        ? 'bg-[#0B3D91] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-tabular"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="text-xs text-[#0B3D91] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Booking ID</th>
                    <th className="py-3 px-4">Date &amp; Slot (IST)</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Service &amp; Desk</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No appointments match the current filter.
                      </td>
                    </tr>
                  ) : (
                    appointments.map((appt) => (
                      <tr key={appt.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {appt.bookingCode}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{appt.appointmentDate}</div>
                          <div className="text-slate-500">
                            {appt.startTimeLabel} – {appt.endTimeLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{appt.customerName}</div>
                          <div className="text-slate-500 font-mono-tabular">
                            {appt.customerPhone}
                          </div>
                          <div className="text-slate-500">{appt.customerEmail}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{appt.serviceTitle}</div>
                          <div className="text-slate-500">{appt.staffName ?? 'Branch Desk'}</div>
                        </td>
                        <td className="py-3 px-4 capitalize font-semibold">
                          <span
                            className={
                              appt.status === 'confirmed'
                                ? 'text-emerald-700'
                                : appt.status === 'completed'
                                ? 'text-[#0B3D91]'
                                : appt.status === 'cancelled' || appt.status === 'rejected'
                                ? 'text-[#C8102E]'
                                : 'text-amber-700'
                            }
                          >
                            {appt.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {appt.status !== 'confirmed' && appt.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => updateApptStatus(appt.id, 'confirmed')}
                              className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-semibold"
                            >
                              Accept
                            </button>
                          )}
                          {appt.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => updateApptStatus(appt.id, 'completed')}
                              className="px-2.5 py-1 rounded bg-blue-50 text-[#0B3D91] border border-blue-200 hover:bg-blue-100 font-semibold"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduling(appt);
                              setReschedDate(appt.appointmentDate);
                              setReschedTime(appt.startTime);
                            }}
                            className="px-2.5 py-1 rounded bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium"
                          >
                            Reschedule
                          </button>
                          {appt.status !== 'cancelled' && appt.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateApptStatus(appt.id, 'rejected', 'Declined by branch admin')
                              }
                              className="px-2.5 py-1 rounded bg-white text-[#C8102E] border border-red-200 hover:bg-red-50 font-medium"
                            >
                              Reject
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SERVICES */}
        {tab === 'services' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Branch Banking Services
              </h2>
              <button
                type="button"
                onClick={() =>
                  setEditingService({
                    title: '',
                    category: 'Accounts',
                    shortDescription: '',
                    description: '',
                    durationMinutes: 30,
                    priceDisplay: 'Ask for Tariff',
                    documentsRequired: '',
                    isActive: true,
                    sortOrder: services.length + 1,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Service
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {services.map((svc) => (
                <div
                  key={svc.id}
                  className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-slate-500">
                      <span>{svc.category}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-mono-tabular">{svc.durationMinutes} min</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{svc.priceDisplay}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className={svc.isActive ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                        {svc.isActive ? 'Active' : 'Hidden'}
                      </span>
                    </p>
                    <h3 className="font-display text-base font-semibold text-slate-900 mt-1">
                      {svc.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">{svc.shortDescription}</p>
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditingService(svc)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteService(svc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#C8102E] border border-red-200 rounded-lg hover:bg-red-50"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STAFF */}
        {tab === 'staff' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Service Desks &amp; Officers
              </h2>
              <button
                type="button"
                onClick={() =>
                  setEditingStaff({ name: '', title: '', specialty: '', bio: '', isActive: true })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Desk / Officer
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {staff.map((m) => (
                <div key={m.id} className="bg-white p-5 rounded-xl border border-slate-200 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#0B3D91] text-white font-display font-semibold text-sm flex items-center justify-center shrink-0">
                      {m.avatarInitials}
                    </div>
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {m.name}
                      </h3>
                      <p className="text-xs text-[#0B3D91] font-medium">{m.title}</p>
                      <p className="text-xs text-slate-600 mt-1">{m.specialty}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Status: {m.isActive ? 'Active for booking' : 'Inactive'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStaff(m)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 shrink-0"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* HOURS & HOLIDAYS */}
        {tab === 'hours' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Weekly Operating Hours (IST)
                </h2>
                <button
                  type="button"
                  onClick={handleSaveHours}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save Hours
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {hours.map((h, idx) => (
                  <div key={h.dayOfWeek} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <label className="flex items-center gap-2 w-32 font-semibold text-slate-900">
                      <input
                        type="checkbox"
                        checked={h.isOpen}
                        onChange={(e) => {
                          const next = [...hours];
                          next[idx] = { ...h, isOpen: e.target.checked };
                          setHours(next);
                        }}
                        className="rounded border-slate-300 text-[#0B3D91]"
                      />
                      {h.dayName}
                    </label>

                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        disabled={!h.isOpen}
                        value={h.openTime}
                        onChange={(e) => {
                          const next = [...hours];
                          next[idx] = { ...h, openTime: e.target.value };
                          setHours(next);
                        }}
                        className="px-2 py-1 rounded border border-slate-300 font-mono-tabular disabled:opacity-40"
                      />
                      <span className="text-slate-400">to</span>
                      <input
                        type="time"
                        disabled={!h.isOpen}
                        value={h.closeTime}
                        onChange={(e) => {
                          const next = [...hours];
                          next[idx] = { ...h, closeTime: e.target.value };
                          setHours(next);
                        }}
                        className="px-2 py-1 rounded border border-slate-300 font-mono-tabular disabled:opacity-40"
                      />
                    </div>

                    {h.dayOfWeek === 6 && (
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={h.alternateSaturdayClosure}
                          onChange={(e) => {
                            const next = [...hours];
                            next[idx] = { ...h, alternateSaturdayClosure: e.target.checked };
                            setHours(next);
                          }}
                        />
                        2nd &amp; 4th Sat closed
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Bank Holidays &amp; Blocked Dates
              </h2>

              <form onSubmit={handleAddHoliday} className="space-y-2.5">
                <input
                  type="date"
                  required
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono-tabular"
                />
                <input
                  type="text"
                  required
                  placeholder="Reason (e.g., Ugadi Bank Holiday)"
                  value={newHolidayReason}
                  onChange={(e) => setNewHolidayReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
                >
                  Block Date
                </button>
              </form>

              <ul className="divide-y divide-slate-100 text-xs">
                {holidays.map((hol) => (
                  <li key={hol.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono-tabular font-semibold text-slate-900">{hol.date}</p>
                      <p className="text-slate-600">{hol.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(hol.id)}
                      className="p-1.5 text-[#C8102E] hover:bg-red-50 rounded"
                      aria-label={`Remove blocked date ${hol.date}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* INQUIRIES */}
        {tab === 'inquiries' && (
          <div className="space-y-3">
            {inquiries.length === 0 ? (
              <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
                No contact inquiries submitted yet.
              </div>
            ) : (
              inquiries.map((inq) => (
                <div key={inq.id} className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-semibold text-slate-900">
                        {inq.subject}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        {inq.fullName} · {inq.phone} · {inq.email}
                      </p>
                    </div>
                    <span className="text-xs font-semibold capitalize text-[#0B3D91]">
                      {inq.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{inq.message}</p>
                  <div className="flex gap-2 pt-2">
                    {(['reviewed', 'resolved'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleInquiryStatus(inq.id, st)}
                        className="px-3 py-1 text-xs font-semibold border border-slate-300 rounded-md hover:bg-slate-50 capitalize"
                      >
                        Mark {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Service Edit Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {editingService.id ? 'Edit Service' : 'New Service'}
              </h3>
              <button type="button" onClick={() => setEditingService(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <input
                type="text"
                required
                placeholder="Service Title"
                value={editingService.title ?? ''}
                onChange={(e) => setEditingService({ ...editingService, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Category"
                  value={editingService.category ?? ''}
                  onChange={(e) => setEditingService({ ...editingService, category: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="number"
                  min={10}
                  max={180}
                  required
                  placeholder="Minutes"
                  value={editingService.durationMinutes ?? 30}
                  onChange={(e) =>
                    setEditingService({ ...editingService, durationMinutes: Number(e.target.value) })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 font-mono-tabular"
                />
                <input
                  type="text"
                  required
                  placeholder="Pricing label"
                  value={editingService.priceDisplay ?? ''}
                  onChange={(e) => setEditingService({ ...editingService, priceDisplay: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Short description"
                value={editingService.shortDescription ?? ''}
                onChange={(e) =>
                  setEditingService({ ...editingService, shortDescription: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <textarea
                rows={3}
                required
                placeholder="Full service description"
                value={editingService.description ?? ''}
                onChange={(e) => setEditingService({ ...editingService, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                placeholder="Documents required"
                value={editingService.documentsRequired ?? ''}
                onChange={(e) =>
                  setEditingService({ ...editingService, documentsRequired: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={editingService.isActive ?? true}
                  onChange={(e) =>
                    setEditingService({ ...editingService, isActive: e.target.checked })
                  }
                />
                Visible for online booking
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B]"
              >
                Save Service
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Edit Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStaff}
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {editingStaff.id ? 'Edit Desk / Officer' : 'Add Desk / Officer'}
              </h3>
              <button type="button" onClick={() => setEditingStaff(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <input
                type="text"
                required
                placeholder="Name or Desk Title"
                value={editingStaff.name ?? ''}
                onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                required
                placeholder="Role / Designation"
                value={editingStaff.title ?? ''}
                onChange={(e) => setEditingStaff({ ...editingStaff, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                required
                placeholder="Specialty"
                value={editingStaff.specialty ?? ''}
                onChange={(e) => setEditingStaff({ ...editingStaff, specialty: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <textarea
                rows={2}
                placeholder="Brief bio (optional)"
                value={editingStaff.bio ?? ''}
                onChange={(e) => setEditingStaff({ ...editingStaff, bio: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={editingStaff.isActive ?? true}
                  onChange={(e) => setEditingStaff({ ...editingStaff, isActive: e.target.checked })}
                />
                Available for booking assignments
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingStaff(null)} className="px-4 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Reschedule Modal */}
      {rescheduling && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdminReschedule}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              Reschedule {rescheduling.bookingCode}
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={reschedDate}
                  onChange={(e) => setReschedDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time (IST)</label>
                <input
                  type="time"
                  required
                  value={reschedTime}
                  onChange={(e) => setReschedTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono-tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRescheduling(null)} className="px-3 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg">
                Save New Slot
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
