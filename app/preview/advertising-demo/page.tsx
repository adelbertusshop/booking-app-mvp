import { notFound } from 'next/navigation';
import { ExternalAdCard, ExternalAdCarousel, type ExternalAdPresentationItem } from '@/components/advertising/ExternalAdPresentation';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'LUMAR · Demonstracja reklam zewnętrznych',
  robots: { index: false, follow: false },
};

const demoAds: ExternalAdPresentationItem[] = [
  {
    id: 'demo-adelbertus',
    advertiserName: 'Testowa Firma LUMAR',
    title: 'Adelbertus',
    body: 'Przykładowa prezentacja marki i jej oferty w katalogu LUMAR.',
    destinationUrl: 'https://www.adelbertusshop.com/',
    imageUrl: '/demo-advertising-creative.svg',
    packageId: 'listing_highlight',
  },
  {
    id: 'demo-second-brand',
    advertiserName: 'Przykładowa Marka',
    title: 'Druga przykładowa oferta',
    body: 'Druga karta służy wyłącznie do sprawdzenia przewijania i zachowania odstępów.',
    destinationUrl: 'https://example.com/',
    packageId: 'listing_highlight',
  },
];

export default function AdvertisingPreviewDemoPage() {
  // This route must never be rendered in local, production, or other environments.
  if (process.env.VERCEL_ENV !== 'preview') notFound();

  return (
    <main className="min-h-screen bg-black text-white">
      <header className="border-b border-zinc-900 px-4 py-6">
        <div className="mx-auto max-w-5xl">
          <p className="text-xl font-black tracking-wider text-amber-400">LUMAR</p>
          <p className="mt-1 text-xs text-zinc-500">Podgląd demonstracyjny · Preview danych</p>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <section className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Test publicznej prezentacji</p>
          <h1 className="text-3xl font-black md:text-4xl">Reklama firmy zewnętrznej</h1>
          <p className="max-w-3xl text-sm text-zinc-400">
            Przykładowe dane kampanii — bez połączenia z bazą, bez zapisu i bez naliczania wyświetleń.
          </p>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
            <p className="font-bold">TRYB DEMO</p>
            <p className="mt-1 text-amber-100/80">
              „Testowa Firma LUMAR” to fikcyjna nazwa testowa. Ten podgląd nie publikuje ani nie zmienia kampanii Adelbertus w LUMAR.
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">1. Katalog salonów · listing_highlight</p>
          </div>
          <ExternalAdCard ad={demoAds[0]} variant="catalog" />
        </section>

        <section className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">2. Karuzela sponsorowana</p>
          </div>
          <ExternalAdCarousel ads={demoAds} />
        </section>

        <section className="grid gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 md:grid-cols-2">
          <div>
            <h2 className="font-bold text-amber-400">Co sprawdzamy</h2>
            <p className="mt-2 text-sm text-zinc-400">Nazwa reklamodawcy jest widoczna oddzielnie od tytułu reklamy. Karty mają wspólny komponent prezentacji z katalogiem i karuzelą.</p>
          </div>
          <div>
            <h2 className="font-bold text-amber-400">Granica bezpieczeństwa</h2>
            <p className="mt-2 text-sm text-zinc-400">Strona korzysta wyłącznie z danych zapisanych w kodzie. Nie wywołuje API LUMAR, nie zapisuje danych i nie wysyła zdarzeń reklamowych. Dostępna wyłącznie w środowisku Vercel Preview.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
