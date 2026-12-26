import { X } from 'lucide-react';
import { BRANCH_INFO } from '../lib/branch-info.ts';

interface LegalModalProps {
  mode: 'privacy' | 'terms' | null;
  onClose: () => void;
}

export function LegalModal({ mode, onClose }: LegalModalProps) {
  if (!mode) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-2xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {mode === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close legal dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto text-sm text-slate-600 leading-relaxed space-y-4">
          {mode === 'privacy' ? (
            <>
              <p>
                This appointment booking portal for <strong>{BRANCH_INFO.fullName}</strong> collects only the details required to schedule, confirm, reschedule, or respond to your banking consultation request: full name, phone number, email address, preferred service, date, time slot, and optional notes.
              </p>
              <p>
                <strong>Sensitive Banking Information Notice:</strong> Never submit account numbers, debit/credit card numbers, CVV, OTPs, UPI PINs, or passwords in appointment notes or contact messages. Branch officers will verify identity in person during your scheduled visit.
              </p>
              <p>
                <strong>Data Storage &amp; Access:</strong> Appointment records and inquiries are stored in a secured PostgreSQL database accessible only to authorized branch administrators signed in via Firebase Authentication. Customers may look up, reschedule, or cancel their own booking using both their unique booking ID and matching email or phone number.
              </p>
              <p>
                <strong>Google Maps Platform:</strong> This site integrates Google Maps features to display branch location and directions, subject to the{' '}
                <a
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0B3D91] underline underline-offset-2"
                >
                  Google Privacy Policy
                </a>
                .
              </p>
            </>
          ) : (
            <>
              <p>
                By booking an appointment through this portal for <strong>{BRANCH_INFO.fullName}</strong> (IFSC: {BRANCH_INFO.ifsc}), you understand that scheduled slots reserve consultation time with the branch desk during published RBI banking hours (IST / Asia/Kolkata).
              </p>
              <p>
                <strong>Rates, Fees &amp; Documentation:</strong> Exact interest rates, service charges, locker rentals, and loan eligibility criteria are governed exclusively by official Union Bank of India circulars at{' '}
                <a
                  href={BRANCH_INFO.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0B3D91] underline underline-offset-2"
                >
                  unionbankofindia.bank.in
                </a>
                . Please bring original identity/address documents for KYC-linked requests.
              </p>
              <p>
                <strong>Cancellations &amp; Holidays:</strong> Appointments falling on newly declared RBI/state bank holidays may be rescheduled by branch administration. You may cancel or reschedule your slot online prior to your visit.
              </p>
              <p>
                <strong>Google Maps Terms:</strong> Embedded maps and location directions are subject to the{' '}
                <a
                  href="https://maps.google.com/help/terms_maps/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0B3D91] underline underline-offset-2"
                >
                  Google Maps End User Additional Terms of Service
                </a>
                .
              </p>
            </>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
