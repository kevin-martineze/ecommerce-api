import {
  chargeableCurrencies,
  COUNTRIES,
  countryOf,
  CURRENCY_CODES,
  CURRENCY_DECIMALS,
  findCountry,
  offeredCountries,
  storeRegion,
} from './countries';

describe('catálogo de países', () => {
  it('cada país vende en una moneda del catálogo, con sus decimales', () => {
    for (const country of COUNTRIES) {
      expect(CURRENCY_CODES).toContain(country.currency);
      expect([0, 2]).toContain(CURRENCY_DECIMALS[country.currency]);
    }
  });

  it('el peso colombiano y el chileno no llevan centavos; el mexicano y el sol, sí', () => {
    expect(CURRENCY_DECIMALS).toEqual({ COP: 0, CLP: 0, MXN: 2, PEN: 2 });
  });

  it('Wompi cobra solo en Colombia y solo pesos colombianos', () => {
    expect(chargeableCurrencies(countryOf('CO'))).toEqual(['COP']);
    expect(chargeableCurrencies(countryOf('MX'))).toEqual(['MXN']);

    for (const country of COUNTRIES.filter((c) => c.code !== 'CO')) {
      expect(country.providers).not.toContain('wompi');
    }
  });

  it('solo se ofrecen los países con alguna pasarela', () => {
    expect(offeredCountries().map((c) => c.code)).toEqual(['CO', 'MX', 'PE', 'CL']);
  });

  it('un país fuera del catálogo no existe', () => {
    expect(findCountry('BR')).toBeUndefined();
    expect(findCountry('co')).toBeUndefined();
    expect(() => countryOf('BR')).toThrow('BR');
  });

  it('la región de una tienda sale de su país y su moneda', () => {
    expect(storeRegion({ country: 'MX', currency: 'MXN' })).toEqual({
      country: 'MX',
      currency: 'MXN',
      currencyDecimals: 2,
      locale: 'es-MX',
    });
    expect(storeRegion({ country: 'CO', currency: 'COP' })).toEqual({
      country: 'CO',
      currency: 'COP',
      currencyDecimals: 0,
      locale: 'es-CO',
    });
  });
});
