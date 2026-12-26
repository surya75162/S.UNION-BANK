import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { GALLERY_ITEMS } from '../lib/branch-info.ts';
import { SafeImage } from './SafeImage.tsx';

export function GalleryLightbox() {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
      if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev === null ? null : (prev + 1) % GALLERY_ITEMS.length));
      }
      if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + GALLERY_ITEMS.length) % GALLERY_ITEMS.length,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex]);

  const current = activeIndex !== null ? GALLERY_ITEMS[activeIndex] : null;

  return (
    <section id="gallery" className="py-20 md:py-24 bg-white border-t border-slate-200">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-[#0B3D91] mb-2">Branch Environment</p>
          <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-slate-900">
            Spaces designed for calm, focused banking
          </h2>
          <p className="text-sm md:text-base text-slate-600 mt-3 leading-relaxed">
            Illustrative visuals representing our consultation, loan advisory, digital banking, and safe deposit locker workflows. Visit the{' '}
            <a
              href="https://maps.app.goo.gl/2ExZapHHCjfZ7owF8"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0B3D91] underline underline-offset-4 hover:text-[#082D6B]"
            >
              Google Maps listing
            </a>{' '}
            for verified branch location photos.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {GALLERY_ITEMS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className="group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B3D91] rounded-xl"
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <SafeImage
                  src={item.src}
                  alt={item.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="mt-3">
                <p className="text-xs text-slate-500">
                  <span>{item.category}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span>Illustrative View</span>
                </p>
                <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5 group-hover:text-[#0B3D91] transition-colors">
                  {item.title}
                </h3>
              </div>
            </button>
          ))}
        </div>
      </div>

      {current && activeIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          onClick={() => setActiveIndex(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-xl overflow-hidden border border-slate-700/30 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">
                  {current.category} · {activeIndex + 1} of {GALLERY_ITEMS.length}
                </p>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {current.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                aria-label="Close image preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-slate-950 aspect-[16/10] flex items-center justify-center">
              <SafeImage
                src={current.src}
                alt={current.title}
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((activeIndex - 1 + GALLERY_ITEMS.length) % GALLERY_ITEMS.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-white/90 text-slate-900 hover:bg-white shadow-md transition-colors"
                aria-label="Previous image"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveIndex((activeIndex + 1) % GALLERY_ITEMS.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-white/90 text-slate-900 hover:bg-white shadow-md transition-colors"
                aria-label="Next image"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3.5 text-sm text-slate-600 bg-slate-50 border-t border-slate-200">
              {current.caption}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
