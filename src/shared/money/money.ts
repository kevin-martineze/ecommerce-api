import { CURRENCY_DECIMALS, CurrencyCode } from '@shared/geo/countries';

/**
 * Un monto con su moneda.
 *
 * `amount` es un entero en la unidad mínima de la moneda, como se guarda en
 * la base (ver la nota 3 de schema.prisma): 89900 son $89.900 en COP y
 * 89900 son $899.00 en MXN. Un número suelto no dice cuál de las dos cosas
 * es; por eso lo que cruza hacia una pasarela viaja con su moneda.
 */
export interface Money {
  amount: number;
  currency: CurrencyCode;
}

/**
 * En centavos, que es como piden el monto Wompi y casi todas las APIs de
 * pago. Para una moneda sin decimales guardados (COP, CLP) son ×100; para una
 * que ya guarda centavos (MXN, PEN), el mismo número.
 */
export function toCents(money: Money): number {
  return Math.round(money.amount) * 10 ** (2 - CURRENCY_DECIMALS[money.currency]);
}

/**
 * De centavos a la unidad mínima de la moneda. Redondea: una pasarela que
 * informa centavos de un peso que no los usa no cambia lo que vale el pago.
 */
export function fromCents(cents: number, currency: CurrencyCode): Money {
  return { amount: Math.round(cents / 10 ** (2 - CURRENCY_DECIMALS[currency])), currency };
}

/**
 * Con decimales, como lo pide Mercado Pago en `transaction_amount`: 899 para
 * $899 y 1299.5 para $1,299.50. Solo para mandar afuera: sumar o comparar se
 * hace siempre con el entero.
 */
export function toDecimal(money: Money): number {
  return money.amount / 10 ** CURRENCY_DECIMALS[money.currency];
}
