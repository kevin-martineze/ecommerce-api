import type { Method, Session, TestApp } from './utils/test-app';

/**
 * Tiendas de otros países: el país sale del registro y no cambia, la moneda
 * sale del país y solo cambia mientras la tienda no tenga pedidos.
 *
 * Una tienda colombiana tiene que quedar exactamente como estaba: pesos
 * enteros, sin migrar nada.
 */
jest.setTimeout(60_000);

interface Region {
  country: string;
  currency: string;
  currencyDecimals: number;
  locale: string;
}

interface SessionBody {
  activeStoreId: string;
  stores: ({ id: string } & Region)[];
}

interface ErrorBody {
  message: string;
  error?: string;
  details?: unknown;
}

interface OrderCreated {
  number: number;
  token: string;
  total: number;
  currency: string;
}

describe('País y moneda de la tienda (e2e)', () => {
  let api: TestApp;
  let colombia: Session;
  let mexico: Session;

  const panel = <T>(shop: Session, method: Method, url: string, payload?: object) =>
    api.call<T>(method, `/stores/${shop.storeId}${url}`, shop, payload);

  const pub = <T>(shop: Session, method: Method, url: string, payload?: object) =>
    api.call<T>(method, `/public/${shop.slug}${url}`, undefined, payload);

  /** Un pedido de una prenda, con su zona de envío. */
  const placeOrder = async (shop: Session, basePrice: number, shippingCost: number) => {
    const zona = await panel<{ id: string }>(shop, 'POST', '/shipping-zones', {
      name: 'Centro',
      cost: shippingCost,
    });
    const producto = await api.seedProduct(
      shop,
      { name: 'Blusa', basePrice, status: 'ACTIVE' },
      [{ name: 'Talla', values: [{ value: 'M' }] }],
      5,
    );

    return pub<OrderCreated>(shop, 'POST', '/orders', {
      customer: { name: 'Ana Gómez', phone: '3001234567', city: 'Centro' },
      shippingZoneId: zona.body.id,
      items: [{ variantId: producto.variants[0]?.id, qty: 1 }],
    });
  };

  beforeAll(async () => {
    const { startTestApp } = await import('./utils/test-app');

    api = await startTestApp();
    colombia = await api.register('pais-co');
    mexico = await api.register('pais-mx', undefined, 'MX');
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('el catálogo', () => {
    it('lista los países con pasarela, con su moneda y decimales', async () => {
      const { status, body } = await api.call<(Region & { code: string; providers: string[] })[]>(
        'GET',
        '/public/countries',
      );

      expect(status).toBe(200);
      expect(body.map((country) => country.code)).toEqual(['CO', 'MX', 'PE', 'CL']);
      expect(body[1]).toEqual({
        code: 'MX',
        name: 'México',
        dial: '52',
        currency: 'MXN',
        currencyDecimals: 2,
        locale: 'es-MX',
        timeZone: 'America/Mexico_City',
        providers: ['mercadopago'],
      });
      expect(body[0]?.providers).toEqual(['wompi', 'mercadopago']);
    });

    it('ninguna tienda puede llamarse como la ruta', async () => {
      const { status } = await api.call('POST', '/auth/register', undefined, {
        email: api.email('countries'),
        password: 'una contraseña larga de prueba',
        fullName: 'Prueba',
        storeName: 'Countries',
        storeSlug: 'countries',
        whatsappPhone: '573001234567',
        country: 'CO',
      });

      expect(status).toBe(400);
    });
  });

  describe('el registro', () => {
    it('el país es obligatorio', async () => {
      const { status, body } = await api.call<ErrorBody>('POST', '/auth/register', undefined, {
        email: api.email('sin-pais'),
        password: 'una contraseña larga de prueba',
        fullName: 'Prueba',
        storeName: 'Sin país',
        storeSlug: `sin-pais-${Date.now().toString(36)}`,
        whatsappPhone: '573001234567',
      });

      expect(status).toBe(400);
      expect(body.details).toContain('Elige el país de la tienda.');
    });

    it('un país fuera del catálogo se rechaza', async () => {
      const { status, body } = await api.call<ErrorBody>('POST', '/auth/register', undefined, {
        email: api.email('brasil'),
        password: 'una contraseña larga de prueba',
        fullName: 'Prueba',
        storeName: 'Brasil',
        storeSlug: `brasil-${Date.now().toString(36)}`,
        whatsappPhone: '5511912345678',
        country: 'BR',
      });

      expect(status).toBe(400);
      expect(body).toMatchObject({
        message: 'Todavía no abrimos tiendas en ese país.',
        error: 'country_not_offered',
      });
    });

    it('una tienda de México nace vendiendo en pesos mexicanos', async () => {
      const { body } = await api.call<SessionBody>('GET', '/auth/me', mexico);

      expect(body.stores.find((store) => store.id === mexico.storeId)).toEqual({
        id: mexico.storeId,
        name: 'Tienda pais-mx',
        slug: mexico.slug,
        role: 'OWNER',
        country: 'MX',
        currency: 'MXN',
        currencyDecimals: 2,
        locale: 'es-MX',
      });
    });

    it('una cuenta que ya existe abre otra tienda en otro país', async () => {
      const { status, body } = await api.call<SessionBody>('POST', '/auth/stores', colombia, {
        storeName: 'Sucursal Lima',
        storeSlug: `lima-${Date.now().toString(36)}`,
        whatsappPhone: '51912345678',
        country: 'PE',
        refreshToken: colombia.refreshToken,
      });

      expect(status).toBe(201);
      api.forgetStore(body.activeStoreId);

      const nueva = body.stores.find((store) => store.id === body.activeStoreId);

      expect(nueva).toMatchObject({ country: 'PE', currency: 'PEN', currencyDecimals: 2 });
      expect(body.stores.find((store) => store.id === colombia.storeId)).toMatchObject({
        country: 'CO',
        currency: 'COP',
        currencyDecimals: 0,
        locale: 'es-CO',
      });
    });
  });

  describe('la vitrina y los ajustes', () => {
    it('la tienda pública dice en qué moneda vende', async () => {
      const { body } = await pub<{ store: Region }>(mexico, 'GET', '');

      expect(body.store).toMatchObject({
        country: 'MX',
        currency: 'MXN',
        currencyDecimals: 2,
        locale: 'es-MX',
      });
    });

    it('los ajustes también', async () => {
      const { body } = await panel<Region>(colombia, 'GET', '/settings');

      expect(body).toMatchObject({
        country: 'CO',
        currency: 'COP',
        currencyDecimals: 0,
        locale: 'es-CO',
      });
    });

    it('una moneda que ninguna pasarela del país cobra es 400', async () => {
      const otra = await panel<ErrorBody>(mexico, 'PATCH', '/settings', { currency: 'COP' });

      expect(otra.status).toBe(400);
      expect(otra.body.error).toBe('currency_not_chargeable');

      const inventada = await panel<ErrorBody>(mexico, 'PATCH', '/settings', { currency: 'USD' });

      expect(inventada.status).toBe(400);
    });

    it('mandar la moneda que ya tiene no es un cambio', async () => {
      const { status, body } = await panel<Region>(mexico, 'PATCH', '/settings', {
        currency: 'MXN',
      });

      expect(status).toBe(200);
      expect(body.currency).toBe('MXN');
    });
  });

  describe('los pedidos', () => {
    it('una tienda colombiana sigue en pesos enteros, y el pedido lo dice', async () => {
      const { status, body } = await placeOrder(colombia, 89_900, 8_000);

      expect(status).toBe(201);
      expect(body).toMatchObject({ total: 97_900, currency: 'COP' });

      const publico = await pub<OrderCreated>(
        colombia,
        'GET',
        `/orders/${body.number}?token=${body.token}`,
      );

      expect(publico.body).toMatchObject({ total: 97_900, currency: 'COP' });

      const enPanel = await panel<{ orders: { currency: string }[] }>(colombia, 'GET', '/orders');

      expect(enPanel.body.orders[0]?.currency).toBe('COP');
    });

    it('una tienda de México guarda centavos', async () => {
      // $1,299.00 de prenda y $99.50 de envío.
      const { status, body } = await placeOrder(mexico, 129_900, 9_950);

      expect(status).toBe(201);
      expect(body).toMatchObject({ total: 139_850, currency: 'MXN' });
    });

    it('con pedidos, la moneda ya no cambia', async () => {
      // El catálogo de hoy no deja otra moneda en Colombia; la regla se prueba
      // igual con una que sí pasaría el filtro del país si no hubiera pedidos.
      await api.withOwner((client) =>
        client.query(`update stores set country = 'CO' where id = $1`, [mexico.storeId]),
      );

      const { status, body } = await panel<ErrorBody>(mexico, 'PATCH', '/settings', {
        currency: 'COP',
      });

      expect(status).toBe(409);
      expect(body.message).toBe('La moneda no se puede cambiar cuando la tienda ya tiene pedidos.');

      await api.withOwner((client) =>
        client.query(`update stores set country = 'MX' where id = $1`, [mexico.storeId]),
      );
    });

    it('sin pedidos, una moneda que el país cobra se guarda', async () => {
      const lima = await api.register('pais-pe', undefined, 'PE');

      // Igual que arriba: el catálogo de hoy tiene una sola moneda por país.
      await api.withOwner((client) =>
        client.query(`update stores set country = 'CO' where id = $1`, [lima.storeId]),
      );

      const { status, body } = await panel<Region>(lima, 'PATCH', '/settings', {
        currency: 'COP',
      });

      expect(status).toBe(200);
      expect(body).toMatchObject({ country: 'CO', currency: 'COP', currencyDecimals: 0 });
    });
  });
});
