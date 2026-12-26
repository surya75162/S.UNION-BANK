import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  Menu,
  MessageSquare,
  Phone,
  Shield,
  Star,
  X,
} from 'lucide-react';
import { BRANCH_INFO, BRANCH_MEDIA } from './lib/branch-info.ts';
import type {
  BusinessHour,
  ServiceItem,
  StaffMember,
  UnavailableDate,
} from './types.ts';
import { SafeImage } from './components/SafeImage.tsx';
import { GalleryLightbox } from './components/GalleryLightbox.tsx';
import { ContactSection } from './components/ContactSection.tsx';
import { BookingWizard } from './components/BookingWizard.tsx';
import { ManageBookingModal } from './components/ManageBookingModal.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { LegalModal } from './components/LegalModal.tsx';

export default function App() {
  const [view, setView] = useState<'public' | 'admin'>('public');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [hours, setHours] = useState<BusinessHour[]>([]);
  const [unavailableDates, setUnavailableDates] = useState<UnavailableDate[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [activeCategory, setActiveCategory] = useState('All');

  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingServiceId, setBookingServiceId] = useState<number | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageInitial, setManageInitial] = useState<{ code?: string; contact?: string }>({});
  const [legalMode, setLegalMode] = useState<'privacy' | 'terms' | null>(null);

  // Google Maps Platform Auto-Provisioned Demo Key Quota Banner
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const loadPublicData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [sRes, stRes, hRes] = await Promise.all([
        fetch('/api/services'),
        fetch('/api/staff'),
        fetch('/api/hours'),
      ]);
      if (sRes.ok) {
        const sd = await sRes.json();
        setServices(sd.services ?? []);
      }
      if (stRes.ok) {
        const std = await stRes.json();
        setStaff(std.staff ?? []);
      }
      if (hRes.ok) {
        const hd = await hRes.json();
        setHours(hd.hours ?? []);
        setUnavailableDates(hd.unavailableDates ?? []);
      }
    } catch (err) {
      console.error('Failed to load branch data:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(services.map((s) => s.category)));
    return ['All', ...unique];
  }, [services]);

  const filteredServices = useMemo(() => {
    if (activeCategory === 'All') return services;
    return services.filter((s) => s.category === activeCategory);
  }, [services, activeCategory]);

  const openBooking = (serviceId: number | null = null) => {
    setBookingServiceId(serviceId);
    setBookingOpen(true);
    setMobileMenuOpen(false);
  };

  const openManage = (code?: string, contact?: string) => {
    setManageInitial({ code, contact });
    setManageOpen(true);
    setMobileMenuOpen(false);
  };

  if (view === 'admin') {
    return (
      <AdminDashboard
        onExit={() => setView('public')}
        onPublicDataChanged={loadPublicData}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Non-intrusive Google Maps quota banner (only appears if quota is reached) */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#0B3D91] whitespace-nowrap shrink-0"
          >
            Union Bank
          </a>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#services"
              className="hover:text-[#0B3D91] transition-colors whitespace-nowrap shrink-0"
            >
              Services
            </a>
            <a
              href="#about"
              className="hover:text-[#0B3D91] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#gallery"
              className="hover:text-[#0B3D91] transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#contact"
              className="hover:text-[#0B3D91] transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
            <button
              type="button"
              onClick={() => openManage()}
              className="hover:text-[#0B3D91] transition-colors whitespace-nowrap shrink-0"
            >
              Manage
            </button>
          </nav>

          {/* Zone 3: 1 primary action (mobile menu button replaces on small screens) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openBooking(null)}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors whitespace-nowrap shrink-0"
            >
              Book Appointment
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-3 text-sm font-medium text-slate-700">
            <a href="#services" onClick={() => setMobileMenuOpen(false)} className="block py-1">
              Services
            </a>
            <a href="#about" onClick={() => setMobileMenuOpen(false)} className="block py-1">
              About
            </a>
            <a href="#gallery" onClick={() => setMobileMenuOpen(false)} className="block py-1">
              Gallery
            </a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="block py-1">
              Contact
            </a>
            <button type="button" onClick={() => openManage()} className="block py-1 text-left w-full">
              Manage Booking
            </button>
            <button
              type="button"
              onClick={() => openBooking(null)}
              className="w-full mt-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg"
            >
              Book Appointment
            </button>
          </div>
        )}
      </header>

      <main id="top">
        {/* HERO SECTION — Balanced 2-Column Split */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 lg:px-8 pt-12 pb-10 lg:pt-16 lg:pb-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold text-[#C8102E] mb-4">
                  Kittane Branch · Hassan, Karnataka 573212
                </p>
                <h1
                  className="font-display font-semibold tracking-tight text-slate-900 leading-[1.08]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Structured in-branch banking, scheduled around your day
                </h1>
                <p className="text-base text-slate-600 mt-5 leading-relaxed max-w-xl">
                  Reserve a confirmed consultation slot at Union Bank of India, Kittane Branch for accounts, KYC updates, retail and agricultural loans, remittances, or safe deposit locker inquiries.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => openBooking(null)}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors whitespace-nowrap shrink-0"
                  >
                    Book Appointment
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#services"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Explore Services
                  </a>
                </div>

                <p className="text-xs text-slate-500 mt-6">
                  Verified RBI Payment Rails: NEFT · RTGS · IMPS · UPI
                </p>
              </div>

              <div className="lg:col-span-6">
                <div className="h-[300px] sm:h-[380px] lg:h-full w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                  <SafeImage
                    src={BRANCH_MEDIA.heroAtrium}
                    alt="Union Bank of India Kittane Branch consultation lobby illustration"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Full-Width Verified Branch Facts Strip */}
            <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-slate-500">Branch IFSC Code</p>
                <p className="font-mono-tabular text-base font-semibold text-[#0B3D91] mt-1">
                  {BRANCH_INFO.ifsc}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Banking Hours (IST)</p>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  Mon–Fri · 10:00 AM – 4:00 PM
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Direct Branch Phone</p>
                <a
                  href={BRANCH_INFO.phoneHref}
                  className="font-mono-tabular text-sm font-semibold text-slate-900 hover:text-[#0B3D91] mt-1 inline-block"
                >
                  {BRANCH_INFO.phoneDisplay}
                </a>
              </div>
              <div>
                <p className="text-xs text-slate-500">Official WhatsApp (UVConn)</p>
                <a
                  href={BRANCH_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono-tabular text-sm font-semibold text-slate-900 hover:text-[#0B3D91] mt-1 inline-block"
                >
                  {BRANCH_INFO.whatsappDisplay}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* SERVICES CATALOG */}
        <section id="services" className="py-20 md:py-24 bg-[#F8FAFC]">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-[#0B3D91] mb-2">Branch Services</p>
                <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-slate-900">
                  Services available for online scheduling
                </h2>
                <p className="text-sm md:text-base text-slate-600 mt-3 leading-relaxed">
                  Exact tariff charges and interest rates follow official Union Bank of India circulars. Select any service below to reserve a dedicated time slot.
                </p>
              </div>

              {/* Interactive Category Filter Controls */}
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeCategory === cat
                        ? 'bg-white text-[#0B3D91] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {loadingData ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {filteredServices.map((svc, idx) => (
                  <article
                    key={svc.id}
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col hover:border-[#0B3D91]/40 transition-colors"
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden border-b border-slate-100">
                      <SafeImage
                        src={svc.imageUrl || BRANCH_MEDIA.consultationLounge}
                        alt={svc.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-500">
                          <span>{String(idx + 1).padStart(2, '0')}. {svc.category}</span>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span className="font-mono-tabular">{svc.durationMinutes} min</span>
                        </p>
                        <h3 className="font-display text-base font-semibold text-slate-900 mt-1.5 leading-snug">
                          {svc.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                          {svc.shortDescription}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">
                          {svc.priceDisplay}
                        </span>
                        <button
                          type="button"
                          onClick={() => openBooking(svc.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B3D91] bg-[#0B3D91]/[0.07] rounded-lg hover:bg-[#0B3D91] hover:text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          Book Now
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ABOUT & BRANCH DESKS */}
        <section id="about" className="py-20 md:py-24 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-medium text-[#0B3D91]">About This Branch</p>
                <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-slate-900">
                  Trusted public-sector banking serving Kittane and Hassan taluk
                </h2>
                <p className="text-sm md:text-base text-slate-600 leading-relaxed">
                  Located on Main Road, Kittane (PIN 573212), this Union Bank of India branch connects local households, agricultural borrowers, pensioners, and small businesses with full-service retail banking and national payment networks.
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Booking ahead ensures the right counter desk prepares your checklist before you travel, reduces lobby wait times, and enforces real-time slot protection against double bookings and bank holidays.
                </p>

                <div className="pt-4 space-y-3 text-sm">
                  <div className="flex items-start gap-3">
                    <Shield className="w-4 h-4 text-[#0B3D91] shrink-0 mt-1" />
                    <div>
                      <p className="font-semibold text-slate-900">RBI-Aligned Operating Calendar</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        2nd &amp; 4th Saturday closures and Karnataka bank holidays are automatically respected.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Clock className="w-4 h-4 text-[#0B3D91] shrink-0 mt-1" />
                    <div>
                      <p className="font-semibold text-slate-900">Duration-Aware Time Slots</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Appointments allocate 20 to 45 minutes depending on service complexity.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar className="w-4 h-4 text-[#0B3D91] shrink-0 mt-1" />
                    <div>
                      <p className="font-semibold text-slate-900">Self-Service Rescheduling</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Look up, reschedule, or cancel anytime with your unique booking ID and contact info.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div className="rounded-2xl overflow-hidden border border-slate-200 aspect-[16/9] bg-slate-100">
                  <SafeImage
                    src={BRANCH_MEDIA.hassanHeritage}
                    alt="Hassan district coffee estates and rural landscape"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {staff.map((desk) => (
                    <div
                      key={desk.id}
                      className="p-5 rounded-xl border border-slate-200 bg-[#F8FAFC]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#0B3D91] text-white font-display font-semibold text-xs flex items-center justify-center shrink-0">
                          {desk.avatarInitials}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
                            {desk.name}
                          </h3>
                          <p className="text-xs text-[#0B3D91] truncate">{desk.title}</p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                        {desk.bio || desk.specialty}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* GALLERY */}
        <GalleryLightbox />

        {/* VERIFIED GOOGLE MAPS LISTING & FEEDBACK INVITE (No fake reviews) */}
        <section className="py-16 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-8 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0B3D91] mb-2">
                  <Star className="w-3.5 h-3.5" />
                  Verified Google Maps Listing
                </div>
                <h2 className="font-display text-2xl font-semibold text-slate-900">
                  Visited the Kittane Branch recently?
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  To keep branch information authentic, this portal does not display unverified or placeholder testimonials. Read live community feedback or share your experience directly on the official Google Maps listing.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <a
                  href={BRANCH_INFO.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors whitespace-nowrap"
                >
                  Open on Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={BRANCH_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message UVConn
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* CONTACT & INTERACTIVE MAP */}
        <ContactSection hours={hours} unavailableDates={unavailableDates} />
      </main>

      {/* QUIET FOOTER */}
      <footer className="bg-slate-900 text-slate-300 py-12 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-slate-800">
            <div className="md:col-span-2 space-y-3">
              <div className="flex items-center gap-2 text-white font-display font-bold text-lg">
                <Building2 className="w-5 h-5 text-blue-400" />
                Union Bank of India – Kittane Branch
              </div>
              <p className="text-sm text-slate-400 max-w-md leading-relaxed">
                {BRANCH_INFO.fullAddress}. Verified IFSC Code:{' '}
                <span className="font-mono-tabular text-slate-200">{BRANCH_INFO.ifsc}</span>.
              </p>
              <div className="flex flex-wrap gap-4 text-xs text-slate-400 pt-1">
                <a href={BRANCH_INFO.phoneHref} className="hover:text-white inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {BRANCH_INFO.phoneDisplay}
                </a>
                <a
                  href={BRANCH_INFO.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white inline-flex items-center gap-1"
                >
                  unionbankofindia.bank.in <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-white mb-3">Quick Links</p>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <a href="#services" className="hover:text-white">
                    Banking Services
                  </a>
                </li>
                <li>
                  <button type="button" onClick={() => openBooking(null)} className="hover:text-white">
                    Book Appointment
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => openManage()} className="hover:text-white">
                    Manage / Cancel Booking
                  </button>
                </li>
                <li>
                  <a href="#contact" className="hover:text-white">
                    Directions &amp; Hours
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-white mb-3">Branch &amp; Legal</p>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button type="button" onClick={() => setView('admin')} className="hover:text-white">
                    Admin Dashboard
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalMode('privacy')} className="hover:text-white">
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalMode('terms')} className="hover:text-white">
                    Terms of Use
                  </button>
                </li>
                <li>
                  <a
                    href="https://maps.app.goo.gl/2ExZapHHCjfZ7owF8"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white"
                  >
                    Google Maps Listing
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p>
              Official Customer Care: {BRANCH_INFO.tollFreePrimary} / {BRANCH_INFO.tollFreeSecondary} · Fraud Helpline: {BRANCH_INFO.fraudHelpline}
            </p>
            <p>Cyber Crime Helpline: {BRANCH_INFO.cyberCrimeHelpline}</p>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <BookingWizard
        isOpen={bookingOpen}
        onClose={() => setBookingOpen(false)}
        services={services}
        staff={staff}
        hours={hours}
        unavailableDates={unavailableDates}
        initialServiceId={bookingServiceId}
        onOpenManage={openManage}
      />

      <ManageBookingModal
        isOpen={manageOpen}
        onClose={() => setManageOpen(false)}
        initialCode={manageInitial.code}
        initialContact={manageInitial.contact}
      />

      <LegalModal mode={legalMode} onClose={() => setLegalMode(null)} />
    </div>
  );
}
