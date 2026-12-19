'use client';

import { useEffect, useRef, useState } from 'react';

export interface SponsoredAd {
  id: string;
  title: string;
  body: string | null;
  destinationUrl: string;
  imageUrl?: string | null;
}

interface SponsoredCarouselProps {
  ads: SponsoredAd[];
}

export default function SponsoredCarousel({ ads }: SponsoredCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollBackward, setCanScrollBackward] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const updateControls = () => {
      const maxScroll = track.scrollWidth - track.clientWidth;
      setCanScrollBackward(track.scrollLeft > 4);
      setCanScrollForward(maxScroll - track.scrollLeft > 4);
    };

    updateControls();
    track.addEventListener('scroll', updateControls, { passive: true });
    window.addEventListener('resize', updateControls);

    return () => {
      track.removeEventListener('scroll', updateControls);
      window.removeEventListener('resize', updateControls);
    };
  }, [ads.length]);

  function move(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({
      left: direction * Math.max(track.clientWidth * 0.85, 280),
      behavior: 'smooth',
    });
  }

  if (ads.length === 0) return null;

  return (
    <section className="px-4 pb-12" aria-label="Treści sponsorowane">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">
              Polecane · Reklama
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Oferty partnerów LUMAR
            </p>
          </div>
          {ads.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => move(-1)}
                disabled={!canScrollBackward}
                aria-label="Poprzednie reklamy"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-white transition hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <span aria-hidden="true">←</span>
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                disabled={!canScrollForward}
                aria-label="Następne reklamy"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-white transition hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </div>

        <div
          ref={trackRef}
          role="region"
          aria-roledescription="karuzela"
          aria-label="Reklamy sponsorowane"
          tabIndex={0}
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          {ads.map((ad) => (
            <article
              key={ad.id}
              className="w-[86%] shrink-0 snap-start overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 sm:w-[48%] lg:w-[32%]"
            >
              {ad.imageUrl && (
                <img src={ad.imageUrl} alt="" className="h-40 w-full object-cover" />
              )}
              <div className="space-y-3 p-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">
                  Reklama partnera
                </p>
                <h2 className="text-lg font-bold text-white">{ad.title}</h2>
                {ad.body && <p className="text-sm text-zinc-400">{ad.body}</p>}
                <a
                  href={ad.destinationUrl}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  onClick={() => void fetch('/api/advertising/events', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      campaignId: ad.id,
                      eventType: 'click',
                      placement: 'lumar_pages',
                    }),
                  })}
                  className="inline-flex rounded-xl border border-amber-500/40 px-4 py-2 text-sm font-bold text-amber-300 hover:bg-amber-500/10"
                >
                  Zobacz ofertę →
                </a>
              </div>
            </article>
          ))}
        </div>
        <p className="mt-2 text-right text-xs text-zinc-600">
          {ads.length} {ads.length === 1 ? 'oferta sponsorowana' : 'oferty sponsorowane'}
        </p>
      </div>
    </section>
  );
}
