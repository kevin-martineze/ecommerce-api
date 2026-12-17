import { ApiProperty } from '@nestjs/swagger';
import {
  COUNTRY_CODES,
  CountryCode,
  CURRENCY_CODES,
  CurrencyCode,
  PAYMENT_PROVIDERS,
  PaymentProvider,
} from '@shared/geo/countries';

/** Un país donde se puede abrir una tienda, con lo que el frontend necesita para mostrar su dinero. */
export class CountryDto {
  @ApiProperty({ enum: COUNTRY_CODES, example: 'MX', description: 'ISO 3166-1 alfa-2.' })
  code!: CountryCode;

  @ApiProperty({ example: 'México' })
  name!: string;

  @ApiProperty({ example: '52', description: 'Indicativo telefónico, sin `+`.' })
  dial!: string;

  @ApiProperty({
    enum: CURRENCY_CODES,
    example: 'MXN',
    description: 'Moneda con la que nace la tienda.',
  })
  currency!: CurrencyCode;

  @ApiProperty({
    enum: [0, 2],
    example: 2,
    description: 'Decimales de la moneda: los montos viajan como enteros en su unidad mínima.',
  })
  currencyDecimals!: 0 | 2;

  @ApiProperty({ example: 'es-MX' })
  locale!: string;

  @ApiProperty({ example: 'America/Mexico_City', description: 'Zona horaria IANA.' })
  timeZone!: string;

  @ApiProperty({ enum: PAYMENT_PROVIDERS, isArray: true, example: ['mercadopago'] })
  providers!: PaymentProvider[];
}
