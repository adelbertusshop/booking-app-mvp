'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import {
  ADVERTISING_CLIENT_TYPES,
  ADVERTISING_DURATIONS,
  ADVERTISING_PACKAGES,
  type AdvertisingClientType,
  type AdvertisingDurationDays,
  type AdvertisingPlacement,
  formatNetPrice,
} from '@/lib/advertising/catalog';

type PlacementFilter = 'all' | AdvertisingPlacement;
type SalonLookupStatus = 'loading' | 'found' | 'missing' | 'signed_out' | 'error' | 'not_applicable';

export default function ReklamyPage() {
  const [clientType, setClientType] = useState<AdvertisingClientType>('salon_w_aplikacji');
  const [duration, setDuration] = useState<AdvertisingDurationDays>(30);
  const [placement, setPlacement] = useState<PlacementFilter>('all');
  const [selectedPackage, setSelectedPackage] = useState<string>('listing_highlight');
  const [adTitle, setAdTitle] = useState('');
  const [advertiserName, setAdvertiserName] = useState('');
  const [adDescription, setAdDescription] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [selectedCreative, setSelectedCreative] = useState<File | null>(null);
  const [selectedCreativePreviewUrl, setSelectedCreativePreviewUrl] = useState<string | null>(null);
  const [imageUploadLoading, setImageUploadLoading] = useState(false);
  const [imageUploadMessage, setImageUploadMessage] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [salonLookupStatus, setSalonLookupStatus] = useState<SalonLookupStatus>('loading');
  const [linkedSalonName, setLinkedSalonName] = useState('');
  const checkoutIdempotencyKey = useRef<string | null>(null);
  const testCheckoutEnabled = process.env.NEXT_PUBLIC_ADVERTISING_TEST_CHECKOUT === 'true';

  const packages = useMemo(
    () => ADVERTISING_PACKAGES.filter((item) => placement === 'all' || item.placement === placement),
    [placement],
  );
  const selected = ADVERTISING_PACKAGES.find((item) => item.id === selectedPackage);
  const selectedPrice = selected?.pricesNetPln[clientType][duration];
  const selectedDisplayName = selected?.id === 'featured_profile' && clientType === 'firma_zewnetrzna'
    ? 'Wyróżniona karta firmy + oznaczenie „Polecana”'
    : selected?.name;
  const requiresImage = selected ? ['in_app_banner', 'home_screen_banner', 'sponsored_carousel'].includes(selected.id) : false;
  const imagePreviewUrl = imagePath
    ? supabase.storage.from('lumar-advertising').getPublicUrl(imagePath).data.publicUrl
    : '';

  useEffect(() => {
    if (!selectedCreativePreviewUrl) return;
    return () => URL.revokeObjectURL(selectedCreativePreviewUrl);
  }, [selectedCreativePreviewUrl]);

  async function selectCreative(file: File | null) {
    setImageUploadMessage('');
    setSelectedCreative(null);
    setSelectedCreativePreviewUrl(null);
    checkoutIdempotencyKey.current = null;
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageUploadMessage('Wybierz plik JPG, PNG lub WEBP.');
      return;
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      setImageUploadMessage('Grafika może mieć maksymalnie 5 MB.');
      return;
    }
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      setImageUploadMessage('Nie można odczytać grafiki. Wybierz prawidłowy plik JPG, PNG lub WEBP.');
      return;
    }
    const { width, height } = bitmap;
    bitmap.close();
    if (width < 600 || height < 338) {
      setImageUploadMessage(`Grafika jest za mała (${width} × ${height} px). Minimum to 600 × 338 px.`);
      return;
    }
    if (width > 8000 || height > 8000 || width * height > 40_000_000) {
      setImageUploadMessage('Grafika ma zbyt duże wymiary. Maksymalnie 8000 × 8000 px i 40 megapikseli.');
      return;
    }
    setSelectedCreative(file);
    setSelectedCreativePreviewUrl(URL.createObjectURL(file));
    setImageUploadMessage(`Podgląd gotowy: ${width} × ${height} px. Sprawdź kadr 16:9 i wybierz „Prześlij grafikę”.`);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_return') === '1') {
      setPaymentNotice('Wróciłeś z testowej sesji Stripe. Płatność potwierdza wyłącznie webhook — odświeżenie tej strony nie oznacza, że zamówienie zostało opłacone.');
    } else if (params.get('payment_cancelled') === '1') {
      setPaymentNotice('Płatność została anulowana. Zamówienie nie uruchamia emisji reklamy.');
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadLinkedSalon() {
      if (clientType !== 'salon_w_aplikacji') {
        setSalonLookupStatus('not_applicable');
        setLinkedSalonName('');
        return;
      }

      setSalonLookupStatus('loading');
      setLinkedSalonName('');

      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (!active) return;

        if (sessionError) {
          setSalonLookupStatus('error');
          return;
        }

        if (!session?.user) {
          setSalonLookupStatus('signed_out');
          return;
        }

        const { data: salon, error: salonError } = await supabase
          .from('salons')
          .select('salon_name')
          .eq('user_id', session.user.id)
          .maybeSingle();

        if (!active) return;

        if (salonError) {
          console.error('LUMAR advertising salon lookup failed:', salonError);
          setSalonLookupStatus('error');
          return;
        }

        if (!salon?.salon_name) {
          setSalonLookupStatus('missing');
          return;
        }

        setLinkedSalonName(salon.salon_name);
        setSalonLookupStatus('found');
      } catch (error) {
        console.error('LUMAR advertising salon lookup failed:', error);
        if (active) setSalonLookupStatus('error');
      }
    }

    void loadLinkedSalon();
    return () => {
      active = false;
    };
  }, [clientType]);

  async function uploadCreative(file: File | null) {
    setImageUploadMessage('');
    checkoutIdempotencyKey.current = null;
    if (!file) return;
    setImageUploadLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Zaloguj się, aby przesłać grafikę.');
      const form = new FormData();
      form.append('file', file);
      const response = await fetch('/api/advertising/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token },
        body: form,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Nie udało się przesłać grafiki.');
      if (typeof result.imagePath !== 'string') throw new Error('Serwer nie zwrócił ścieżki grafiki.');
      setImagePath(result.imagePath);
      setSelectedCreative(null);
      setSelectedCreativePreviewUrl(null);
      setImageUploadMessage('Grafika przesłana i gotowa do zamówienia.');
    } catch (error) {
      setImageUploadMessage(error instanceof Error ? error.message : 'Błąd przesyłania grafiki.');
    } finally {
      setImageUploadLoading(false);
    }
  }

  async function startTestCheckout() {
    setCheckoutMessage('');
    if (!testCheckoutEnabled) return;
    if (!selected) return;
    setCheckoutLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Zaloguj się do LUMAR, aby zamówić reklamę.');

      let salonId: string | null = null;
      if (clientType === 'salon_w_aplikacji') {
        const { data: salon, error: salonError } = await supabase
          .from('salons')
          .select('id')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (salonError) throw new Error('Nie udało się pobrać salonu przypisanego do konta.');
        if (!salon?.id) throw new Error('Na tym koncie nie znaleziono salonu.');
        salonId = salon.id;
      }

      const response = await fetch('/api/advertising/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.access_token,
          'Idempotency-Key': checkoutIdempotencyKey.current ?? (checkoutIdempotencyKey.current = crypto.randomUUID()),
        },
        body: JSON.stringify({
          packageId: selected.id,
          clientType,
          durationDays: duration,
          salonId,
          advertiserName: clientType === 'firma_zewnetrzna' ? advertiserName.trim() : null,
          title: adTitle,
          description: adDescription,
          destinationUrl,
          imagePath,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Nie udało się rozpocząć płatności testowej.');
      if (typeof result.checkoutUrl !== 'string') throw new Error('Stripe nie zwrócił adresu płatności.');
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setCheckoutMessage(error instanceof Error ? error.message : 'Wystąpił nieoczekiwany błąd.');
      setCheckoutLoading(false);
    }
  }

  function choosePlacement(next: PlacementFilter) {
    setPlacement(next);
    if (next !== 'all') {
      const firstMatch = ADVERTISING_PACKAGES.find((item) => item.placement === next);
      if (firstMatch) setSelectedPackage(firstMatch.id);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <header className="border-b border-zinc-800 px-4 py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Link href="/" className="text-xl font-black tracking-widest text-amber-400">LUMAR</Link>
          <nav className="flex items-center gap-4">
            <Link href="/reklamy/zamowienia" className="text-sm text-zinc-300 transition hover:text-amber-300">Moje zamówienia</Link>
            <Link href="/salony" className="text-sm text-zinc-300 transition hover:text-amber-300">Lista salonów</Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <p className="text-sm font-semibold uppercase tracking-[0.22em] text-amber-400">Reklama w LUMAR</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-black leading-tight sm:text-5xl">
          Wybierz sposób, w jaki klienci zobaczą Twoją firmę.
        </h1>
        {paymentNotice && <p role="status" className="mt-6 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">{paymentNotice}</p>}
        <p className="mt-4 max-w-2xl text-base leading-7 text-zinc-300">
          Wybierz pakiet, typ klienta i czas emisji. Ceny katalogowe są podane netto w PLN. Dostępna będzie wyłącznie płatność testowa Stripe w środowisku Preview; płatności produkcyjne pozostają wyłączone.
        </p>

        <div className="mt-8 grid gap-5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 sm:grid-cols-2">
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-zinc-200">Kto zamawia reklamę?</legend>
            <div className="grid gap-2">
              {ADVERTISING_CLIENT_TYPES.map((client) => (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setClientType(client.id)}
                  aria-pressed={clientType === client.id}
                  className={`rounded-xl border p-3 text-left transition ${clientType === client.id ? 'border-amber-400 bg-amber-400/10' : 'border-zinc-700 bg-zinc-950 hover:border-zinc-500'}`}
                >
                  <span className="block font-semibold">{client.label}</span>
                  <span className="mt-1 block text-sm leading-5 text-zinc-400">{client.description}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-zinc-200">Czas emisji</legend>
            <div className="grid grid-cols-3 gap-2">
              {ADVERTISING_DURATIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDuration(days)}
                  aria-pressed={duration === days}
                  className={`rounded-xl border px-2 py-4 text-center transition ${duration === days ? 'border-amber-400 bg-amber-400/10 text-amber-200' : 'border-zinc-700 bg-zinc-950 hover:border-zinc-500'}`}
                >
                  <span className="block text-xl font-bold">{days}</span>
                  <span className="text-sm text-zinc-400">dni</span>
                </button>
              ))}
            </div>
            <label htmlFor="placement" className="mb-2 mt-6 block text-sm font-semibold text-zinc-200">Miejsce emisji</label>
            <select
              id="placement"
              value={placement}
              onChange={(event) => choosePlacement(event.target.value as PlacementFilter)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-white outline-none focus:border-amber-400"
            >
              <option value="all">Wszystkie pakiety</option>
              <option value="salon_catalog">Lista salonów / firm</option>
              <option value="lumar_pages">Banery i treści w aplikacji</option>
            </select>
          </fieldset>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {packages.map((item) => {
            const price = item.pricesNetPln[clientType][duration];
            const isSelected = selectedPackage === item.id;
            const isExternalFeatured = item.id === 'featured_profile' && clientType === 'firma_zewnetrzna';
            const displayName = isExternalFeatured ? 'Wyróżniona karta firmy + oznaczenie „Polecana”' : item.name;
            const displayDescription = isExternalFeatured
              ? 'Twoja firma pojawi się jako wyróżniona karta sponsorowana w katalogu LUMAR, z linkiem do Twojej strony.'
              : item.description;
            const displayFeatures = isExternalFeatured
              ? ['Wyróżniona karta firmy w katalogu', 'Oznaczenie „Reklama”', 'Link do strony reklamodawcy']
              : item.features;
            return (
              <article key={item.id} className={`flex flex-col rounded-2xl border p-5 transition ${isSelected ? 'border-amber-400 bg-amber-400/[0.06] ring-1 ring-amber-400/30' : 'border-zinc-800 bg-zinc-900/60'}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300">{item.placementLabel}</span>
                  {item.id === 'featured_profile' && <span className="rounded-full bg-amber-400 px-2 py-1 text-xs font-bold text-black">{isExternalFeatured ? 'Wyróżniona firma' : 'Polecany'}</span>}
                </div>
                <h2 className="mt-4 text-xl font-bold leading-snug">{displayName}</h2>
                <p className="mt-2 min-h-12 text-sm leading-6 text-zinc-400">{displayDescription}</p>
                <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                  {displayFeatures.map((feature) => (
                    <li key={feature} className="flex gap-2"><span className="text-amber-400">✓</span><span>{feature}</span></li>
                  ))}
                </ul>
                <div className="mt-6 border-t border-zinc-800 pt-5">
                  <p className="text-sm text-zinc-400">{duration} dni emisji · cena netto</p>
                  <p className="mt-1 text-3xl font-black text-amber-300">{formatNetPrice(price)}</p>
                  <button
                    type="button"
                    onClick={() => setSelectedPackage(item.id)}
                    aria-pressed={isSelected}
                    className={`mt-5 w-full rounded-xl px-4 py-3 text-sm font-bold transition ${isSelected ? 'bg-amber-400 text-black' : 'border border-zinc-700 text-white hover:border-amber-400 hover:text-amber-200'}`}
                  >
                    {isSelected ? 'Wybrany pakiet' : 'Wybierz pakiet'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <aside className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-amber-300">Twoje podsumowanie</p>
              <h2 className="mt-1 text-xl font-bold">{selectedDisplayName ?? 'Wybierz pakiet'}</h2>
              <p className="mt-1 text-sm text-zinc-400">
                {clientType === 'salon_w_aplikacji' ? 'Salon w LUMAR' : 'Firma zewnętrzna'} · {duration} dni
              </p>
              {clientType === 'salon_w_aplikacji' && (
                <div role="status" className="mt-3 rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 py-2 text-sm">
                  {salonLookupStatus === 'loading' && <span className="text-zinc-400">Sprawdzam salon przypisany do zalogowanego konta…</span>}
                  {salonLookupStatus === 'found' && <span className="text-emerald-300">Salon przypisany do konta: <strong>{linkedSalonName}</strong></span>}
                  {salonLookupStatus === 'missing' && <span className="text-amber-200">Na tym koncie nie znaleziono salonu. Sprawdź, czy logujesz się na właściwe konto.</span>}
                  {salonLookupStatus === 'signed_out' && <span className="text-amber-200">Nie jesteś zalogowany w tej wersji Preview. Zaloguj się najpierw w panelu salonu, używając tego samego adresu strony.</span>}
                  {salonLookupStatus === 'error' && <span className="text-red-300">Nie udało się sprawdzić przypisanego salonu. Odśwież stronę i spróbuj ponownie.</span>}
                </div>
              )}
              <p className="mt-2 text-sm text-zinc-400">Kwota katalogowa. Test nie uruchamia emisji reklamy — po opłaceniu kampania trafia do moderacji.</p>
            </div>
            <div className="sm:text-right">
              <p className="text-3xl font-black text-amber-300">{selectedPrice === undefined ? '—' : formatNetPrice(selectedPrice)}</p>
              <span className="mt-2 inline-flex rounded-full border border-amber-400/40 px-3 py-1 text-xs font-semibold text-amber-200">TRYB TESTOWY</span>
            </div>
          </div>
          <div className="mt-5 grid gap-4 border-t border-zinc-800 pt-5">
            {clientType === 'firma_zewnetrzna' && (
              <label className="grid gap-2 text-sm font-semibold text-zinc-200">
                Nazwa firmy reklamodawcy (wymagana)
                <input value={advertiserName} onChange={(event) => { checkoutIdempotencyKey.current = null; setAdvertiserName(event.target.value); }} maxLength={160} minLength={2} required autoComplete="organization" placeholder="Pełna nazwa firmy" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 font-normal text-white outline-none focus:border-amber-400" />
                <span className="text-xs font-normal text-zinc-400">Nazwa będzie widoczna dla moderatora i przy opublikowanej reklamie.</span>
              </label>
            )}
            <label className="grid gap-2 text-sm font-semibold text-zinc-200">
              Tytuł reklamy
              <input value={adTitle} onChange={(event) => { checkoutIdempotencyKey.current = null; setAdTitle(event.target.value); }} maxLength={120} required placeholder="Np. Nowa kolekcja zabiegów" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 font-normal text-white outline-none focus:border-amber-400" />
            </label>
            <label className="grid gap-2 text-sm font-semibold text-zinc-200">
              Krótki opis (opcjonalnie)
              <textarea value={adDescription} onChange={(event) => { checkoutIdempotencyKey.current = null; setAdDescription(event.target.value); }} maxLength={500} rows={3} placeholder="Napisz krótko, co chcesz promować." className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 font-normal text-white outline-none focus:border-amber-400" />
            </label>
            <label className="grid gap-2 text-sm font-semibold text-zinc-200">
              Adres strony, do której prowadzi reklama (HTTPS)
              <input value={destinationUrl} onChange={(event) => { checkoutIdempotencyKey.current = null; setDestinationUrl(event.target.value); }} type="url" maxLength={2048} required placeholder="https://twoja-strona.pl" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 font-normal text-white outline-none focus:border-amber-400" />
            </label>
            <label className="grid gap-2 text-sm font-semibold text-zinc-200">
              Grafika reklamy {requiresImage ? '(wymagana)' : '(opcjonalna)'}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageUploadLoading} onChange={(event) => { void selectCreative(event.target.files?.[0] ?? null); event.target.value = ''; }} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm font-normal text-zinc-200 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-400 file:px-3 file:py-2 file:font-bold file:text-black" />
              <span className="text-xs font-normal text-zinc-400">JPG, PNG lub WEBP · maksymalnie 5 MB · minimum 600 × 338 px. Zalecany poziomy format 16:9.</span>
              {imageUploadLoading && <span className="text-xs font-normal text-amber-300">Przesyłam grafikę…</span>}
              {imageUploadMessage && <span role="status" className="text-xs font-normal text-zinc-300">{imageUploadMessage}</span>}
              {selectedCreativePreviewUrl && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs font-semibold text-amber-200">Podgląd kadrowania 16:9</p>
                  <div className="aspect-video w-full overflow-hidden rounded-xl border border-amber-400/40 bg-zinc-950">
                    <img src={selectedCreativePreviewUrl} alt="Podgląd kadrowania grafiki reklamowej" className="h-full w-full object-cover object-center" />
                  </div>
                  <p className="text-xs text-zinc-400">Krawędzie zdjęcia mogą zostać przycięte w karcie reklamy. Upewnij się, że najważniejsze elementy są blisko środka.</p>
                  <button type="button" onClick={() => void uploadCreative(selectedCreative)} disabled={!selectedCreative || imageUploadLoading} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
                    {imageUploadLoading ? 'Przesyłam grafikę…' : 'Prześlij grafikę'}
                  </button>
                  <button type="button" onClick={() => { setSelectedCreative(null); setSelectedCreativePreviewUrl(null); setImageUploadMessage('Pozostawiono dotychczasową grafikę.'); }} className="ml-2 rounded-xl border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:border-zinc-500">
                    Anuluj wybór
                  </button>

                </div>
              )}
              {imagePreviewUrl && <div className="mt-2 space-y-2"><p className="text-xs font-semibold text-emerald-300">Grafika przesłana</p><div className="aspect-video w-full overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950"><img src={imagePreviewUrl} alt="Podgląd przesłanej grafiki reklamowej" className="h-full w-full object-cover object-center" /></div></div>}
            </label>
            {checkoutMessage && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{checkoutMessage}</p>}
            <button
              type="button"
              onClick={startTestCheckout}
              disabled={!testCheckoutEnabled || checkoutLoading || imageUploadLoading || !selected || adTitle.trim().length < 3 || !destinationUrl.trim() || (clientType === 'firma_zewnetrzna' && advertiserName.trim().length < 2) || (requiresImage && !imagePath) || selectedCreative !== null}
              className="rounded-xl bg-amber-400 px-5 py-3 text-sm font-black text-black transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-300"
            >
              {checkoutLoading ? 'Przygotowuję płatność…' : testCheckoutEnabled ? 'Przejdź do testowej płatności Stripe' : 'Testowa płatność — jeszcze nieaktywna'}
            </button>
            <p className="text-xs leading-5 text-zinc-400">
              {testCheckoutEnabled
                ? 'Piaskownica Stripe. Używane są wyłącznie testowe klucze. Płatność nie uruchamia reklamy automatycznie.'
                : 'Przycisk pozostaje zablokowany, dopóki administrator nie włączy flagi testowej w środowisku Preview i nie przygotuje bazy oraz webhooka.'}
            </p>
          </div>
          <p className="mt-4 border-t border-zinc-800 pt-4 text-sm leading-6 text-zinc-400">
            Po potwierdzeniu płatności przez podpisany webhook kampania trafia do moderacji. Nie jest publikowana automatycznie. Produkcyjne płatności pozostają wyłączone do osobnej decyzji po weryfikacji zasad podatkowych i rozliczeniowych.
          </p>
        </aside>
      </section>
    </main>
  );
}
