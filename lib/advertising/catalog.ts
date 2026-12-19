export type AdvertisingClientType = 'salon_w_aplikacji' | 'firma_zewnetrzna';
export type AdvertisingDurationDays = 7 | 30 | 90;
export type AdvertisingPlacement = 'salon_catalog' | 'lumar_pages';
export type AdvertisingPlacementSlot = 'salon_listing' | 'featured_profile' | 'in_app_banner' | 'home_screen_banner' | 'sponsored_carousel';

export type AdvertisingPackageId =
  | 'listing_highlight'
  | 'featured_profile'
  | 'in_app_banner'
  | 'home_screen_banner'
  | 'sponsored_carousel';

export interface AdvertisingPackage {
  id: AdvertisingPackageId;
  name: string;
  description: string;
  placement: AdvertisingPlacement;
  placementLabel: string;
  placementSlot: AdvertisingPlacementSlot;
  features: string[];
  pricesNetPln: Record<AdvertisingClientType, Record<AdvertisingDurationDays, number>>;
}

export const ADVERTISING_DURATIONS: AdvertisingDurationDays[] = [7, 30, 90];

export const ADVERTISING_CLIENT_TYPES: {
  id: AdvertisingClientType;
  label: string;
  description: string;
}[] = [
  {
    id: 'salon_w_aplikacji',
    label: 'Salon w LUMAR',
    description: 'Masz konto salonu lub profil salonu w aplikacji.',
  },
  {
    id: 'firma_zewnetrzna',
    label: 'Firma zewnętrzna',
    description: 'Reklamujesz firmę, która nie posiada konta salonu w LUMAR.',
  },
];

/**
 * Single source of truth for advertising package amounts approved by the product owner.
 * Keep every listed amount unchanged. The amount shown in this catalog is the amount
 * the advertiser is expected to pay; do not add VAT or another tax surcharge to it.
 * Tax/accounting reporting is a separate concern and must not change the checkout amount.
 */
export const ADVERTISING_PACKAGES: AdvertisingPackage[] = [
  {
    id: 'listing_highlight',
    name: 'Wyróżnienie na liście salonów / firm',
    description: 'Wyższa pozycja na liście oraz wyróżnienie profilu.',
    placement: 'salon_catalog',
    placementLabel: 'Lista salonów / firm',
    placementSlot: 'salon_listing',
    features: ['Wyższa pozycja na liście', 'Wyróżnienie profilu', 'Oznaczenie „Reklama”'],
    pricesNetPln: {
      salon_w_aplikacji: { 7: 49, 30: 149, 90: 349 },
      firma_zewnetrzna: { 7: 99, 30: 299, 90: 699 },
    },
  },
  {
    id: 'featured_profile',
    name: 'Wyróżniony profil + badge „Polecany”',
    description: 'Badge „Polecany” i wyróżniony profil.',
    placement: 'salon_catalog',
    placementLabel: 'Profil salonu / firmy',
    placementSlot: 'featured_profile',
    features: ['Wyróżniony profil', 'Badge „Polecany”', 'Oznaczenie „Reklama”'],
    pricesNetPln: {
      salon_w_aplikacji: { 7: 59, 30: 169, 90: 399 },
      firma_zewnetrzna: { 7: 119, 30: 349, 90: 799 },
    },
  },
  {
    id: 'in_app_banner',
    name: 'Baner w aplikacji',
    description: 'Baner graficzny w katalogu salonów LUMAR.',
    placement: 'lumar_pages',
    placementLabel: 'Katalog salonów',
    placementSlot: 'in_app_banner',
    features: ['Baner graficzny w katalogu salonów', 'Link do strony reklamodawcy', 'Oznaczenie „Reklama”'],
    pricesNetPln: {
      salon_w_aplikacji: { 7: 129, 30: 349, 90: 799 },
      firma_zewnetrzna: { 7: 219, 30: 599, 90: 1299 },
    },
  },
  {
    id: 'home_screen_banner',
    name: 'Baner na ekranie głównym',
    description: 'Baner na ekranie startowym aplikacji.',
    placement: 'lumar_pages',
    placementLabel: 'Ekran główny',
    placementSlot: 'home_screen_banner',
    features: ['Widoczne miejsce na ekranie startowym', 'Baner graficzny', 'Oznaczenie „Reklama”'],
    pricesNetPln: {
      salon_w_aplikacji: { 7: 199, 30: 599, 90: 1399 },
      firma_zewnetrzna: { 7: 349, 30: 999, 90: 2199 },
    },
  },
  {
    id: 'sponsored_carousel',
    name: 'Karuzela / post sponsorowany',
    description: 'Sponsorowany post lub karuzela w aplikacji.',
    placement: 'lumar_pages',
    placementLabel: 'Karuzela / treści sponsorowane',
    placementSlot: 'sponsored_carousel',
    features: ['Post sponsorowany lub karuzela', 'Oznaczenie „Reklama”', 'Emisja przez wybrany okres'],
    pricesNetPln: {
      salon_w_aplikacji: { 7: 89, 30: 229, 90: 549 },
      firma_zewnetrzna: { 7: 149, 30: 399, 90: 899 },
    },
  },
];

