import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { Trim } from '@shared/dtos/transforms';
import { CURRENCY_CODES, CurrencyCode } from '@shared/geo/countries';

/**
 * Conectar la cuenta de cobro de una tienda.
 *
 * Las llaves son de la tienda y nunca vuelven: se guardan cifradas y lo único
 * que se devuelve después es la pública, que para eso es pública. Un endpoint
 * que devuelve la llave privada convierte cualquier fuga de sesión en una fuga
 * de la cuenta de comercio.
 */
export class ConnectPaymentsDto {
  @ApiProperty({ example: 'pub_prod_XXXXXXXX', description: 'Llave pública de Wompi.' })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  @Matches(/^pub_/, { message: 'La llave pública empieza por `pub_`.' })
  publicKey!: string;

  @ApiProperty({ example: 'prv_prod_XXXXXXXX', description: 'Llave privada de Wompi.' })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  @Matches(/^prv_/, { message: 'La llave privada empieza por `prv_`.' })
  privateKey!: string;

  @ApiProperty({ description: 'Secreto de integridad: firma el enlace de pago.' })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  integritySecret!: string;

  @ApiProperty({ description: 'Secreto de eventos: con él se comprueba lo que manda la pasarela.' })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  eventsSecret!: string;
}

export class PaymentAccountDto {
  @ApiProperty({ description: 'Si la tienda puede cobrar en línea hoy.' })
  connected!: boolean;

  @ApiProperty()
  provider!: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'La pública, entera. Las secretas no vuelven.',
  })
  publicKey!: string | null;

  @ApiProperty({ description: 'La URL que la tienda pega en su panel de la pasarela.' })
  eventsUrl!: string;

  @ApiProperty({
    description:
      'La tienda cobra con la misma cuenta de Wompi que Globerce: sus avisos llegan por la URL de la plataforma y no debe pegar la suya.',
  })
  sharesPlatformAccount!: boolean;

  @ApiPropertyOptional({ nullable: true })
  updatedAt!: Date | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Nombre comercial de la cuenta en Wompi, tal como lo devuelve la verificación.',
  })
  merchantName!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    enum: ['test', 'prod'],
    description: 'En qué mundo de Wompi cobra la tienda, según el prefijo de su llave pública.',
  })
  mode!: 'test' | 'prod' | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Cuándo llegó el último aviso de la pasarela que pasó la firma.',
  })
  lastEventAt!: Date | null;
}

export class OrderCheckoutDto {
  @ApiProperty({ description: 'Token público del pedido: es la credencial del enlace.' })
  @Trim()
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token!: string;

  @ApiProperty({ description: 'A dónde vuelve la clienta. Tiene que ser una dirección nuestra.' })
  @Trim()
  @IsUrl({ require_tld: false }, { message: 'La dirección de vuelta no es válida.' })
  @MaxLength(300)
  redirectUrl!: string;
}

/** Lo que el navegador necesita para abrir el widget embebido de la pasarela. */
export class PaymentWidgetDto {
  @ApiProperty({ description: 'Llave pública de la tienda en la pasarela.' })
  publicKey!: string;

  @ApiProperty({ enum: CURRENCY_CODES })
  currency!: CurrencyCode;

  @ApiProperty({
    description:
      'Monto en centavos, como lo pide la pasarela: COP y CLP por 100; MXN y PEN ya están en centavos.',
  })
  amountInCents!: number;

  @ApiProperty({ description: 'Nuestra referencia del cobro.' })
  reference!: string;

  @ApiProperty({ description: 'Firma de integridad del monto; la misma que va en la URL.' })
  integritySignature!: string;

  @ApiProperty({ description: 'A dónde vuelve quien pagó.' })
  redirectUrl!: string;

  @ApiPropertyOptional({ description: 'Correo de quien paga, si lo tenemos.' })
  customerEmail?: string;
}

export class PaymentLinkDto {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  reference!: string;

  @ApiProperty({ description: 'Total del pedido, en la unidad mínima de su moneda.' })
  amount!: number;

  @ApiProperty({ enum: CURRENCY_CODES })
  currency!: CurrencyCode;

  @ApiPropertyOptional({
    nullable: true,
    type: PaymentWidgetDto,
    description: 'Config del widget embebido; null si la pasarela no tiene widget.',
  })
  widget!: PaymentWidgetDto | null;
}
