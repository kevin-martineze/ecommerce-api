import { createHash } from 'node:crypto';

import { fromCents, Money, toCents } from '@shared/money/money';
import { timingSafeEqualString } from '@shared/utils/secrets';

import type { CurrencyCode } from '@shared/geo/countries';

import {
  ChargeInput,
  CheckoutInput,
  CheckoutSession,
  GatewayCredentials,
  PaymentEvent,
  PaymentGateway,
  PaymentSource,
  PaymentSourceInput,
  PaymentStatus,
  SetupInfo,
  UnsupportedCurrencyError,
  WidgetConfig,
} from './gateway';
import { fetchMerchant, WompiMerchant, wompiBaseUrlOf } from './wompi-keys';

/**
 * Wompi (Bancolombia): tarjetas, PSE, Nequi y botón Bancolombia.
 *
 * El enlace de pago se arma, no se pide: el Checkout Web de Wompi es una URL
 * con la referencia, el monto y una firma de integridad. Así, crear un cobro
 * no depende de que su API esté arriba en ese instante.
 *
 * Los montos viajan en centavos. En Colombia el peso no tiene centavos, pero
 * la API los pide igual, y confundir la unidad es cobrar cien veces de más:
 * la conversión es `toCents`, y nadie más la hace.
 *
 * Wompi es de Colombia y cobra solo pesos colombianos. Cualquier otra moneda
 * se rechaza con `UnsupportedCurrencyError` antes de armar nada.
 */
export class WompiGateway extends PaymentGateway {
  readonly name = 'wompi';
  readonly available = true;
  readonly supportsRecurring = true;

  supportsCurrency(currency: CurrencyCode): boolean {
    return currency === CURRENCY;
  }

  constructor(
    private readonly checkoutUrl: string,
    private readonly platform?: GatewayCredentials,
  ) {
    super();
  }

  checkout(input: CheckoutInput, credentials?: GatewayCredentials): CheckoutSession {
    const keys = this.keysOf(credentials);
    const cents = this.centsOf(input.amount);
    const url = new URL(this.checkoutUrl);
    // Una sola firma para la URL y para el widget: si fueran dos cálculos, podrían divergir.
    // Sin esta firma Wompi rechaza el pago: es lo que impide que alguien cambie el
    // monto en la barra de direcciones y pague mil pesos por lo que vale cien mil.
    const integritySignature = sha256(
      `${input.reference}${cents}${CURRENCY}${keys.integritySecret}`,
    );

    url.searchParams.set('public-key', keys.publicKey);
    url.searchParams.set('currency', CURRENCY);
    url.searchParams.set('amount-in-cents', String(cents));
    url.searchParams.set('reference', input.reference);
    url.searchParams.set('redirect-url', input.redirectUrl);
    url.searchParams.set('signature:integrity', integritySignature);

    if (input.customerEmail) {
      url.searchParams.set('customer-data:email', input.customerEmail);
    }

    const widget: WidgetConfig = {
      publicKey: keys.publicKey,
      currency: CURRENCY,
      amountInCents: cents,
      reference: input.reference,
      integritySignature,
      redirectUrl: input.redirectUrl,
    };

    if (input.customerEmail) {
      widget.customerEmail = input.customerEmail;
    }

    return { url: url.toString(), reference: input.reference, widget };
  }

  /**
   * La firma de un evento de Wompi se calcula concatenando los valores de las
   * propiedades que el propio evento enumera, en ese orden, más la marca de
   * tiempo y el secreto de eventos. Se recalcula y se compara: si no cuadra,
   * el evento no vino de Wompi por mucho que lo diga.
   */
  parseEvent(body: unknown, credentials?: GatewayCredentials): PaymentEvent | null {
    const keys = this.keysOf(credentials);
    const event = body as WompiEvent | null;

    if (!event || typeof event !== 'object') return null;
    if (event.event !== 'transaction.updated') return null;

    const checksum = event.signature?.checksum;
    const properties = event.signature?.properties;
    const transaction = event.data?.transaction;

    if (!checksum || !Array.isArray(properties) || !transaction) return null;

    // Wompi cobra solo en pesos colombianos. Un evento en otra moneda no es
    // nada que esta API haya pedido cobrar.
    if (transaction.currency !== undefined && transaction.currency !== CURRENCY) return null;

    const concatenado = properties
      .map((path) => String(valueAt(event.data, path.replace(/^transaction\./, 'transaction.'))))
      .join('');

    const esperado = sha256(`${concatenado}${event.timestamp ?? ''}${keys.eventsSecret}`);

    if (!timingSafeEqualString(esperado, checksum)) return null;

    return {
      reference: transaction.reference,
      transactionId: transaction.id,
      status: toStatus(transaction.status),
      amount: fromCents(transaction.amount_in_cents, CURRENCY),
      method: transaction.payment_method_type?.toLowerCase() ?? this.name,
    };
  }

  /**
   * El token de aceptación de los términos, firmado por Wompi.
   *
   * Caduca, así que se pide cada vez que alguien va a guardar una tarjeta en
   * vez de guardarlo: un token viejo hace fallar la creación de la fuente de
   * pago con un error que no dice nada.
   */
  async setup(credentials?: GatewayCredentials): Promise<SetupInfo> {
    const keys = this.keysOf(credentials);
    const merchant = await this.merchant(keys.publicKey);

    if (!merchant.acceptanceToken) {
      throw new Error('Wompi no devolvió el token de aceptación de sus términos.');
    }

    // El mismo entorno que consultó el merchant: el token de aceptación y la
    // tokenización del navegador no pueden apuntar a mundos distintos.
    const apiUrl = wompiBaseUrlOf(keys.publicKey);

    if (!apiUrl) throw new Error('La llave pública no es de Wompi.');

    return {
      publicKey: keys.publicKey,
      apiUrl,
      acceptanceToken: merchant.acceptanceToken,
      termsUrl: merchant.termsUrl ?? '',
    };
  }

