'use client';

import { useRef, useState } from 'react';

export interface ExternalAdPresentationItem {
  id: string;
  advertiserName: string;
  title: string;
  body?: string | null;
  destinationUrl: string;
  imageUrl?: string | null;
  packageId?: string | null;
}

type CardProps = {
  ad: ExternalAdPresentationItem;
  variant: 'catalog' | 'carousel';
  onClick?: () => void;
};

export function ExternalAdCard({ ad, variant, onClick }: CardProps) {
  const isFeatured = ad.packageId === 'featured_profile';
  const label = variant === 'carousel' ? 'Firma zewnętrzna · Reklama' : (isFeatured ? 'Firma polecana · Reklama' : 'Firma sponsorowana · Reklama');
  const compact = variant === 'carousel';
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <article className={compact
      ? 'flex h-full min-h-[340px] w-[min(85vw,420px)] min-w-[min(85vw,420px)] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950'
      : 'flex flex-col gap-4 overflow-hidden rounded-2xl border border-amber-500/30 bg-zinc-950 p-4 sm:p-5 md:flex-row md:items-center md:gap-6 md:p-6'}>
      {ad.imageUrl && !imageFailed && (
        <div className={compact
          ? 'aspect-video w-full shrink-0 overflow-hidden bg-zinc-900'
          : 'aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-zinc-900 md:w-60'}>
          <img
            src={ad.imageUrl}
            alt={`Grafika reklamowa: ${ad.title}`}
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        </div>
      )}
      <div className={compact ? 'flex flex-1 flex-col space-y-3 p-5' : 'flex min-w-0 flex-1 flex-col items-start gap-2'}>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">{label}</p>
        <p className="text-xs font-semibold text-zinc-400">Reklamodawca: {ad.advertiserName}</p>
        <h2 className="text-lg font-bold text-white">{ad.title}</h2>
        {ad.body && <p className="text-sm text-zinc-400">{ad.body}</p>}
        <a
          href={ad.destinationUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={onClick}
          className={compact
            ? 'mt-auto inline-flex self-start rounded-xl border border-amber-500/40 px-4 py-2 text-sm font-bold text-amber-300 hover:bg-amber-500/10'
            : 'mt-2 inline-flex shrink-0 items-center justify-center rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-black transition-colors hover:bg-amber-400'}>
          {compact ? 'Odwiedź stronę →' : 'Odwiedź stronę firmy →'}
        </a>
      </div>
    </article>
  );
}

export function ExternalAdCarousel({ ads }: { ads: ExternalAdPresentationItem[] }) {
  const carouselRef = useRef<HTMLDivElement | null>(null);

  return (
    <section className="px-4 pb-12" aria-label="Karuzela sponsorowana — demonstracja">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Karuzela sponsorowana</p>
            <p className="mt-1 text-xs text-zinc-500">Przesuń, aby zobaczyć kolejne oferty.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-label="Poprzednie reklamy" onClick={() => carouselRef.current?.scrollBy({ left: -440, behavior: 'smooth' })} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition-colors hover:border-amber-400 hover:text-amber-300">←</button>
            <button type="button" aria-label="Następne reklamy" onClick={() => carouselRef.current?.scrollBy({ left: 440, behavior: 'smooth' })} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition-colors hover:border-amber-400 hover:text-amber-300">→</button>
          </div>
        </div>
        <div ref={carouselRef} tabIndex={0} role="region" aria-label="Oferty sponsorowane — przewijana karuzela" className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
          {ads.map((ad) => <ExternalAdCard key={ad.id} ad={ad} variant="carousel" />)}
        </div>
      </div>
    </section>
  );
}
