import { ApiProperty } from '@nestjs/swagger';
import { COUNTRY_CODES, CountryCode, CURRENCY_CODES, CurrencyCode } from '@shared/geo/countries';

export class SessionStoreDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ enum: ['OWNER', 'STAFF'] })
  role!: string;

  @ApiProperty({ enum: COUNTRY_CODES })
  country!: CountryCode;

  @ApiProperty({ enum: CURRENCY_CODES, description: 'Moneda de todos los montos de la tienda.' })
  currency!: CurrencyCode;

  @ApiProperty({ enum: [0, 2], description: 'Los montos son enteros en la unidad mínima.' })
  currencyDecimals!: 0 | 2;

  @ApiProperty({ example: 'es-CO' })
  locale!: string;
}

export class SessionUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ nullable: true })
  fullName!: string | null;
}

/**
 * Lo que devuelve iniciar sesión, refrescar o cambiar de tienda.
 *
 * Los tokens viajan en el CUERPO, no en una cookie que ponga esta API.
 *
 * La razón es que el navegador de la clienta nunca habla con este servicio: el
 * frontend SvelteKit lo consume desde `+page.server.ts`, servidor contra
 * servidor. Una cookie emitida acá pertenecería al dominio de la API y jamás
 * llegaría al navegador, que está en otro dominio. Quien sí pone la cookie de
 * sesión —httpOnly, en su propio dominio— es SvelteKit, con lo que recibe acá.
 */
export class SessionResponseDto {
  @ApiProperty({ description: 'JWT de vida corta. Va en el header Authorization.' })
  accessToken!: string;

  @ApiProperty({ description: 'Se canjea por uno nuevo en /auth/refresh. Rota en cada uso.' })
  refreshToken!: string;

  @ApiProperty({ description: 'Segundos de validez del access token.' })
  expiresIn!: number;

  @ApiProperty({ type: SessionUserDto })
  user!: SessionUserDto;

  @ApiProperty({ type: [SessionStoreDto], description: 'Tiendas donde esta cuenta es miembro.' })
  stores!: SessionStoreDto[];

  @ApiProperty({
    nullable: true,
    description:
      'Tienda a la que está atado el access token. Null si la cuenta no es miembro de ninguna.',
  })
  activeStoreId!: string | null;
}

/** La identidad de Google vinculada a la cuenta. Nunca lleva el `sub`: es un dato interno. */
export class GoogleIdentityDto {
  @ApiProperty({ example: 'maria@gmail.com', description: 'Correo que dio Google al vincular.' })
  email!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Cuándo se vinculó, en ISO 8601.',
    example: '2026-11-19T12:00:00.000Z',
  })
  linkedAt!: string;
}

/** Cómo puede entrar la cuenta. Sirve al panel para decidir qué mostrar en "Cómo entras". */
export class SignInMethodsDto {
  @ApiProperty({
    description: 'Si la cuenta tiene contraseña. Las cuentas solo-Google no la tienen.',
  })
  hasPassword!: boolean;

  @ApiProperty({
    type: GoogleIdentityDto,
    nullable: true,
    description: 'La cuenta de Google vinculada, o null si no hay ninguna.',
  })
  google!: GoogleIdentityDto | null;
}

export class MeResponseDto {
  @ApiProperty({ type: SessionUserDto })
  user!: SessionUserDto;

  @ApiProperty({ type: [SessionStoreDto] })
  stores!: SessionStoreDto[];

  @ApiProperty({ description: 'Si la cuenta puede entrar a /platform.' })
  isPlatformAdmin!: boolean;

  @ApiProperty({ type: SignInMethodsDto })
  signIn!: SignInMethodsDto;
}