export function getAdvertisingPackage(id: string): AdvertisingPackage | undefined {
  return ADVERTISING_PACKAGES.find((item) => item.id === id);
}

export interface AdvertisingPackagePresentation {
  name: string;
  description: string;
  placementLabel: string;
  features: string[];
}

/**
 * Public-facing copy reflects what each advertiser type actually receives.
 * External businesses are shown as sponsored partner cards in the LUMAR
 * catalog; they do not receive a salon profile or a salon booking page.
 */
export function getAdvertisingPackagePresentation(
  packageId: string,
  clientType: AdvertisingClientType,
): AdvertisingPackagePresentation | null {
  const item = getAdvertisingPackage(packageId);
  if (!item) return null;

  if (clientType === 'firma_zewnetrzna' && packageId === 'listing_highlight') {
    return {
      name: 'Reklama partnera w katalogu LUMAR',
      description: 'Sponsorowana karta firmy wyświetlana nad listą salonów. Nie wymaga profilu salonu.',
      placementLabel: 'Katalog LUMAR · reklama partnera',
      features: ['Sponsorowana karta nad listą salonów', 'Grafika, opis i link do strony firmy', 'Wyraźne oznaczenie „Reklama”'],
    };
  }

  if (clientType === 'firma_zewnetrzna' && packageId === 'featured_profile') {
    return {
      name: 'Wyróżniona reklama firmy w katalogu',
      description: 'Wyróżniona karta partnera w katalogu LUMAR — bez tworzenia fikcyjnego profilu salonu.',
      placementLabel: 'Katalog LUMAR · reklama partnera',
      features: ['Wyróżniona karta firmy w katalogu', 'Grafika, opis i link do strony firmy', 'Oznaczenie „Polecana reklama”'],
    };
  }

  if (clientType === 'salon_w_aplikacji' && packageId === 'listing_highlight') {
    return {
      name: 'Wyróżnienie salonu w katalogu LUMAR',
      description: 'Wyróżniona pozycja salonu w katalogu wraz z oznaczeniem sponsorowanym.',
      placementLabel: 'Lista salonów',
      features: ['Wyższa pozycja salonu w katalogu', 'Wyróżniona karta z grafiką', 'Oznaczenie „Wyróżniony · Reklama”'],
    };
  }

  return {
    name: item.name,
    description: item.description,
    placementLabel: item.placementLabel,
    features: item.features,
  };
}

export function getAdvertisingNetPrice(
  packageId: AdvertisingPackageId,
  clientType: AdvertisingClientType,
  durationDays: AdvertisingDurationDays,
): number {
  const selectedPackage = getAdvertisingPackage(packageId);
  if (!selectedPackage) throw new Error('Nieznany pakiet reklamowy.');

  return selectedPackage.pricesNetPln[clientType][durationDays];
}

export function formatNetPrice(pricePln: number): string {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    maximumFractionDigits: 2,
  }).format(pricePln);
}
