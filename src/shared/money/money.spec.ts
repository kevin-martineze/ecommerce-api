import { fromCents, toCents, toDecimal } from './money';

describe('Money', () => {
  it('a centavos: los pesos colombianos ×100, los mexicanos ya están en centavos', () => {
    expect(toCents({ amount: 89_900, currency: 'COP' })).toBe(8_990_000);
    expect(toCents({ amount: 12_990, currency: 'CLP' })).toBe(1_299_000);
    expect(toCents({ amount: 129_950, currency: 'MXN' })).toBe(129_950);
    expect(toCents({ amount: 4_990, currency: 'PEN' })).toBe(4_990);
  });

  it('desde centavos vuelve a la unidad mínima de la moneda', () => {
    expect(fromCents(8_990_000, 'COP')).toEqual({ amount: 89_900, currency: 'COP' });
    expect(fromCents(129_950, 'MXN')).toEqual({ amount: 129_950, currency: 'MXN' });
    expect(fromCents(8_990_050, 'COP')).toEqual({ amount: 89_901, currency: 'COP' });
  });

  it('con decimales, para quien pide el monto así', () => {
    expect(toDecimal({ amount: 129_950, currency: 'MXN' })).toBe(1_299.5);
    expect(toDecimal({ amount: 89_900, currency: 'COP' })).toBe(89_900);
    expect(toDecimal({ amount: 4_990, currency: 'PEN' })).toBe(49.9);
  });
});
