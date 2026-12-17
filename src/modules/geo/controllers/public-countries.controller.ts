import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CountryDto } from '@shared/dtos/geo/country.dto';
import { CURRENCY_DECIMALS, offeredCountries } from '@shared/geo/countries';

/**
 * Los países donde se puede abrir una tienda.
 *
 * Sin sesión: lo pide el registro antes de que exista cuenta. El catálogo vive
 * en `shared/geo/countries.ts` y se expone acá para que el frontend no lo
 * copie. Solo salen los países con alguna pasarela: una tienda que no puede
 * cobrar no se ofrece.
 *
 * Cuelga de `/public` junto a `/public/:storeSlug`. Fastify prefiere la ruta
 * fija a la de parámetro, y `countries` está entre los slugs reservados, así
 * que ninguna tienda puede quedar tapada por esta ruta.
 */
@ApiTags('geo')
@SkipThrottle()
@Controller('public/countries')
export class PublicCountriesController {
  @Get()
  @ApiOperation({ summary: 'Países donde se puede abrir una tienda, con su moneda y pasarelas.' })
  @ApiOkResponse({ type: [CountryDto] })
  list(): CountryDto[] {
    return offeredCountries().map((country) => ({
      code: country.code,
      name: country.name,
      dial: country.dial,
      currency: country.currency,
      currencyDecimals: CURRENCY_DECIMALS[country.currency],
      locale: country.locale,
      timeZone: country.timeZone,
      providers: [...country.providers],
    }));
  }
}
