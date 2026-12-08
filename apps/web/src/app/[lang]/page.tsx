'use client';

import { LangSwitch } from './_site/LangSwitch';
import { useT } from '../../lib/i18n';
import Link from 'next/link';
import type { PaymentProvider } from '@crevo/shared';
import {
  creatorBenefits,
  faq,
  featuredCreators,
  nav,
  platforms,
  pricing,
  subscriberSteps,
} from './_home/content';
import s from './page.module.css';

const providerLabels: Record<PaymentProvider, string> = {
  payme: 'Payme',
  click: 'Click',
  app_store: 'App Store',
  google_play: 'Google Play',
};

const webProviders: PaymentProvider[] = ['payme', 'click'];

export default function Home() {
  const t = useT();
  return (
    <>
      <header className={s.header}>
        <div className={`${s.container} ${s.headerInner}`}>
          <Link href="/" className={s.logo} aria-label={t('Crevo, на главную')}>
            <span className={s.logoMark}>C</span>Crevo
          </Link>
          <nav className={s.nav} aria-label={t('Разделы')}>
            {nav.map((item) => (
              <a key={item.href} href={item.href}>
                {t(item.label)}
              </a>
            ))}
          </nav>
          <div className={s.headerActions}>
            <LangSwitch />
            <Link href="/browse" className={s.linkBtn}>
              {t('Смотреть')}
            </Link>
            <Link href="/login" className={s.linkBtn}>
              {t('Войти')}
            </Link>
            <Link
              href="/signup?as=creator"
              className={`${s.btn} ${s.btnSmall}`}
            >
              {t('Стать автором')}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={s.hero}>
          <div className={`${s.container} ${s.heroGrid}`}>
            <div>
              <p className={s.eyebrow}>{t('Платформа подписок для авторов')}</p>
              <h1 className={s.heroTitle}>
                {t('Закрытый контент любимых авторов')}
                <span className={s.accent}>{t('по подписке')}</span>
              </h1>
              <p className={s.heroText}>
                {t(
                  'Авторы публикуют видео, уроки и посты только для своих подписчиков и получают доход каждый месяц. Подписчики смотрят на телефоне, компьютере и телевизоре.',
                )}
              </p>
              <div className={s.heroActions}>
                <a href="#featured" className={s.btn}>
                  {t('Найти авторов')}
                </a>
                <Link
                  href="/signup?as=creator"
                  className={`${s.btn} ${s.btnGhost}`}
                >
                  {t('Начать зарабатывать')}
                </Link>
              </div>
              <p className={s.heroNote}>
                {t(
                  'Оплата картой Uzcard и Humo через {0}',
                  webProviders.map((p) => providerLabels[p]).join(' и '),
                )}
              </p>
            </div>

            <div className={s.heroVisual} aria-hidden="true">
              <div className={s.mockCard}>
                <div className={s.mockCover} />
                <div className={s.mockBody}>
                  <div className={s.mockAvatar}>{t('М')}</div>
                  <div className={s.mockName}>{t('Мадина Фит')}</div>
                  <div className={s.mockMeta}>
                    {t('Фитнес · 5 100 подписчиков')}
                  </div>
                  <div className={s.mockLocked}>
                    <span>🔒</span>
                    <div>
                      <strong>{t('Тренировка на неделю')}</strong>
                      <small>{t('Видео · 24 мин')}</small>
                    </div>
                  </div>
                  <div className={s.mockSubscribe}>
                    {t('Подписаться за 35 000 сум/мес')}
                  </div>
                </div>
              </div>
              <div className={`${s.floatChip} ${s.chipTop}`}>
                {t('+ 1 новый подписчик')}
              </div>
              <div className={`${s.floatChip} ${s.chipBottom}`}>
                {t('Доход за месяц: 4,2 млн сум')}
              </div>
            </div>
          </div>
        </section>

        <section id="how" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('Как это работает')}</h2>
            <p className={s.sectionLead}>
              {t('Три шага до закрытого контента')}
            </p>
            <ol className={s.steps}>
              {subscriberSteps.map((step, i) => (
                <li key={t(step.title)} className={s.step}>
                  <span className={s.stepNum}>{i + 1}</span>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="creators" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('Авторам')}</h2>
            <p className={s.sectionLead}>
              {t('Превратите аудиторию в ежемесячный доход')}
            </p>
            <div className={s.benefits}>
              {creatorBenefits.map((b) => (
                <article key={t(b.title)} className={s.benefit}>
                  <span className={s.benefitIcon} aria-hidden="true">
                    {b.icon}
                  </span>
                  <h3>{t(b.title)}</h3>
                  <p>{t(b.text)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="featured" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('Популярные авторы')}</h2>
            <p className={s.sectionLead}>
              {t('Кулинария, спорт, образование, музыка и многое другое')}
            </p>
            <div className={s.creators}>
              {featuredCreators.map((c) => (
                <a key={c.handle} href="#" className={s.creator}>
                  <div
                    className={s.creatorCover}
                    style={{
                      background: `linear-gradient(135deg, hsl(${c.hue} 85% 60%), hsl(${c.hue + 40} 80% 45%))`,
                    }}
                  />
                  <div className={s.creatorBody}>
                    <div
                      className={s.creatorAvatar}
                      style={{ background: `hsl(${c.hue} 70% 45%)` }}
                    >
                      {c.name[0]}
                    </div>
                    <h3>{c.name}</h3>
                    <p className={s.creatorHandle}>@{c.handle}</p>
                    <span className={s.tag}>{t(c.category)}</span>
                    <div className={s.creatorFoot}>
                      <span>{t('{0} подписчиков', c.subscribers)}</span>
                      <strong>{t('от {0} сум', c.price)}</strong>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>{t('Честные условия')}</h2>
            <p className={s.sectionLead}>
              {t('Без абонентской платы и скрытых платежей')}
            </p>
            <div className={s.pricing}>
              <div className={s.priceCard}>
                <h3>{t('Подписчикам')}</h3>
                <div className={s.priceBig}>{t('0 сум')}</div>
                <p>
                  {t(
                    'Регистрация бесплатная. Вы платите только за подписки на выбранных авторов.',
                  )}
                </p>
                <ul>
                  <li>{t('Отмена в любой момент')}</li>
                  <li>{t('Доступ на всех устройствах')}</li>
                  <li>{t('Напоминание перед списанием')}</li>
                </ul>
              </div>
              <div className={`${s.priceCard} ${s.priceCardAccent}`}>
                <h3>{t('Авторам')}</h3>
                <div className={s.priceBig}>{pricing.commissionPercent}%</div>
                <p>
                  {t(
                    'Комиссия платформы с каждой оплаты. Цену подписки вы назначаете сами, от {0} сум в месяц.',
                    pricing.minPriceSum,
                  )}
                </p>
                <ul>
                  <li>{t('Без платы за размещение')}</li>
                  <li>{t('Хостинг видео и защита включены')}</li>
                  <li>{t('Выплаты на карту Uzcard и Humo')}</li>
                </ul>
              </div>
            </div>
            <p className={s.finePrint}>
              {t(
                'При оплате в приложениях для iPhone и Android дополнительно удерживается комиссия App Store или Google Play.',
              )}
            </p>
          </div>
        </section>

        <section id="apps" className={s.section}>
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

        <section id="faq" className={`${s.section} ${s.sectionAlt}`}>
          <div className={`${s.container} ${s.narrow}`}>
            <h2 className={s.sectionTitle}>{t('Частые вопросы')}</h2>
            <div className={s.faq}>
              {faq.map((item) => (
                <details key={t(item.q)} className={s.faqItem}>
                  <summary>{t(item.q)}</summary>
                  <p>{t(item.a)}</p>
                </details>
              ))}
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
              href="/signup?as=creator"
              className={`${s.btn} ${s.btnLight}`}
            >
              {t('Создать страницу автора')}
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
              <h4>{t('Платформа')}</h4>
              <a href="#how">{t('Как это работает')}</a>
              <a href="#creators">{t('Авторам')}</a>
              <a href="#pricing">{t('Условия')}</a>
            </div>
            <div>
              <h4>{t('Документы')}</h4>
              <a href="#">{t('Пользовательское соглашение')}</a>
              <a href="#">{t('Политика конфиденциальности')}</a>
              <a href="#">{t('Правила контента')}</a>
            </div>
            <div>
              <h4>{t('Поддержка')}</h4>
              <a href="#faq">{t('Вопросы и ответы')}</a>
              <a href="#">Telegram</a>
              <a href="#">Instagram</a>
            </div>
          </div>
        </div>
        <div className={`${s.container} ${s.footerBottom}`}>
          <span>© 2026 Crevo</span>
          <span>
            <b>RU</b> · <a href="#">O‘zbekcha</a>
          </span>
        </div>
      </footer>
    </>
  );
}
