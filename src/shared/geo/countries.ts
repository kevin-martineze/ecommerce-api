/**
 * Los países donde se puede abrir una tienda.
 *
 * Es la ÚNICA fuente de moneda, decimales, locale, zona horaria y pasarelas de
 * cada país. El frontend no la copia: la lee de `GET /public/countries`. Fuera
 * de este archivo y de la pasarela de Wompi, nadie escribe un código de moneda
 * a mano.
 *
 * El país de una tienda no cambia (arrastra moneda, pasarela, zona horaria e
 * impuestos): quien se muda abre otra tienda. La moneda sí puede cambiar,
 * pero solo a una que alguna pasarela del país cobre (ver
 * `chargeableCurrencies`) y solo mientras la tienda no tenga pedidos.
 */

export const COUNTRY_CODES = ['CO', 'MX', 'PE', 'CL'] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export const CURRENCY_CODES = ['COP', 'MXN', 'PEN', 'CLP'] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const PAYMENT_PROVIDERS = ['wompi', 'mercadopago'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export interface Country {
  code: CountryCode;
  name: string;
  /** Indicativo telefónico, sin `+`. */
  dial: string;
  /** La moneda con la que nace una tienda de este país. */
  currency: CurrencyCode;
  locale: string;
  /** IANA. */
  timeZone: string;
  /** Las pasarelas que cobran en este país. Sin ninguna, el país no se ofrece. */
  providers: readonly PaymentProvider[];
}

/**
 * Cuántos decimales guarda cada moneda: el dinero es un `Int` en la unidad
 * mínima de la moneda de la tienda.
 *
 * COP y CLP quedan en 0 aunque ISO 4217 le dé 2 al COP: nadie cobra centavos
 * de peso colombiano, y así los montos de las tiendas que ya existían no
 * cambian de significado. MXN y PEN guardan centavos.
 */
export const CURRENCY_DECIMALS: Record<CurrencyCode, 0 | 2> = {
  COP: 0,
  MXN: 2,
  PEN: 2,
  CLP: 0,
};

/** En el orden en que se ofrecen: Colombia primero, porque es donde empezó todo. */
export const COUNTRIES: readonly Country[] = [
  {
    code: 'CO',
    name: 'Colombia',
    dial: '57',
    currency: 'COP',
    locale: 'es-CO',
    timeZone: 'America/Bogota',
    providers: ['wompi', 'mercadopago'],
  },
  {
    code: 'MX',
    name: 'México',
    dial: '52',
    currency: 'MXN',
    locale: 'es-MX',
    timeZone: 'America/Mexico_City',
    providers: ['mercadopago'],
  },
  {
    code: 'PE',
    name: 'Perú',
    dial: '51',
    currency: 'PEN',
    locale: 'es-PE',
    timeZone: 'America/Lima',
    providers: ['mercadopago'],
  },
  {
    code: 'CL',
    name: 'Chile',
    dial: '56',
    currency: 'CLP',
    locale: 'es-CL',
    timeZone: 'America/Santiago',
    providers: ['mercadopago'],
  },
];

/**
 * La moneda de todo lo que se guardó antes de que hubiera países, y de lo que
 * todavía se llama `*Cop`: el precio del plan de Globerce y sus pagos, que se
 * cobran en Colombia hasta que se resuelva cómo cobrarlos afuera.
 */
export const LEGACY_CURRENCY: CurrencyCode = 'COP';

/** Lo que cobra cada pasarela en un país. Wompi es de Colombia: solo pesos colombianos. */
const PROVIDER_CURRENCIES: Record<PaymentProvider, (country: Country) => CurrencyCode[]> = {
  wompi: () => ['COP'],
  mercadopago: (country) => [country.currency],
};

const BY_CODE = new Map<string, Country>(COUNTRIES.map((country) => [country.code, country]));

/** El país del catálogo, o `undefined` si no abrimos tiendas ahí. */
export function findCountry(code: string): Country | undefined {
  return BY_CODE.get(code);
}

/** Para datos que ya pasaron por la base: un país que no está en el catálogo es un bug. */
export function countryOf(code: string): Country {
  const country = findCountry(code);

  if (!country) throw new Error(`País fuera del catálogo: ${code}`);

  return country;
}

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && (CURRENCY_CODES as readonly string[]).includes(value);
}

/** Las monedas que alguna pasarela del país puede cobrar. */
export function chargeableCurrencies(country: Country): CurrencyCode[] {
  const currencies = country.providers.flatMap((provider) =>
    PROVIDER_CURRENCIES[provider](country),
  );

  return [...new Set(currencies)];
}

/** Cómo se lee el dinero de una tienda: lo que viaja junto a ella en sesión, ajustes y vitrina. */
export interface StoreRegion {
  country: CountryCode;
  currency: CurrencyCode;
  currencyDecimals: 0 | 2;
  locale: string;
}

export function storeRegion(store: { country: string; currency: string }): StoreRegion {
  const country = countryOf(store.country);
  const currency = currencyOf(store.currency);

  return {
    country: country.code,
    currency,
    currencyDecimals: CURRENCY_DECIMALS[currency],
    locale: country.locale,
  };
}

/** Para datos que ya pasaron por la base: una moneda fuera del catálogo es un bug. */
export function currencyOf(code: string): CurrencyCode {
  if (!isCurrencyCode(code)) throw new Error(`Moneda fuera del catálogo: ${code}`);

  return code;
}

/** Los países que se ofrecen: los que tienen al menos una pasarela. */
export function offeredCountries(): Country[] {
  return COUNTRIES.filter((country) => country.providers.length > 0);
}
