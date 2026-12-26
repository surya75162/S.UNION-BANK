import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
} from 'lucide-react';
import { BRANCH_INFO } from '../lib/branch-info.ts';
import type { BusinessHour, UnavailableDate } from '../types.ts';
import { BranchMap } from './BranchMap.tsx';

interface ContactSectionProps {
  hours: BusinessHour[];
  unavailableDates: UnavailableDate[];
}

function format12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function ContactSection({ hours, unavailableDates }: ContactSectionProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('General Banking Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(false);
    setSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit inquiry.');
      setSent(true);
      setFullName('');
      setPhone('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-20 md:py-24 bg-[#F8FAFC] border-t border-slate-200">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-[#0B3D91] mb-2">Visit &amp; Contact</p>
          <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-slate-900">
            Union Bank of India, Kittane Branch
          </h2>
          <p className="text-sm md:text-base text-slate-600 mt-3 leading-relaxed">
            Verified branch coordinates, direct phone access, official UVConn WhatsApp banking, and live banking hours in Indian Standard Time (IST).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Details + Interactive Map */}
          <div className="lg:col-span-7 space-y-6">
            <BranchMap />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-white p-6 rounded-xl border border-slate-200">
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0B3D91] shrink-0 mt-1" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Branch Address</p>
                    <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                      {BRANCH_INFO.addressLine1}
                      <br />
                      {BRANCH_INFO.addressLine2}
                    </p>
                    <p className="font-mono-tabular text-xs text-slate-500 mt-1">
                      IFSC: {BRANCH_INFO.ifsc}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 pt-2">
                  <Phone className="w-4 h-4 text-[#0B3D91] shrink-0 mt-1" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Branch Phone &amp; Helplines</p>
                    <a
                      href={BRANCH_INFO.phoneHref}
                      className="block text-sm font-mono-tabular text-[#0B3D91] hover:underline mt-0.5"
                    >
                      {BRANCH_INFO.phoneDisplay}
                    </a>
                    <p className="text-xs text-slate-500 mt-1">
                      Toll-Free: {BRANCH_INFO.tollFreePrimary} / {BRANCH_INFO.tollFreeSecondary}
                    </p>
                    <p className="text-xs text-slate-500">
                      Fraud Helpline: {BRANCH_INFO.fraudHelpline}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2">
                  <a
                    href={BRANCH_INFO.phoneHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call Branch
                  </a>
                  <a
                    href={BRANCH_INFO.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    UVConn WhatsApp
                  </a>
                  <a
                    href={BRANCH_INFO.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Directions
                  </a>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Clock className="w-4 h-4 text-[#0B3D91]" />
                  <p className="text-xs font-semibold text-slate-900">
                    Operating Hours ({BRANCH_INFO.timezoneLabel})
                  </p>
                </div>
                <ul className="space-y-2 text-xs">
                  {hours.map((h) => (
                    <li
                      key={h.dayOfWeek}
                      className="flex items-center justify-between gap-3 py-1 border-b border-slate-100 last:border-0"
                    >
                      <span className="text-slate-700 font-medium">{h.dayName}</span>
                      <span className="font-mono-tabular text-slate-600 text-right">
                        {h.isOpen
                          ? `${format12(h.openTime)} – ${format12(h.closeTime)}${
                              h.alternateSaturdayClosure ? '*' : ''
                            }`
                          : 'Closed'}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-slate-500 mt-2.5 leading-relaxed">
                  *Closed on 2nd and 4th Saturdays &amp; declared public holidays.
                </p>

                {unavailableDates.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                      Upcoming Scheduled Closures
                    </p>
                    <ul className="space-y-1 text-[11px] text-slate-600">
                      {unavailableDates.slice(0, 4).map((d) => (
                        <li key={d.id} className="flex justify-between gap-2">
                          <span className="font-mono-tabular shrink-0">{d.date}</span>
                          <span className="truncate text-right">{d.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Inquiry Form */}
          <div className="lg:col-span-5 bg-white p-6 md:p-8 rounded-xl border border-slate-200">
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Send a Branch Inquiry
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Have a documentation question before your visit? Send a message to the Kittane branch desk. Do not share account numbers, OTPs, or PINs.
            </p>

            {error && (
              <div className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8102E]" />
                <span>{error}</span>
              </div>
            )}

            {sent && (
              <div className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>
                  Your inquiry has been logged for the branch desk. For urgent assistance, call{' '}
                  <a href={BRANCH_INFO.phoneHref} className="underline font-semibold">
                    {BRANCH_INFO.phoneDisplay}
                  </a>
                  .
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="inq-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="inq-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="inq-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    id="inq-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>
                <div>
                  <label htmlFor="inq-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    id="inq-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="inq-subject" className="block text-xs font-semibold text-slate-700 mb-1">
                  Topic
                </label>
                <select
                  id="inq-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                >
                  <option>General Banking Inquiry</option>
                  <option>New Account &amp; KYC Checklist</option>
                  <option>Home / Vehicle / Education Loan</option>
                  <option>Agriculture / KCC / MSME Credit</option>
                  <option>Safe Deposit Locker Availability</option>
                  <option>NEFT / RTGS / Digital Banking</option>
                </select>
              </div>

              <div>
                <label htmlFor="inq-msg" className="block text-xs font-semibold text-slate-700 mb-1">
                  Message
                </label>
                <textarea
                  id="inq-msg"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can our branch desk help you?"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3D91]/30 focus:border-[#0B3D91]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full px-5 py-2.5 text-sm font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Sending…' : 'Send Inquiry'}
              </button>

              <p className="text-[11px] text-slate-500 text-center">
                Official bank portal:{' '}
                <a
                  href={BRANCH_INFO.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[#0B3D91] hover:underline"
                >
                  unionbankofindia.bank.in
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
