'use client';

import { LangSwitch } from '../_site/LangSwitch';
import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { creatorPath } from '../../../lib/api';
import { Avatar } from '../_site/Avatar';
import {
  CapIcon,
  CardIcon,
  ClockIcon,
  CloseIcon,
  HistoryIcon,
  HomeIcon,
  LiveIcon,
  MenuIcon,
  MessageIcon,
  PlusIcon,
  ResumeIcon,
  SparkIcon,
  SearchIcon,
  StudioIcon,
  SubsIcon,
  TvIcon,
  UserIcon,
} from './icons';
import { useSession } from './session';
import { SubscriptionNoticeBar } from './SubscriptionNotice';
import { useUnreadMessages } from './unread';
import s from './shell.module.css';

const MAIN = [
  { href: '/browse', label: 'Главная', short: 'Главная', icon: HomeIcon },
  { href: '/new', label: 'Новое', short: 'Новое', icon: SparkIcon },
  { href: '/feed', label: 'Подписки', short: 'Подписки', icon: SubsIcon },
  { href: '/courses', label: 'Курсы', short: 'Курсы', icon: CapIcon },
  { href: '/live', label: 'Прямые эфиры', short: 'Эфиры', icon: LiveIcon },
];
const LIBRARY = [
  {
    href: '/continue',
    label: 'Продолжить просмотр',
    short: 'Продолжить',
    icon: ResumeIcon,
  },
  {
    href: '/watch-later',
    label: 'Смотреть позже',
    short: 'Позже',
    icon: ClockIcon,
  },
  { href: '/history', label: 'История', short: 'История', icon: HistoryIcon },
];

const WIDE = '(min-width: 1280px)';

/**
 * Каркас зрителя в стиле видеоплатформы: шапка с поиском, боковое меню
 * (широкое на больших экранах, узкая полоса на средних, выезжающее на телефоне)
 * и нижняя панель вкладок на телефоне.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // Адрес страницы известен только при запросе: каркас рендерится внутри Suspense.
  return (
    <Suspense fallback={null}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const { signedIn, session } = useSession();
  const unread = useUnreadMessages(signedIn === true);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Переход на другую страницу закрывает выезжающее меню и поиск на телефоне.
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setDrawer(false);
    setSearchOpen(false);
  }

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  function toggleMenu() {
    if (window.matchMedia(WIDE).matches) setCollapsed((c) => !c);
    else setDrawer((d) => !d);
  }

  const isActive = (href: string) =>
    pathname === href ||
    (href !== '/browse' && pathname.startsWith(`${href}/`)) ||
    // Страницы курса и урока относятся к разделу «Курсы».
    (href === '/courses' &&
      (pathname.startsWith('/course/') || pathname.startsWith('/lesson/')));
  const me = session?.me;
  const isCreator = Boolean(me?.creatorProfile);
  const makesCourses = me?.creatorProfile?.studioMode === 'courses';

  const nav = (
    <nav className={s.navList} aria-label={t('Разделы')}>
      {MAIN.map((item) => (
        <NavItem
          key={item.href}
          {...item}
          active={isActive(item.href)}
          count={item.href === '/new' ? session?.newCount : undefined}
        />
      ))}
      <div className={s.sep} />
      <div className={s.navHeading}>{t('Вы')}</div>
      <NavItem
        href="/messages"
        label={t('Сообщения')}
        icon={MessageIcon}
        active={isActive('/messages')}
        count={unread}
      />
      {LIBRARY.map((item) => (
        <NavItem key={item.href} {...item} active={isActive(item.href)} />
      ))}
      <NavItem
        href="/account"
        label={t('Подписки и оплата')}
        icon={CardIcon}
        active={isActive('/account')}
      />
      {session && session.subs.length > 0 && (
        <>
          <div className={s.sep} />
          <div className={s.navHeading}>{t('Мои авторы')}</div>
          {session.subs.map((sub) => (
            <Link
              key={sub.id}
              href={creatorPath(sub.creator.handle)}
              className={`${s.navItem} ${pathname === `/c/${sub.creator.handle}` ? s.navActive : ''}`}
            >
              <Avatar
                name={sub.creator.displayName}
                url={sub.creator.avatarUrl}
                size={26}
              />
              <span className={s.navText}>{sub.creator.displayName}</span>
            </Link>
          ))}
        </>
      )}
      <div className={s.sep} />
      {isCreator && (
        <NavItem
          href="/studio"
          label={t('Кабинет автора')}
          icon={StudioIcon}
          active={isActive('/studio')}
        />
      )}
      <NavItem
        href="/tv"
        label={t('Смотреть на ТВ')}
        icon={TvIcon}
        active={isActive('/tv')}
      />
      <LangSwitch className={s.navLang} />
      {signedIn === false && (
        <div className={s.navSignin}>
          <span>
            {t(
              'Войдите, чтобы подписываться на авторов, сохранять видео и продолжать с того же места.',
            )}
          </span>
          <Link
            href={`/login?next=${encodeURIComponent(pathname)}`}
            className={s.signinBtn}
          >
            <UserIcon size={20} /> {t('Войти')}
          </Link>
        </div>
      )}
      <div className={s.navFoot}>
        <Link href="/">{t('О Crevo')}</Link> ·{' '}
        <Link href="/signup?as=creator">{t('Авторам')}</Link>
        <div>© Crevo</div>
      </div>
    </nav>
  );

  return (
    <div className={`${s.app} ${collapsed ? s.collapsed : ''}`}>
      <header className={s.top}>
        <div className={s.topLeft}>
          <button
            type="button"
            className={s.iconBtn}
            onClick={toggleMenu}
            aria-label={t('Меню')}
          >
            <MenuIcon />
          </button>
          <Link
            href="/browse"
            className={s.logo}
            aria-label={t('Crevo, главная')}
          >
            <span className={s.mark}>C</span>
            <span className={s.logoText}>Crevo</span>
          </Link>
        </div>

        <Suspense fallback={<div className={s.search} />}>
          <SearchBox open={searchOpen} onClose={() => setSearchOpen(false)} />
        </Suspense>

        <div className={s.topRight}>
          <button
            type="button"
            className={`${s.iconBtn} ${s.searchToggle}`}
            onClick={() => setSearchOpen(true)}
            aria-label={t('Поиск')}
          >
            <SearchIcon />
          </button>
          {signedIn === true && (
            <Link
              href="/messages"
              className={`${s.iconBtn} ${s.messagesBtn}`}
              aria-label={
                unread
                  ? t('Сообщения, непрочитанных: {0}', unread)
                  : t('Сообщения')
              }
              title={t('Сообщения')}
            >
              <MessageIcon size={22} />
              {unread > 0 && (
                <span className={s.messagesBadge}>
                  {unread > 50 ? '50+' : unread}
                </span>
              )}
            </Link>
          )}
          {isCreator && (
            <Link
              href={makesCourses ? '/studio/course' : '/studio/post'}
              className={s.createBtn}
              title={makesCourses ? t('Новый курс') : t('Новая публикация')}
            >
              <PlusIcon size={20} />
              <span>{t('Создать')}</span>
            </Link>
          )}
          {signedIn === true && (
            <Link
              href="/account"
              className={s.me}
              title={me?.user.displayName ?? t('Кабинет')}
            >
              <Avatar name={me?.user.displayName ?? '·'} url={null} size={34} />
            </Link>
          )}
          {signedIn === false && (
            <Link
              href={`/login?next=${encodeURIComponent(pathname)}`}
              className={s.signinBtn}
            >
              <UserIcon size={20} /> {t('Войти')}
            </Link>
          )}
        </div>
      </header>

      <div className={s.body}>
        <aside className={s.side}>{nav}</aside>
        <aside className={s.rail} aria-label={t('Разделы')}>
          {[...MAIN, LIBRARY[1]].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`${s.railItem} ${isActive(item.href) ? s.railActive : ''}`}
            >
              <item.icon size={22} />
              <span>{t(item.short)}</span>
            </Link>
          ))}
        </aside>
        <div
          className={`${s.drawerWrap} ${drawer ? s.drawerOpen : ''}`}
          aria-hidden={!drawer}
        >
          <div className={s.scrim} onClick={() => setDrawer(false)} />
          <aside className={s.drawer}>
            <div className={s.drawerHead}>
              <button
                type="button"
                className={s.iconBtn}
                onClick={() => setDrawer(false)}
                aria-label={t('Закрыть меню')}
              >
                <MenuIcon />
              </button>
              <Link href="/browse" className={s.logo}>
                <span className={s.mark}>C</span>
                <span>Crevo</span>
              </Link>
            </div>
            {nav}
          </aside>
        </div>
        <main className={s.main}>
          {/* Переписка занимает ровно высоту экрана: плашка сдвинула бы поле ввода за край. */}
          {!/^(\/uz)?\/messages(\/|$)/.test(pathname) && (
            <SubscriptionNoticeBar />
          )}
          {children}
        </main>
      </div>

      <nav className={s.tabs} aria-label={t('Разделы')}>
        {/* Внизу на телефоне помещается пять вкладок: «Новое» и «История» остаются в меню. */}
        {[...MAIN.filter((item) => item.href !== '/new'), LIBRARY[1]].map(
          (item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`${s.tab} ${isActive(item.href) ? s.tabActive : ''}`}
            >
              <item.icon size={22} />
              <span>{t(item.short)}</span>
            </Link>
          ),
        )}
      </nav>
    </div>
  );
}

