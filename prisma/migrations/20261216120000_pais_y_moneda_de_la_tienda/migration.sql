-- ============================================================================
-- País y moneda de la tienda, y moneda del pedido.
--
-- Hasta acá todo era Colombia: el dinero eran pesos colombianos enteros por
-- definición. Ahora cada tienda tiene un país, que no cambia, y vende en una
-- moneda. Los montos siguen siendo enteros, en la unidad mínima de esa moneda
-- (ver la nota 3 de schema.prisma y `src/shared/geo/countries.ts`).
--
-- Las tiendas que ya existían son colombianas y venden en COP. Como el COP se
-- guarda con 0 decimales, ningún monto se migra: solo se escribe qué eran.
--
-- El pedido copia la moneda de la tienda al crearse. Así se lee solo, sin
-- depender de la tienda de hoy.
--
-- Sin valor por defecto, a propósito: una tienda o un pedido que nazcan sin
-- moneda tienen que fallar, no quedar colombianos en silencio.
--
-- Los CHECK repiten el catálogo de `countries.ts`. Sumar un país es sumarlo
-- allá y acá.
-- ============================================================================

alter table stores
	add column country char(2) not null default 'CO',
	add column currency char(3) not null default 'COP';

alter table stores
	alter column country drop default,
	alter column currency drop default;

alter table stores add constraint stores_country_known
	check (country in ('CO', 'MX', 'PE', 'CL'));

alter table stores add constraint stores_currency_known
	check (currency in ('COP', 'MXN', 'PEN', 'CLP'));

alter table orders add column currency char(3) not null default 'COP';

alter table orders alter column currency drop default;

alter table orders add constraint orders_currency_known
	check (currency in ('COP', 'MXN', 'PEN', 'CLP'));
