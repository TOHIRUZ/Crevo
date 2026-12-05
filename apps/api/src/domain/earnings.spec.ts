import { payoutCardBrand } from '@crevo/shared';
import {
  availableAt,
  earningsConfigFromEnv,
  maskCard,
  splitPayment,
} from './earnings.js';

describe('splitPayment', () => {
  it('удерживает 10% и отдаёт остальное автору', () => {
    expect(splitPayment(3_000_000, 1000)).toEqual({
      grossTiyin: 3_000_000,
      feeTiyin: 300_000,
      netTiyin: 2_700_000,
    });
  });

  it('округляет комиссию до тийина, сумма частей равна платежу', () => {
    const r = splitPayment(12_345, 1000);
    expect(r.feeTiyin).toBe(1235);
    expect(r.feeTiyin + r.netTiyin).toBe(12_345);
  });

  it('без комиссии всё автору', () => {
    expect(splitPayment(500, 0).netTiyin).toBe(500);
  });
});

describe('earningsConfigFromEnv', () => {
  it('значения по умолчанию', () => {
    expect(earningsConfigFromEnv({})).toEqual({
      feeBps: 1000,
      holdDays: 7,
      minPayoutTiyin: 5_000_000,
    });
  });

  it('читает переменные и отвергает мусор', () => {
    expect(earningsConfigFromEnv({ PLATFORM_FEE_BPS: '1500' }).feeBps).toBe(
      1500,
    );
    expect(() => earningsConfigFromEnv({ PLATFORM_FEE_BPS: '10%' })).toThrow();
    expect(() =>
      earningsConfigFromEnv({ PLATFORM_FEE_BPS: '20000' }),
    ).toThrow();
  });
});

describe('карты для выплат', () => {
  it('различает Uzcard и Humo', () => {
    expect(payoutCardBrand('8600 1234 5678 9012')).toBe('uzcard');
    expect(payoutCardBrand('9860123456789012')).toBe('humo');
    expect(payoutCardBrand('4111111111111111')).toBeNull();
    expect(payoutCardBrand('8600')).toBeNull();
  });

  it('маскирует номер', () => {
    expect(maskCard('8600123456789012')).toBe('8600 **** **** 9012');
  });

  it('срок доступности', () => {
    expect(availableAt(new Date('2026-01-01T00:00:00Z'), 7).toISOString()).toBe(
      '2026-01-08T00:00:00.000Z',
    );
  });
});
