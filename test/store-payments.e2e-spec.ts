import type { Method, Session, TestApp } from './utils/test-app';

/**
 * Que cada tienda cobre sus pedidos en su propia cuenta.
 *
 * La plata de una venta es de la tienda, así que el cobro sale con SUS llaves
 * y Globerce no la toca. Lo que se prueba acá es eso: que las llaves se
 * guarden cifradas y no vuelvan nunca, que el monto salga del pedido y no de
 * la petición, y que lo que marca pagado sea el evento y no el navegador de
 * quien paga.
 *
 * Corre con la pasarela simulada; con Wompi cambia quién firma el evento, no
 * lo que pasa después.
 */
process.env.PAYMENTS_DRIVER = 'simulated';
process.env.PAYMENTS_SECRET = 'un secreto de plataforma para las pruebas';

jest.setTimeout(60_000);

/**
 * Wompi no se llama desde las pruebas: la cuenta de comercio se simula. Las
 * demás peticiones (las de la propia API de pruebas) pasan de largo.
 */
const fetchReal = globalThis.fetch;

function stubWompiMerchant(): void {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);

    if (!url.includes('wompi.co/v1/merchants/info')) return fetchReal(input, init);

    const llave = new Headers(init?.headers).get('x-merchant-public-key') ?? '';

    if (llave === 'pub_test_no_existe') {
      return Promise.resolve(new Response('{}', { status: 401 }));
    }

    return Promise.resolve(
      new Response(JSON.stringify({ data: { name: 'Tienda de prueba', email: 'x@y.co' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as typeof fetch;
}

interface Account {
  connected: boolean;
  merchantName: string | null;
  mode: 'test' | 'prod' | null;
  lastEventAt: string | null;
  publicKey: string | null;
  eventsUrl: string;
  sharesPlatformAccount: boolean;
  privateKey?: string;
}

interface Link {
  url: string;
  reference: string;
  amount: number;
  currency: string;
  widget: { publicKey: string } | null;
  message?: string;
}

interface OrderCreated {
  number: number;
  token: string;
  total: number;
}

interface PublicOrder {
  paymentStatus: string;
  paidAt: string | null;
  total: number;
}

const LLAVES = {
  publicKey: 'pub_test_llave_publica',
  privateKey: 'prv_test_llave_privada',
  integritySecret: 'secreto-de-integridad-de-prueba',
  eventsSecret: 'secreto-de-eventos-de-prueba',
};

describe('Pagos de la tienda (e2e)', () => {
  let api: TestApp;
  let shop: Session;
  let pedido: OrderCreated;
  let zonaId: string;
  let variantId: string;

  const panel = <T>(method: Method, url: string, payload?: object) =>
    api.call<T>(method, `/stores/${shop.storeId}${url}`, shop, payload);

  const pub = <T>(method: Method, url: string, payload?: object) =>
    api.call<T>(method, `/public/${shop.slug}${url}`, undefined, payload);

  const verPedido = () => pub<PublicOrder>('GET', `/orders/${pedido.number}?token=${pedido.token}`);

  /** Lo que hace la pasarela de la tienda cuando el pago se aprueba. */
  const avisar = (reference: string, amount: number) =>
    api.call('POST', `/payments/events/${shop.storeId}`, undefined, {
      reference,
      amount,
      currency: 'COP',
    });

  /**
   * Lo mismo, pero por la URL de la plataforma: la tienda cobra con la misma
   * cuenta de Wompi que Globerce, y Wompi solo tiene una URL de eventos.
   */
  const avisarPlataforma = (reference: string, amount: number) =>
    api.call('POST', '/payments/events', undefined, { reference, amount, currency: 'COP' });

  /** Otro pedido igual al primero, para lo que no se puede probar dos veces. */
  const nuevoPedido = async (): Promise<OrderCreated> => {
    const creado = await pub<OrderCreated>('POST', '/orders', {
      customer: { name: 'Ana Gómez', phone: '3001234567', city: 'Bogotá' },
      shippingZoneId: zonaId,
      items: [{ variantId, qty: 1 }],
    });

    return creado.body;
  };

  beforeAll(async () => {
    stubWompiMerchant();

    const { startTestApp } = await import('./utils/test-app');

    api = await startTestApp();
    shop = await api.register('pagos-tienda');

    const zona = await panel<{ id: string }>('POST', '/shipping-zones', {
      name: 'Bogotá',
      cost: 8000,
    });

    const detalle = await api.seedProduct(
      shop,
      { name: 'Blusa de prueba', basePrice: 90000, status: 'ACTIVE' },
      [{ name: 'Talla', values: [{ value: 'M' }] }],
      5,
    );

    zonaId = zona.body.id;
    variantId = detalle.variants[0]?.id ?? '';

    const creado = await pub<OrderCreated>('POST', '/orders', {
      customer: { name: 'Ana Gómez', phone: '3001234567', city: 'Bogotá' },
      shippingZoneId: zonaId,
      items: [{ variantId, qty: 1 }],
    });

    if (creado.status !== 201) {
      throw new Error(
        `No se pudo preparar el pedido de prueba: ${creado.status} ${JSON.stringify(creado.body)}`,
      );
    }

    pedido = creado.body;
  });

  afterAll(async () => {
    globalThis.fetch = fetchReal;
    await api?.close();
  });

  describe('conectar la cuenta', () => {
    it('una llave que Wompi no reconoce no se guarda', async () => {
      const { status, body } = await panel<Account & { message?: string }>('PUT', '/payments', {
        ...LLAVES,
        publicKey: 'pub_test_no_existe',
      });

      expect(status).toBe(400);
      expect(body.message).toContain('Wompi no reconoce esa llave pública');
      expect((await panel<Account>('GET', '/payments')).body.connected).toBe(false);
    });

    it('mezclar llaves de pruebas con las de producción no se guarda', async () => {
      const { status, body } = await panel<Account & { message?: string }>('PUT', '/payments', {
        ...LLAVES,
        privateKey: 'prv_prod_llave_de_verdad',
      });

      expect(status).toBe(400);
      expect(body.message).toContain('mismo modo');
    });

    it('sin cuenta, la tienda no cobra en línea y lo dice', async () => {
      const vitrina = await pub<{ settings: { onlinePayments: boolean } }>('GET', '');

      expect(vitrina.body.settings.onlinePayments).toBe(false);

      const intento = await pub<Link>('POST', `/orders/${pedido.number}/checkout`, {
        token: pedido.token,
        redirectUrl: 'http://localhost:5173/pedido/1',
      });

      expect(intento.status).toBe(400);
    });

    it('las llaves se guardan cifradas y las secretas no vuelven', async () => {
      const { status, body } = await panel<Account>('PUT', '/payments', LLAVES);

      expect(status).toBe(200);
      expect(body.connected).toBe(true);
      // La pública sí: viaja en cada enlace de pago.
      expect(body.publicKey).toBe(LLAVES.publicKey);
      // Las secretas no salen de la API por ninguna puerta.
      expect(JSON.stringify(body)).not.toContain(LLAVES.privateKey);
      expect(JSON.stringify(body)).not.toContain(LLAVES.eventsSecret);
      expect(body.eventsUrl).toContain(shop.storeId);
      // Llaves propias, no las de la plataforma: no comparte cuenta con Globerce.
      expect(body.sharesPlatformAccount).toBe(false);
      // Verificada contra Wompi: el nombre comercial y el modo, sin datos de contacto.
      expect(body.merchantName).toBe('Tienda de prueba');
      expect(body.mode).toBe('test');
      expect(body.lastEventAt).toBeNull();
      expect(JSON.stringify(body)).not.toContain('x@y.co');

      // Y en la base tampoco están en claro: un volcado robado no puede ser
      // también el robo de la cuenta de comercio de la tienda.
      const guardado = await api.withOwner(async (client) => {
        const { rows } = await client.query<{ private_key_sealed: string }>(
          'select private_key_sealed from store_payment_accounts where store_id = $1',
          [shop.storeId],
        );

        return rows[0]?.private_key_sealed ?? '';
      });

      expect(guardado).not.toContain(LLAVES.privateKey);
      expect(guardado.length).toBeGreaterThan(20);
    });

    it('con la cuenta puesta, la vitrina ofrece pagar en línea', async () => {
      const vitrina = await pub<{ settings: { onlinePayments: boolean } }>('GET', '');

      expect(vitrina.body.settings.onlinePayments).toBe(true);
    });
  });

  describe('cobrar un pedido', () => {
    it('el monto sale del pedido, no de la petición', async () => {
      const { status, body } = await pub<Link>('POST', `/orders/${pedido.number}/checkout`, {
        token: pedido.token,
        redirectUrl: 'http://localhost:5173/pedido/1',
      });

      expect(status).toBe(201);
      expect(body.amount).toBe(pedido.total);
      expect(body.currency).toBe('COP');
      expect(body.reference).toContain('ord-');
      // Con la pasarela simulada no hay widget: la página sigue por redirección.
      expect(body.widget).toBeNull();

      // Mientras no llegue el evento, el pedido no está pago.
      expect((await verPedido()).body.paymentStatus).toBe('PENDING');
    });

    it('sin el token del pedido no se puede cobrar', async () => {
      const { status } = await pub('POST', `/orders/${pedido.number}/checkout`, {
        token: '00000000-0000-4000-8000-000000000000',
        redirectUrl: 'http://localhost:5173/pedido/1',
      });

      expect(status).toBe(404);
    });

    it('la vuelta tiene que caer en una dirección nuestra', async () => {
      // Si no, quien arma el cobro elige a dónde va la clienta justo después
      // de escribir los datos de su tarjeta.
      const { status } = await pub('POST', `/orders/${pedido.number}/checkout`, {
        token: pedido.token,
        redirectUrl: 'https://sitio-de-otro.com/gracias',
      });

      expect(status).toBe(400);
    });
  });

  describe('el evento de la pasarela', () => {
    it('es lo que marca el pedido como pagado', async () => {
      const cobro = await pub<Link>('POST', `/orders/${pedido.number}/checkout`, {
        token: pedido.token,
        redirectUrl: 'http://localhost:5173/pedido/1',
      });

      await avisar(cobro.body.reference, cobro.body.amount);

      const { body } = await verPedido();

      expect(body.paymentStatus).toBe('PAID');
      expect(body.paidAt).not.toBeNull();
    });

    it('el mismo evento otra vez no cambia nada', async () => {
      const antes = (await verPedido()).body;
      const cobro = await pub<Link>('POST', `/orders/${pedido.number}/checkout`, {
        token: pedido.token,
        redirectUrl: 'http://localhost:5173/pedido/1',
      });

      // Las pasarelas reintentan: el mismo pago no puede volver a marcar nada.
      await avisar(cobro.body.reference, cobro.body.amount);

      expect((await verPedido()).body.paidAt).toBe(antes.paidAt);
    });

    it('la referencia dice de qué tienda es el pedido', async () => {
      // Uno nuevo: el primero ya está pago y no se vuelve a cobrar.
      const otro = await nuevoPedido();
      const cobro = await pub<Link>('POST', `/orders/${otro.number}/checkout`, {
        token: otro.token,
        redirectUrl: 'http://localhost:5173/pedido/5',
      });

      expect(cobro.body.reference.startsWith(`ord-${shop.storeId}-`)).toBe(true);
    });

    it('también llega por la URL de la plataforma, y se le pasa a la tienda', async () => {
      const otro = await nuevoPedido();
      const cobro = await pub<Link>('POST', `/orders/${otro.number}/checkout`, {
        token: otro.token,
        redirectUrl: 'http://localhost:5173/pedido/3',
      });

      const respuesta = await avisarPlataforma(cobro.body.reference, cobro.body.amount);

      expect(respuesta.status).toBe(200);

      const { body } = await pub<PublicOrder>('GET', `/orders/${otro.number}?token=${otro.token}`);

      expect(body.paymentStatus).toBe('PAID');
    });

    it('un pedido con la referencia de otra tienda no se marca', async () => {
      const otro = await nuevoPedido();
      const cobro = await pub<Link>('POST', `/orders/${otro.number}/checkout`, {
        token: otro.token,
        redirectUrl: 'http://localhost:5173/pedido/4',
      });
      const ajena = cobro.body.reference.replace(
        shop.storeId,
        '00000000-0000-4000-8000-000000000000',
      );

      await avisar(ajena, cobro.body.amount);

      const { body } = await pub<PublicOrder>('GET', `/orders/${otro.number}?token=${otro.token}`);

      expect(body.paymentStatus).not.toBe('PAID');
    });

    it('un pago por menos del total no paga el pedido', async () => {
      const otro = await nuevoPedido();
      const cobro = await pub<Link>('POST', `/orders/${otro.number}/checkout`, {
        token: otro.token,
        redirectUrl: 'http://localhost:5173/pedido/2',
      });

      await avisar(cobro.body.reference, 1000);

      const { body } = await pub<PublicOrder>('GET', `/orders/${otro.number}?token=${otro.token}`);

      // Queda anotado como fallido para que la tienda lo vea y decida.
      expect(body.paymentStatus).toBe('FAILED');
      expect(body.paidAt).toBeNull();
    });
  });

  describe('desconectar', () => {
    it('deja de ofrecerse el pago en línea', async () => {
      const { body } = await panel<Account>('DELETE', '/payments');

      expect(body.connected).toBe(false);

      const vitrina = await pub<{ settings: { onlinePayments: boolean } }>('GET', '');

      expect(vitrina.body.settings.onlinePayments).toBe(false);
    });
  });
});