function NavItem({
  href,
  label,
  icon: I,
  active,
  count,
}: {
  href: string;
  label: string;
  icon: typeof HomeIcon;
  active: boolean;
  count?: number;
}) {
  const t = useT();
  return (
    <Link
      href={href}
      className={`${s.navItem} ${active ? s.navActive : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      <I size={22} />
      <span className={s.navText}>{t(label)}</span>
      {count ? (
        <span className={s.navCount}>{count > 50 ? '50+' : count}</span>
      ) : null}
    </Link>
  );
}

/** Поиск по названиям постов и именам авторов: ведёт на главную с ?q=. */
function SearchBox({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const current = pathname === '/browse' ? (params.get('q') ?? '') : '';
  const [q, setQ] = useState(current);
  const [prev, setPrev] = useState(current);
  if (prev !== current) {
    setPrev(current);
    setQ(current);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = q.trim();
    router.push(text ? `/browse?q=${encodeURIComponent(text)}` : '/browse');
  }

  return (
    <form
      className={`${s.search} ${open ? s.searchOpen : ''}`}
      onSubmit={submit}
      role="search"
    >
      <button
        type="button"
        className={`${s.iconBtn} ${s.searchBack}`}
        onClick={onClose}
        aria-label={t('Закрыть поиск')}
      >
        <CloseIcon />
      </button>
      <div className={s.searchField}>
        <SearchIcon size={18} className={s.searchLead} />
        <input
          className={s.searchInput}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Поиск видео, постов и авторов')}
          aria-label={t('Поиск')}
          autoFocus={open}
        />
        {q && (
          <button
            type="button"
            className={s.searchClear}
            onClick={() => setQ('')}
            aria-label={t('Очистить')}
          >
            <CloseIcon size={18} />
          </button>
        )}
      </div>
      <button type="submit" className={s.searchBtn} aria-label={t('Найти')}>
        <SearchIcon size={20} />
      </button>
    </form>
  );
}
