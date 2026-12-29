'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, creatorPath, formatSum } from '../../../lib/api';
import { intlLocale, useT } from '../../../lib/i18n';
import type { HomeCreator } from '../../../lib/seo';
import { Avatar } from '../_site/Avatar';
import { LangSwitch } from '../_site/LangSwitch';
import { compactNumber, plural, type WatchItem } from '../_watch/format';
import {
  ChevronIcon,
  MailIcon,
  PhoneIcon,
  ResumeIcon,
  SearchIcon,
  SparkIcon,
} from '../_watch/icons';
import { useSession } from '../_watch/session';
import { VideoCard } from '../_watch/VideoCard';
import c from '../_watch/cards.module.css';
import {
  contacts,
  creatorBenefits,
  faq,
  nav,
  platforms,
  pricing,
  subscriberSteps,
  topics,
} from './content';
import s from '../page.module.css';

type Props = {
  /** Популярные авторы и новые публикации глазами гостя (с сервера). */
  creators: HomeCreator[];
  posts: WatchItem[];
};

/**
 * Главная crevo.uz. Сначала зрителю: поиск, темы, «Продолжить просмотр» для вошедших,
 * популярные авторы и новые публикации. Ниже блок для авторов: доход, условия, выплаты.
 */
export function Home({ creators, posts }: Props) {
  const t = useT();
  const { signedIn, session } = useSession();
  const isCreator = Boolean(session?.me.creatorProfile);

  // Вошедшим: свои полки и новые публикации с их доступом (у гостя всё закрыто).
  const [mine, setMine] = useState<{
    resume: WatchItem[];
    fresh: WatchItem[];
    posts: WatchItem[] | null;
  }>({ resume: [], fresh: [], posts: null });
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    const get = (path: string) =>
      api<{ items: WatchItem[] }>(path, { auth: true })
        .then((r) => r.items)
        .catch(() => null);
    void Promise.all([
      get('/me/continue?limit=4'),
      get('/me/new?limit=4'),
      get('/explore?limit=8'),
    ]).then(([resume, fresh, latest]) => {
      if (cancelled) return;
      setMine({
        resume: resume ?? [],
        fresh: fresh ?? [],
        posts: latest,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  const latest = mine.posts ?? posts;
  // Ровные ряды по 4 на компьютере: 6 авторов -> 4, 9 -> 8.
  const shownCreators =
    creators.length > 4
      ? creators.slice(0, creators.length - (creators.length % 4))
      : creators;

  return (
    <>
      <header className={s.header}>
        <div className={`${s.container} ${s.headerInner}`}>
          <Link href="/" className={s.logo} aria-label={t('Crevo, на главную')}>
            <span className={s.logoMark}>C</span>
            <span className={s.logoText}>Crevo</span>
          </Link>
          <nav className={s.nav} aria-label={t('Разделы')}>
            {nav.map((item) => (
              <a key={item.href} href={item.href}>
                {t(item.label)}
              </a>
            ))}
          </nav>
          <div className={s.headerActions}>
            <LangSwitch className={s.headerLang} />
            <Link
              href="/browse"
              className={s.iconBtn}
              aria-label={t('Поиск')}
              title={t('Поиск')}
            >
              <SearchIcon size={20} />
            </Link>
            {signedIn ? (
              <Link href="/browse" className={`${s.linkBtn} ${s.hideNarrow}`}>
                {t('Смотреть')}
              </Link>
            ) : (
              <Link href="/login" className={s.linkBtn}>
                {t('Войти')}
              </Link>
            )}
            {isCreator ? (
              <Link href="/studio" className={`${s.btn} ${s.btnSmall}`}>
                {t('Студия')}
              </Link>
            ) : (
              <Link
                href="/signup?as=creator"
                className={`${s.btn} ${s.btnSmall}`}
              >
                {t('Стать автором')}
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className={s.hero}>
          <div className={`${s.container} ${s.heroInner}`}>
            <h1 className={s.heroTitle}>
              {t('Закрытый контент любимых авторов')}{' '}
              <span className={s.accent}>{t('по подписке')}</span>
            </h1>
            <p className={s.heroText}>
              {t(
                'Видео, уроки и посты, которых нет в открытых соцсетях. Смотрите на телефоне, компьютере и телевизоре.',
              )}
            </p>
            <HeroSearch />
            <div className={s.topics} aria-label={t('Популярные темы')}>
              {topics.map((topic) => (
                <Link
                  key={topic}
                  href={`/browse?q=${encodeURIComponent(t(topic))}`}
                  className={s.topic}
                >
                  {t(topic)}
                </Link>
              ))}
            </div>
            <p className={s.heroNote}>
              {t('Оплата картой Uzcard и Humo через {0}', 'Payme и Click')}
              <span className={s.heroNoteSep}>·</span>
              <a href="#creators" className={s.heroCreatorLink}>
                {t('Вы автор? Зарабатывайте на подписках')} →
              </a>
            </p>
          </div>
        </section>

        {mine.fresh.length > 0 && (
          <Shelf
            icon={<SparkIcon size={22} />}
            title={t('Новое от ваших авторов')}
            more={{ href: '/new', label: t('Все') }}
          >
            <div className={c.shelfGrid}>
              {mine.fresh.map((post) => (
                <VideoCard key={post.id} post={post} />
              ))}
            </div>
          </Shelf>
        )}

        {mine.resume.length > 0 && (
          <Shelf
            icon={<ResumeIcon size={22} />}
            title={t('Продолжить просмотр')}
            more={{ href: '/continue', label: t('Все') }}
          >
            <div className={c.shelfGrid}>
              {mine.resume.map((post) => (
                <VideoCard key={post.id} post={post} />
              ))}
            </div>
          </Shelf>
        )}

        {creators.length > 0 && (
          <Shelf
            id="popular"
            title={t('Популярные авторы')}
            lead={t('Подпишитесь на тех, кто вам интересен')}
          >
            <div className={s.creatorRow}>
              {shownCreators.map((creator) => (
                <CreatorCard key={creator.id} creator={creator} />
              ))}
            </div>
          </Shelf>
        )}

        {latest.length > 0 && (
          <Shelf
            id="new"
            title={t('Новые публикации')}
            lead={t('Открытые смотрите бесплатно, закрытые по подписке')}
            more={{ href: '/browse', label: t('Смотреть все') }}
          >
            <div className={s.postGrid}>
              {latest.map((post) => (
                <VideoCard key={post.id} post={post} />
              ))}
            </div>
            <Link
              href="/browse"
              className={`${s.btn} ${s.btnGhost} ${s.moreBtn}`}
            >
              {t('Смотреть все публикации')}
            </Link>
          </Shelf>
        )}

        <section id="how" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('Как это работает')}</h2>
            <p className={s.sectionLead}>
              {t('Три шага до закрытого контента')}
            </p>
            <ol className={s.steps}>
              {subscriberSteps.map((step, i) => (
                <li key={step.title} className={s.step}>
                  <span className={s.stepNum}>{i + 1}</span>
                  <div>
                    <h3>{t(step.title)}</h3>
                    <p>{t(step.text)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="creators" className={s.section}>
          <div className={`${s.container} ${s.creatorsGrid}`}>
            <div>
              <p className={s.eyebrow}>{t('Авторам')}</p>
              <h2 className={s.creatorsTitle}>
                {t('Превратите аудиторию в ежемесячный доход')}
              </h2>
              <p className={s.creatorsLead}>
                {t(
                  'Публикуйте видео, уроки и посты для подписчиков. Цену подписки назначаете вы, деньги приходят на карту Uzcard или Humo.',
                )}
              </p>
              <ul className={s.benefits}>
                {creatorBenefits.map((b) => (
                  <li key={b.title} className={s.benefit}>
                    <span className={s.benefitIcon} aria-hidden="true">
                      {b.icon}
                    </span>
                    <div>
                      <h3>{t(b.title)}</h3>
                      <p>{t(b.text)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className={s.terms}>
                <div>
                  <strong>{pricing.commissionPercent}%</strong>
                  <span>{t('комиссия платформы с оплаты')}</span>
                </div>
                <div>
                  <strong>0 {t('сум')}</strong>
                  <span>{t('за размещение и хостинг видео')}</span>
                </div>
                <div>
                  <strong>{t('от {0}', pricing.minPriceSum)}</strong>
                  <span>{t('сум в месяц: цена подписки')}</span>
                </div>
              </div>
              <div className={s.creatorsActions}>
                {isCreator ? (
                  <Link href="/studio" className={s.btn}>
                    {t('Открыть студию')}
                  </Link>
                ) : (
                  <Link href="/signup?as=creator" className={s.btn}>
                    {t('Создать страницу автора')}
                  </Link>
                )}
                <a href="#faq" className={`${s.btn} ${s.btnGhost}`}>
                  {t('Вопросы и ответы')}
                </a>
              </div>
            </div>
            <IncomeCalculator />
          </div>
        </section>

        <section id="apps" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('На всех экранах')}</h2>
            <p className={s.sectionLead}>{t('Одна подписка работает везде')}</p>
            <div className={s.platforms}>
              {platforms.map((p) => (
                <div key={p.name} className={s.platform}>
                  <h3>{t(p.name)}</h3>
                  <p>{t(p.store)}</p>
                  <small>{t(p.note)}</small>
                </div>
              ))}
            </div>
            <p className={s.finePrint}>
              {t(
                'Приложения готовятся к публикации. Ссылки появятся после выхода в сторах.',
              )}
            </p>
          </div>
        </section>

        <section id="faq" className={s.section}>
          <div className={`${s.container} ${s.narrow}`}>
            <h2 className={s.sectionTitle}>{t('Частые вопросы')}</h2>
            <div className={s.faq}>
              {faq.map((item) => (
                <details key={item.q} className={s.faqItem}>
                  <summary>{t(item.q)}</summary>
                  <p>{t(item.a)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contacts" className={`${s.section} ${s.sectionAlt}`}>
          <div className={`${s.container} ${s.narrow}`}>
            <h2 className={s.sectionTitle}>{t('Связаться с нами')}</h2>
            <p className={s.sectionLead}>
              {t('Есть вопрос или предложение? Позвоните или напишите нам')}
            </p>
            <div className={s.contacts}>
              <a href={`tel:${contacts.phone}`} className={s.contact}>
                <span className={s.contactIcon}>
                  <PhoneIcon size={24} />
                </span>
                <span>
                  <small>{t('Телефон')}</small>
                  <strong>{contacts.phoneText}</strong>
                </span>
              </a>
              <a href={`mailto:${contacts.email}`} className={s.contact}>
                <span className={s.contactIcon}>
                  <MailIcon size={24} />
                </span>
                <span>
                  <small>{t('Почта')}</small>
                  <strong>{contacts.email}</strong>
                </span>
              </a>
            </div>
          </div>
        </section>

        <section className={s.cta}>
          <div className={`${s.container} ${s.ctaInner}`}>
            <h2>{t('Ваш контент стоит того, чтобы за него платили')}</h2>
            <p>
              {t(
                'Создайте страницу автора за 5 минут и пригласите первых подписчиков.',
              )}
            </p>
            <Link
              href={isCreator ? '/studio' : '/signup?as=creator'}
              className={`${s.btn} ${s.btnLight}`}
            >
              {isCreator ? t('Открыть студию') : t('Создать страницу автора')}
            </Link>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={`${s.container} ${s.footerInner}`}>
          <div>
            <div className={s.logo}>
              <span className={s.logoMark}>C</span>Crevo
            </div>
            <p className={s.footerText}>
              {t(
                'Платформа подписок на закрытый контент. Ташкент, Узбекистан.',
              )}
            </p>
          </div>
          <div className={s.footerCols}>
            <div>
              <h4>{t('Зрителям')}</h4>
              <Link href="/browse">{t('Смотреть')}</Link>
              <a href="#popular">{t('Популярные авторы')}</a>
              <a href="#how">{t('Как это работает')}</a>
            </div>
            <div>
              <h4>{t('Авторам')}</h4>
              <Link href="/signup?as=creator">{t('Стать автором')}</Link>
              <a href="#creators">{t('Условия')}</a>
              <Link href="/studio">{t('Студия')}</Link>
            </div>
            <div>
              <h4>{t('Поддержка')}</h4>
              <a href="#faq">{t('Вопросы и ответы')}</a>
              <a href="#contacts">{t('Связаться с нами')}</a>
              <a href="#">Telegram</a>
              <a href="#">Instagram</a>
            </div>
          </div>
        </div>
        <div className={`${s.container} ${s.footerBottom}`}>
          <span>© 2026 Crevo</span>
          <LangSwitch />
        </div>
      </footer>
    </>
  );
}

function Shelf({
  id,
  icon,
  title,
  lead,
  more,
  children,
}: {
  id?: string;
  icon?: ReactNode;
  title: string;
  lead?: string;
  more?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section id={id} className={s.shelf}>
      <div className={s.container}>
        <div className={s.shelfHead}>
          {icon && <span className={s.shelfIcon}>{icon}</span>}
          <div className={s.shelfTitles}>
            <h2>{title}</h2>
            {lead && <p>{lead}</p>}
          </div>
          {more && (
            <Link href={more.href} className={s.shelfMore}>
              {more.label}
              <ChevronIcon size={18} dir="right" />
            </Link>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Поиск по авторам и публикациям: ведёт на /browse?q=. */
function HeroSearch() {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const text = q.trim();
    router.push(text ? `/browse?q=${encodeURIComponent(text)}` : '/browse');
  }
  return (
    <form className={s.search} role="search" onSubmit={submit}>
      <SearchIcon size={22} />
      <input
        type="search"
        name="q"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('Найти автора, урок или видео')}
        aria-label={t('Найти автора, урок или видео')}
        enterKeyHint="search"
      />
      <button type="submit" className={`${s.btn} ${s.searchBtn}`}>
        {t('Найти')}
      </button>
    </form>
  );
}

function CreatorCard({ creator }: { creator: HomeCreator }) {
  const t = useT();
  const subs = creator.subscriberCount;
  const postsText = `${compactNumber(creator.postCount)} ${plural(creator.postCount, t('публикация'), t('публикации'), t('публикаций'))}`;
  const subsText =
    subs > 0
      ? `${compactNumber(subs)} ${plural(subs, t('подписчик'), t('подписчика'), t('подписчиков'))}`
      : null;
  return (
    <Link href={creatorPath(creator.handle)} className={s.creator}>
      <div
        className={s.creatorCover}
        style={
          creator.coverUrl
            ? {
                backgroundImage: `url("${creator.coverUrl}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      />
      <div className={s.creatorBody}>
        <span className={s.creatorAvatar}>
          <Avatar
            name={creator.displayName}
            url={creator.avatarUrl}
            size={56}
          />
        </span>
        <h3>{creator.displayName}</h3>
        <p className={s.creatorHandle}>@{creator.handle}</p>
        {creator.bio && <p className={s.creatorBio}>{creator.bio}</p>}
        <p className={s.creatorStats}>
          {subsText ? `${subsText} · ${postsText}` : postsText}
        </p>
        <div className={s.creatorFoot}>
          {creator.minPriceTiyin ? (
            <strong>{t('от {0}/мес', formatSum(creator.minPriceTiyin))}</strong>
          ) : (
            <strong>{t('Бесплатные публикации')}</strong>
          )}
          <span className={s.creatorGo}>{t('Открыть')}</span>
        </div>
      </div>
    </Link>
  );
}

const PRICES = [15_000, 25_000, 35_000, 50_000, 100_000];

/** Калькулятор дохода автора: подписчики × цена − комиссия платформы. */
function IncomeCalculator() {
  const t = useT();
  const [subs, setSubs] = useState(200);
  const [price, setPrice] = useState(25_000);
  const num = (n: number) =>
    new Intl.NumberFormat(intlLocale()).format(n).replace(/ /g, ' ');
  const income = Math.round(
    subs * price * (1 - pricing.commissionPercent / 100),
  );
  return (
    <div className={s.calc}>
      <h3>{t('Сколько можно заработать')}</h3>
      <label className={s.calcField}>
        <span>
          {t('Подписчиков')}
          <b>{num(subs)}</b>
        </span>
        <input
          type="range"
          min={10}
          max={3000}
          step={10}
          value={subs}
          onChange={(e) => setSubs(Number(e.target.value))}
        />
      </label>
      <div className={s.calcField}>
        <span>{t('Цена подписки в месяц')}</span>
        <div className={s.calcPrices} role="group">
          {PRICES.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === price}
              className={p === price ? s.calcPriceOn : undefined}
              onClick={() => setPrice(p)}
            >
              {num(p)}
            </button>
          ))}
        </div>
      </div>
      <div className={s.calcResult}>
        <span>{t('Ваш доход в месяц')}</span>
        <strong>{t('{0} сум', num(income))}</strong>
        <small>
          {t(
            'После комиссии платформы {0}%. Выплаты на карту Uzcard или Humo.',
            pricing.commissionPercent,
          )}
        </small>
      </div>
    </div>
  );
}
