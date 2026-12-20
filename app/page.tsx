'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalAdCard } from '@/components/advertising/ExternalAdPresentation';

interface PublicAd {
  id: string;
  clientType?: string;
  advertiserName?: string | null;
  title: string;
  body: string | null;
  destinationUrl: string;
  imageUrl?: string | null;
}

export default function Home() {
  const [bannerAd, setBannerAd] = useState<PublicAd | null>(null);
  const [carouselAds, setCarouselAds] = useState<PublicAd[]>([]);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/advertising/public?slot=home_screen_banner')
      .then((response) => (response.ok ? response.json() : { ads: [] }))
      .then((data) => {
        if (!cancelled) {
          const firstAd = Array.isArray(data.ads) ? data.ads[0] : null;
          setBannerAd(firstAd && typeof firstAd.destinationUrl === 'string' ? firstAd : null);
          if (firstAd && typeof firstAd.id === 'string') {
            void fetch('/api/advertising/events', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ campaignId: firstAd.id, eventType: 'impression', placement: 'lumar_pages' }),
            }).catch(() => undefined);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setBannerAd(null);
      });

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/advertising/public?slot=sponsored_carousel')
      .then((response) => response.ok ? response.json() : { ads: [] })
      .then((data) => {
        const ads: PublicAd[] = Array.isArray(data.ads) ? data.ads : [];
        if (!cancelled) {
          setCarouselAds(ads);
          ads.forEach((ad) => void fetch('/api/advertising/events', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ campaignId: ad.id, eventType: 'impression', placement: 'lumar_pages' }),
          }).catch(() => undefined));
        }
      })
      .catch(() => { if (!cancelled) setCarouselAds([]); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">

      {/* HERO */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-20 text-center">
        <div className="max-w-2xl mx-auto space-y-8">

          <div className="inline-block bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-full">
            LUMAR · System rezerwacji dla salonów
          </div>

          <h1 className="text-4xl md:text-6xl font-black text-white leading-tight">
            Twój salon.<br />
            <span className="text-amber-400">Twoje rezerwacje.</span>
          </h1>

          <p className="text-lg text-zinc-400 max-w-lg mx-auto">
            Zarejestruj swój salon w 60 sekund. Dostaniesz własny link do rezerwacji dla klientów. Zero prowizji. Zero abonamentu na start.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
            <Link
              href="/admin"
              className="bg-amber-500 hover:bg-amber-400 text-black font-black py-4 px-8 rounded-xl text-lg transition-all duration-200 shadow-lg shadow-amber-500/20 hover:shadow-amber-400/30 hover:scale-105"
            >
              Zarejestruj Salon za darmo →
            </Link>
            <Link
              href="/admin"
              className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white font-bold py-4 px-8 rounded-xl text-lg transition-all duration-200"
            >
              Mam już konto — Zaloguj się
            </Link>
            <Link
              href="/salony"
              className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold py-4 px-8 rounded-xl text-lg transition-all duration-200"
            >
              🔍 Znajdź salon
            </Link>
          </div>
        </div>
      </main>

      {bannerAd && (
        <section className="px-4 pb-12" aria-label="Reklama sponsorowana">
          <div className="max-w-5xl mx-auto overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-r from-zinc-950 via-zinc-900 to-zinc-950 p-6 md:p-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              {bannerAd.imageUrl && <img src={bannerAd.imageUrl} alt="" className="max-h-40 w-full rounded-xl object-cover md:max-w-xs" />}
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">Reklama</p>
                <h2 className="text-xl md:text-2xl font-black text-white">{bannerAd.title}</h2>
                {bannerAd.body && <p className="text-sm text-zinc-400 max-w-2xl">{bannerAd.body}</p>}
              </div>
              <a
                href={bannerAd.destinationUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={() => void fetch('/api/advertising/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campaignId: bannerAd.id, eventType: 'click', placement: 'lumar_pages' }) })}
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-amber-500 px-6 py-3 font-bold text-black transition-colors hover:bg-amber-400"
              >
                Sprawdź ofertę →
              </a>
            </div>
          </div>
        </section>
      )}

      {carouselAds.length > 0 && (
        <section className="px-4 pb-12" aria-label="Treści sponsorowane">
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
              {carouselAds.map((ad) => (
                ad.clientType === 'firma_zewnetrzna' && ad.advertiserName ? (
                  <ExternalAdCard
                    key={ad.id}
                    ad={{ ...ad, advertiserName: ad.advertiserName }}
                    variant="carousel"
                    onClick={() => void fetch('/api/advertising/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campaignId: ad.id, eventType: 'click', placement: 'lumar_pages' }) })}
                  />
                ) : (
                  <article key={ad.id} className="w-[min(85vw,420px)] min-w-[min(85vw,420px)] shrink-0 snap-start overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
                    {ad.imageUrl && <img src={ad.imageUrl} alt="" className="h-40 w-full object-cover" />}
                    <div className="space-y-3 p-5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">Partner LUMAR · Reklama</p>
                      <h2 className="text-lg font-bold">{ad.title}</h2>
                      {ad.body && <p className="text-sm text-zinc-400">{ad.body}</p>}
                      <a href={ad.destinationUrl} target="_blank" rel="noopener noreferrer sponsored"
                        onClick={() => void fetch('/api/advertising/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campaignId: ad.id, eventType: 'click', placement: 'lumar_pages' }) })}
                        className="inline-flex rounded-xl border border-amber-500/40 px-4 py-2 text-sm font-bold text-amber-300 hover:bg-amber-500/10">
                        Odwiedź stronę →
                      </a>
                    </div>
                  </article>
                )
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FEATURES */}
      <section className="border-t border-zinc-900 py-16 px-4">
        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            { icon: '⚡', title: 'Szybka rejestracja', desc: 'Konto i panel gotowy w minutę. Dodajesz usługi, ceny i godziny — od razu możesz działać.' },
            { icon: '🔗', title: 'Twój własny link', desc: 'Każdy salon dostaje unikalny link. Wrzucasz go na Instagram, WhatsApp, stronę — klienci rezerwują sami.' },
            { icon: '📧', title: 'Powiadomienia email', desc: 'Ty i klient dostajecie email przy każdej rezerwacji i odwołaniu. Zero ręcznego potwierdzania.' },
          ].map((f) => (
            <div key={f.title} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-6 space-y-3">
              <div className="text-3xl">{f.icon}</div>
              <h3 className="text-lg font-bold text-amber-400">{f.title}</h3>
              <p className="text-zinc-400 text-sm leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-zinc-900 py-16 px-4 text-center">
        <div className="max-w-xl mx-auto space-y-6">
          <h2 className="text-3xl font-black text-white">Gotowy?</h2>
          <p className="text-zinc-400">Zarejestruj salon i zacznij przyjmować rezerwacje online już dziś.</p>
          <Link
            href="/admin"
            className="inline-block bg-amber-500 hover:bg-amber-400 text-black font-black py-4 px-10 rounded-xl text-lg transition-all duration-200 hover:scale-105"
          >
            Zacznij teraz — to nic nie kosztuje
          </Link>
        </div>
      </section>

      <footer className="border-t border-zinc-900 py-8 px-4">
        <div className="max-w-4xl mx-auto space-y-3 text-center">
          <p className="text-amber-400 font-black tracking-wider text-sm">LUMAR</p>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-zinc-500">
            <a href="/regulamin" className="hover:text-amber-400 transition-colors">Regulamin</a>
            <a href="/polityka-prywatnosci" className="hover:text-amber-400 transition-colors">Polityka prywatności</a>
            <a href="/kontakt" className="hover:text-amber-400 transition-colors">Kontakt</a>
            <a href="/salony" className="hover:text-amber-400 transition-colors">Katalog salonów</a>
          </div>
          <p className="text-xs text-zinc-700">© 2026 LUMAR · Wojciech Jarosz · wojciechjarosz41@gmail.com</p>
        </div>
      </footer>
    </div>
  );
}
