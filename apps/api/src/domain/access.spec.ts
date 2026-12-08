import {
  offlineUntil,
  canViewPost,
  isSubscriptionEntitled,
  type SubscriptionForAccess,
  type Viewer,
} from './access.js';
import { addMonth } from './billing.js';

const now = new Date('2026-06-15T12:00:00Z');
const day = 24 * 60 * 60 * 1000;
const fan: Viewer = {
  userId: 'u1',
  role: 'subscriber',
  creatorProfileId: null,
};
const sub = (
  over: Partial<SubscriptionForAccess> = {},
): SubscriptionForAccess => ({
  status: 'active',
  currentPeriodEnd: new Date(now.getTime() + 10 * day),
  tierLevel: 1,
  ...over,
});

describe('isSubscriptionEntitled', () => {
  it('ACTIVE внутри периода даёт доступ, после конца нет', () => {
    expect(isSubscriptionEntitled(sub(), now)).toBe(true);
    expect(
      isSubscriptionEntitled(
        sub({ currentPeriodEnd: new Date(now.getTime() - 1) }),
        now,
      ),
    ).toBe(false);
  });
  it('CANCELED сохраняет доступ до конца оплаченного периода', () => {
    expect(isSubscriptionEntitled(sub({ status: 'canceled' }), now)).toBe(true);
    expect(
      isSubscriptionEntitled(
        sub({
          status: 'canceled',
          currentPeriodEnd: new Date(now.getTime() - 1),
        }),
        now,
      ),
    ).toBe(false);
  });
  it('PAST_DUE даёт льготный период 3 дня', () => {
    expect(
      isSubscriptionEntitled(
        sub({
          status: 'past_due',
          currentPeriodEnd: new Date(now.getTime() - 2 * day),
        }),
        now,
      ),
    ).toBe(true);
    expect(
      isSubscriptionEntitled(
        sub({
          status: 'past_due',
          currentPeriodEnd: new Date(now.getTime() - 4 * day),
        }),
        now,
      ),
    ).toBe(false);
  });
  it('EXPIRED никогда не даёт доступ', () => {
    expect(isSubscriptionEntitled(sub({ status: 'expired' }), now)).toBe(false);
  });
});

describe('canViewPost', () => {
  const post = { creatorId: 'c1', visibility: 'subscribers' as const };
  const tierPost = {
    creatorId: 'c1',
    visibility: 'tier' as const,
    minTierLevel: 2,
  };

  it('публичный пост виден гостю', () => {
    expect(
      canViewPost(null, { creatorId: 'c1', visibility: 'public' }, null, now),
    ).toEqual({ allowed: true, reason: 'public' });
  });
  it('гостю закрытый пост недоступен', () => {
    expect(canViewPost(null, post, null, now).reason).toBe('login_required');
  });
  it('без подписки недоступен', () => {
    expect(canViewPost(fan, post, null, now).reason).toBe(
      'subscription_required',
    );
  });
  it('с активной подпиской доступен', () => {
    expect(canViewPost(fan, post, sub(), now).allowed).toBe(true);
  });
  it('купленный пост открыт без подписки, даже выше тарифа', () => {
    const bought = { ...tierPost, purchased: true };
    expect(canViewPost(fan, bought, null, now)).toEqual({
      allowed: true,
      reason: 'purchased',
    });
    expect(canViewPost(null, bought, null, now).allowed).toBe(false);
  });
  it('с истёкшей подпиской недоступен', () => {
    expect(canViewPost(fan, post, sub({ status: 'expired' }), now).reason).toBe(
      'subscription_required',
    );
  });
  it('тариф ниже требуемого не открывает пост, равный и выше открывают', () => {
    expect(canViewPost(fan, tierPost, sub({ tierLevel: 1 }), now).reason).toBe(
      'higher_tier_required',
    );
    expect(canViewPost(fan, tierPost, sub({ tierLevel: 2 }), now).allowed).toBe(
      true,
    );
    expect(canViewPost(fan, tierPost, sub({ tierLevel: 3 }), now).allowed).toBe(
      true,
    );
  });
  it('TIER без уровня закрыт (fail closed)', () => {
    expect(
      canViewPost(
        fan,
        { ...tierPost, minTierLevel: null },
        sub({ tierLevel: 99 }),
        now,
      ).allowed,
    ).toBe(false);
  });
  it('автор и админ видят всё', () => {
    expect(
      canViewPost(
        { userId: 'a', role: 'creator', creatorProfileId: 'c1' },
        tierPost,
        null,
        now,
      ).reason,
    ).toBe('owner');
    expect(
      canViewPost(
        { userId: 'x', role: 'admin', creatorProfileId: null },
        tierPost,
        null,
        now,
      ).reason,
    ).toBe('admin');
  });
  it('другой автор без подписки не видит', () => {
    expect(
      canViewPost(
        { userId: 'b', role: 'creator', creatorProfileId: 'c2' },
        post,
        null,
        now,
      ).allowed,
    ).toBe(false);
  });
});

describe('addMonth', () => {
  it('обычный месяц', () => {
    expect(addMonth(new Date('2026-03-10T08:00:00Z')).toISOString()).toBe(
      '2026-04-10T08:00:00.000Z',
    );
  });
  it('31 января -> последний день февраля', () => {
    expect(addMonth(new Date('2026-01-31T08:00:00Z')).toISOString()).toBe(
      '2026-02-28T08:00:00.000Z',
    );
    expect(addMonth(new Date('2028-01-31T08:00:00Z')).toISOString()).toBe(
      '2028-02-29T08:00:00.000Z',
    );
  });
  it('декабрь -> январь следующего года', () => {
    expect(addMonth(new Date('2026-12-15T00:00:00Z')).toISOString()).toBe(
      '2027-01-15T00:00:00.000Z',
    );
  });
});

describe('offlineUntil', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const day = 24 * 60 * 60 * 1000;
  it('подписчик: не дольше подписки, с льготным периодом для past_due', () => {
    const sub = {
      status: 'active' as const,
      currentPeriodEnd: new Date(now.getTime() + 5 * day),
      tierLevel: 1,
    };
    const yes = { allowed: true, reason: 'subscribed' as const };
    expect(offlineUntil(yes, sub, now)).toEqual(sub.currentPeriodEnd);
    expect(
      offlineUntil(yes, { ...sub, status: 'past_due' }, now)?.getTime(),
    ).toBe(sub.currentPeriodEnd.getTime() + 3 * day);
    const long = {
      ...sub,
      currentPeriodEnd: new Date(now.getTime() + 90 * day),
    };
    expect(offlineUntil(yes, long, now)?.getTime()).toBe(
      now.getTime() + 30 * day,
    );
  });
  it('открытый пост: 30 дней; закрытый: нельзя', () => {
    expect(
      offlineUntil({ allowed: true, reason: 'public' }, null, now)?.getTime(),
    ).toBe(now.getTime() + 30 * day);
    expect(
      offlineUntil(
        { allowed: false, reason: 'subscription_required' },
        null,
        now,
      ),
    ).toBeNull();
  });
});
