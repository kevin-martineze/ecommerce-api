import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from '@shared/config/env';
import { AllExceptionsFilter } from '@shared/filters/all-exceptions.filter';
import { FrontSecretGuard } from '@shared/guards/front-secret.guard';
import { AiModule } from '@shared/ai/ai.module';
import { MailModule } from '@shared/mail/mail.module';
import { DomainProviderModule } from '@shared/domains/domain-provider.module';
import { PaymentsModule } from '@shared/payments/payments.module';
import { StorageModule } from '@shared/storage/storage.module';
import { AssistantModule } from '@modules/assistant/assistant.module';
import { AuthModule } from '@modules/auth/auth.module';
import { CatalogModule } from '@modules/catalog/catalog.module';
import { CommerceModule } from '@modules/commerce/commerce.module';
import { ContentModule } from '@modules/content/content.module';
import { DomainsModule } from '@modules/domains/domains.module';
import { GeoModule } from '@modules/geo/geo.module';
import { HealthModule } from '@modules/health/health.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { OrdersModule } from '@modules/orders/orders.module';
import { StorePaymentsModule } from '@modules/payments/payments.module';
import { PlatformModule } from '@modules/platform/platform.module';
import { StorefrontModule } from '@modules/storefront/storefront.module';
import { SupportModule } from '@modules/support/support.module';
import { TeamModule } from '@modules/team/team.module';
import { PrismaModule } from '@db/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Sin esto, un typo en una variable se descubre en la primera petición
      // que la usa, no al arrancar.
      validate: validateEnv,
    }),

    /**
     * Límite por IP.
     *
     * El techo global es holgado a propósito: lo que de verdad hay que acotar
     * son los endpoints públicos —crear pedido, validar cupón, pedir aviso de
     * reposición— y cada uno declara su propio `@Throttle`. Un techo global
     * agresivo estorbaría al panel, donde la dueña de la tienda dispara muchas
     * peticiones desde una sola IP en pocos segundos.
     */
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),

    PrismaModule,
    StorageModule,
    MailModule,
    AiModule,
    PaymentsModule,
    DomainProviderModule,
    AuthModule,
    AssistantModule,
    CatalogModule,
    ContentModule,
    CommerceModule,
    DomainsModule,
    GeoModule,
    StorefrontModule,
    OrdersModule,
    PlatformModule,
    StorePaymentsModule,
    TeamModule,
    SupportModule,
    NotificationsModule,
    HealthModule,
  ],
  providers: [
    // Primero la puerta de la infraestructura y después el límite de tráfico:
    // a quien no debería estar llamando no se le gasta cuota de nadie.
    { provide: APP_GUARD, useClass: FrontSecretGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
