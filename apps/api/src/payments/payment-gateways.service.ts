import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors.js';
import {
  type CardGateway,
  type CardProvider,
  GatewayError,
  type GatewayMap,
  PAYMENT_GATEWAYS,
} from './gateway.js';

@Injectable()
export class PaymentGateways {
  constructor(@Inject(PAYMENT_GATEWAYS) private readonly map: GatewayMap) {}

  get(provider: CardProvider): CardGateway {
    const gw = this.map.get(provider);
    if (!gw)
      throw new ApiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'provider_not_configured',
        `Оплата через ${provider} пока не подключена`,
      );
    return gw;
  }

  /** Какие способы оплаты показывать на сайте. live=false: тестовый режим, деньги не списываются. */
  available() {
    return [...this.map.values()].map((g) => ({
      provider: g.provider,
      live: g.live,
    }));
  }
}

/** Ошибку провайдера при работе с картой превращаем в ответ API с понятным текстом. */
export function toApiError(err: unknown): unknown {
  if (!(err instanceof GatewayError)) return err;
  return err.transient
    ? new ApiError(HttpStatus.BAD_GATEWAY, 'provider_unavailable', err.message)
    : new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, err.code, err.message);
}
