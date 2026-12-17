import { Module } from '@nestjs/common';

import { PublicCountriesController } from './controllers/public-countries.controller';

/** El catálogo de países, para quien todavía no tiene tienda. */
@Module({
  controllers: [PublicCountriesController],
})
export class GeoModule {}
