// Правила доступа к постам. Чистые функции без БД: их легко тестировать и переиспользовать
// (лента, выдача медиа и лицензий DRM, пуш-уведомления).
import type {
  AccessReason,
  CourseAccess,
  CourseAccessReason,
  PostVisibility,
  Role,
  SubscriptionStatus,
} from '@crevo/shared';

/** ДОГАДКА: льготный период после неудачного продления, пока доступ сохраняется. */
export const PAST_DUE_GRACE_DAYS = 3;
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface Viewer {
  userId: string;
  role: Role;
  /** id профиля автора, если зритель сам автор. */
  creatorProfileId: string | null;
}

export interface SubscriptionForAccess {
  status: SubscriptionStatus;
  currentPeriodEnd: Date;
  tierLevel: number;
}

export interface PostForAccess {
  creatorId: string;
  visibility: PostVisibility;
  /** Уровень минимального тарифа, для visibility = tier. */
  minTierLevel?: number | null;
  /** Зритель купил этот пост отдельно: доступ навсегда, без подписки. */
  purchased?: boolean;
}

export interface AccessDecision {
  allowed: boolean;
  reason: AccessReason;
}

/** Даёт ли подписка доступ прямо сейчас, без учёта уровня тарифа. */
export function isSubscriptionEntitled(
  sub: SubscriptionForAccess,
  now: Date = new Date(),
): boolean {
  const end = sub.currentPeriodEnd.getTime();
  switch (sub.status) {
    case 'active':
    case 'canceled': // отменена, но оплаченный период ещё идёт
      return now.getTime() < end;
    case 'past_due':
      return now.getTime() < end + PAST_DUE_GRACE_DAYS * DAY_MS;
    case 'expired':
      return false;
  }
}

export function canViewPost(
  viewer: Viewer | null,
  post: PostForAccess,
  subscription: SubscriptionForAccess | null,
  now: Date = new Date(),
): AccessDecision {
  if (post.visibility === 'public') return { allowed: true, reason: 'public' };
  if (!viewer) return { allowed: false, reason: 'login_required' };
  if (viewer.role === 'admin') return { allowed: true, reason: 'admin' };
  if (viewer.creatorProfileId && viewer.creatorProfileId === post.creatorId) {
    return { allowed: true, reason: 'owner' };
  }
  if (post.purchased) return { allowed: true, reason: 'purchased' };
  if (!subscription || !isSubscriptionEntitled(subscription, now)) {
    return { allowed: false, reason: 'subscription_required' };
  }
  if (post.visibility === 'tier') {
    // Пост уровня tier без тарифа считаем ошибкой данных и не открываем (fail closed).
    if (
      post.minTierLevel == null ||
      subscription.tierLevel < post.minTierLevel
    ) {
      return { allowed: false, reason: 'higher_tier_required' };
    }
  }
  return { allowed: true, reason: 'subscribed' };
}

export interface CourseForAccess {
  creatorId: string;
  access: CourseAccess;
  /** Уровень минимального тарифа, для access = tier. */
  minTierLevel?: number | null;
  /** Зритель купил курс: доступ навсегда. */
  purchased?: boolean;
}

export interface CourseAccessDecision {
  allowed: boolean;
  reason: CourseAccessReason;
}

/**
 * Доступ к курсу целиком (ко всем урокам). Пробные уроки открыты всем отдельно, см. canViewLesson.
 * subscribers и tier работают как у постов; paid открывается только покупкой.
 */
export function canViewCourse(
  viewer: Viewer | null,
  course: CourseForAccess,
  subscription: SubscriptionForAccess | null,
  now: Date = new Date(),
): CourseAccessDecision {
  if (course.access === 'free') return { allowed: true, reason: 'public' };
  if (!viewer) return { allowed: false, reason: 'login_required' };
  if (viewer.role === 'admin') return { allowed: true, reason: 'admin' };
  if (viewer.creatorProfileId && viewer.creatorProfileId === course.creatorId)
    return { allowed: true, reason: 'owner' };
  if (course.purchased) return { allowed: true, reason: 'purchased' };
  if (course.access === 'paid')
    return { allowed: false, reason: 'purchase_required' };
  return canViewPost(
    viewer,
    {
      creatorId: course.creatorId,
      visibility: course.access,
      minTierLevel: course.minTierLevel,
    },
    subscription,
    now,
  );
}

/** Урок: пробный открыт всем, остальные по доступу к курсу. */
export function canViewLesson(
  lesson: { isPreview: boolean },
  course: CourseAccessDecision,
): CourseAccessDecision {
  if (course.allowed) return course;
  if (lesson.isPreview) return { allowed: true, reason: 'preview' };
  return course;
}

/** Сколько скачанное видео живёт в приложении без проверки на сервере. */
export const OFFLINE_MAX_DAYS = 30;

/**
 * До какого момента скачанный пост можно смотреть без интернета.
 * Подписчик: не дольше, чем действует подписка (с льготным периодом), и не дольше OFFLINE_MAX_DAYS.
 * Открытый пост, автор, админ: OFFLINE_MAX_DAYS. Приложение продлевает срок при проверке онлайн.
 */
export function offlineUntil(
  decision: AccessDecision,
  subscription: SubscriptionForAccess | null,
  now: Date = new Date(),
): Date | null {
  if (!decision.allowed) return null;
  const max = now.getTime() + OFFLINE_MAX_DAYS * DAY_MS;
  if (decision.reason !== 'subscribed' || !subscription) return new Date(max);
  const end =
    subscription.currentPeriodEnd.getTime() +
    (subscription.status === 'past_due' ? PAST_DUE_GRACE_DAYS * DAY_MS : 0);
  return new Date(Math.min(max, end));
}