  /**
   * La cuenta de comercio de la llave, por `GET /merchants/info`. Es la única
   * consulta de merchant del gateway: el acceptance token y la verificación al
   * conectar salen de aquí.
   */
  private async merchant(publicKey: string): Promise<WompiMerchant> {
    const result = await fetchMerchant(publicKey);

    if (!result.ok) {
      throw new Error(`Wompi no devolvió la cuenta de comercio (${result.reason}).`);
    }

    return result.merchant;
  }

  async createPaymentSource(
    input: PaymentSourceInput,
    credentials?: GatewayCredentials,
  ): Promise<PaymentSource> {
    const keys = this.keysOf(credentials);

    const created = await this.post<WompiPaymentSource>(
      keys.publicKey,
      '/payment_sources',
      {
        type: 'CARD',
        token: input.cardToken,
        customer_email: input.customerEmail,
        acceptance_token: input.acceptanceToken,
      },
      keys.privateKey,
    );

    const source = created.data;

    if (!source?.id) {
      throw new Error('Wompi no devolvió la fuente de pago.');
    }

    return {
      id: String(source.id),
      brand: source.public_data?.brand ?? null,
      last4: source.public_data?.last_four ?? null,
    };
  }

  /**
   * Cobra contra una tarjeta guardada.
   *
   * `recurrent` no es cosmético: le dice a la red que el cobro lo inició el
   * comercio y no quien paga, que es lo que evita que el banco lo rechace por
   * venir sin nadie delante.
   */
  async charge(input: ChargeInput, credentials?: GatewayCredentials): Promise<PaymentEvent> {
    const keys = this.keysOf(credentials);
    const cents = this.centsOf(input.amount);

    const created = await this.post<WompiTransaction>(
      keys.publicKey,
      '/transactions',
      {
        amount_in_cents: cents,
        currency: CURRENCY,
        customer_email: input.customerEmail,
        reference: input.reference,
        payment_source_id: Number(input.paymentSourceId),
        recurrent: true,
        signature: sha256(`${input.reference}${cents}${CURRENCY}${keys.integritySecret}`),
      },
      keys.privateKey,
    );

    const transaction = created.data;

    if (!transaction?.id) {
      throw new Error('Wompi no devolvió la transacción del cobro.');
    }

    return {
      reference: transaction.reference ?? input.reference,
      transactionId: transaction.id,
      status: toStatus(transaction.status ?? ''),
      amount: fromCents(transaction.amount_in_cents ?? cents, CURRENCY),
      method: transaction.payment_method_type?.toLowerCase() ?? 'card',
    };
  }

  /**
   * Una llamada que escribe en Wompi. El entorno lo decide la llave pública
   * con la que se llama: sandbox o producción, nunca una variable aparte.
   */
  private async post<T>(
    publicKey: string,
    path: string,
    body: unknown,
    privateKey: string,
  ): Promise<T> {
    return this.request<T>(publicKey, path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${privateKey}` },
      body: JSON.stringify(body),
    });
  }

  /**
   * Una petición a la API de Wompi del entorno de su llave.
   *
   * El cuerpo del error se incluye en el mensaje porque sin él un 422 no dice
   * qué campo rechazó, y eso es media hora a ciegas. Nunca lleva la tarjeta:
   * lo que se manda es un token.
   */
  private async request<T>(publicKey: string, path: string, init: RequestInit): Promise<T> {
    const base = wompiBaseUrlOf(publicKey);

    if (!base) throw new Error('La llave pública no es de Wompi.');

    const response = await fetch(`${base}${path}`, init);
    const text = await response.text();

    if (!response.ok) {
      throw new Error(`Wompi respondió ${response.status} a ${path}: ${text.slice(0, 300)}`);
    }

    return JSON.parse(text) as T;
  }

  /** El monto en centavos, si es en pesos colombianos. Otra moneda no se cobra acá. */
  private centsOf(amount: Money): number {
    if (!this.supportsCurrency(amount.currency)) {
      throw new UnsupportedCurrencyError(this.name, amount.currency);
    }

    return toCents(amount);
  }

  /** Las llaves de la tienda si las hay; si no, las de la plataforma. */
  private keysOf(credentials?: GatewayCredentials): GatewayCredentials {
    const keys = credentials ?? this.platform;

    if (!keys) throw new Error('Wompi sin credenciales: ni de la tienda ni de la plataforma.');

    return keys;
  }
}

/** La única moneda que cobra Wompi. */
const CURRENCY: CurrencyCode = 'COP';

interface WompiPaymentSource {
  data?: { id?: number | string; public_data?: { brand?: string; last_four?: string } };
}

interface WompiTransaction {
  data?: {
    id?: string;
    reference?: string;
    status?: string;
    amount_in_cents?: number;
    payment_method_type?: string;
  };
}

interface WompiEvent {
  event?: string;
  timestamp?: number;
  signature?: { checksum?: string; properties?: string[] };
  data?: {
    transaction?: {
      id: string;
      reference: string;
      status: string;
      amount_in_cents: number;
      currency?: string;
      payment_method_type?: string;
    };
  };
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function toStatus(status: string): PaymentStatus {
  if (status === 'APPROVED') return 'approved';
  if (status === 'PENDING') return 'pending';

  return 'declined';
}

/** Lee `transaction.amount_in_cents` dentro del objeto de datos del evento. */
function valueAt(data: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((actual, parte) => {
    if (actual === null || typeof actual !== 'object') return undefined;

    return (actual as Record<string, unknown>)[parte];
  }, data);
}
