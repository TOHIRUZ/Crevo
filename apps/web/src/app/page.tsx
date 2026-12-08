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
  return (
    <>
      <header className={s.header}>
        <div className={`${s.container} ${s.headerInner}`}>
          <Link href="/" className={s.logo} aria-label="Crevo, на главную">
            <span className={s.logoMark}>C</span>Crevo
          </Link>
          <nav className={s.nav} aria-label="Разделы">
            {nav.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
          <div className={s.headerActions}>
            <Link href="/browse" className={s.linkBtn}>
              Смотреть
            </Link>
            <Link href="/login" className={s.linkBtn}>
              Войти
            </Link>
            <Link href="/signup?as=creator" className={`${s.btn} ${s.btnSmall}`}>
              Стать автором
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={s.hero}>
          <div className={`${s.container} ${s.heroGrid}`}>
            <div>
              <p className={s.eyebrow}>Платформа подписок для авторов</p>
              <h1 className={s.heroTitle}>
                Закрытый контент любимых авторов <span className={s.accent}>по подписке</span>
              </h1>
              <p className={s.heroText}>
                Авторы публикуют видео, уроки и посты только для своих подписчиков и получают доход каждый месяц.
                Подписчики смотрят на телефоне, компьютере и телевизоре.
              </p>
              <div className={s.heroActions}>
                <a href="#featured" className={s.btn}>
                  Найти авторов
                </a>
                <Link href="/signup?as=creator" className={`${s.btn} ${s.btnGhost}`}>
                  Начать зарабатывать
                </Link>
              </div>
              <p className={s.heroNote}>
                Оплата картой Uzcard и Humo через {webProviders.map((p) => providerLabels[p]).join(' и ')}
              </p>
            </div>

            <div className={s.heroVisual} aria-hidden="true">
              <div className={s.mockCard}>
                <div className={s.mockCover} />
                <div className={s.mockBody}>
                  <div className={s.mockAvatar}>М</div>
                  <div className={s.mockName}>Мадина Фит</div>
                  <div className={s.mockMeta}>Фитнес · 5 100 подписчиков</div>
                  <div className={s.mockLocked}>
                    <span>🔒</span>
                    <div>
                      <strong>Тренировка на неделю</strong>
                      <small>Видео · 24 мин</small>
                    </div>
                  </div>
                  <div className={s.mockSubscribe}>Подписаться за 35 000 сум/мес</div>
                </div>
              </div>
              <div className={`${s.floatChip} ${s.chipTop}`}>+ 1 новый подписчик</div>
              <div className={`${s.floatChip} ${s.chipBottom}`}>Доход за месяц: 4,2 млн сум</div>
            </div>
          </div>
        </section>

        <section id="how" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>Как это работает</h2>
            <p className={s.sectionLead}>Три шага до закрытого контента</p>
            <ol className={s.steps}>
              {subscriberSteps.map((step, i) => (
                <li key={step.title} className={s.step}>
                  <span className={s.stepNum}>{i + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="creators" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>Авторам</h2>
            <p className={s.sectionLead}>Превратите аудиторию в ежемесячный доход</p>
            <div className={s.benefits}>
              {creatorBenefits.map((b) => (
                <article key={b.title} className={s.benefit}>
                  <span className={s.benefitIcon} aria-hidden="true">
                    {b.icon}
                  </span>
                  <h3>{b.title}</h3>
                  <p>{b.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="featured" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>Популярные авторы</h2>
            <p className={s.sectionLead}>Кулинария, спорт, образование, музыка и многое другое</p>
            <div className={s.creators}>
              {featuredCreators.map((c) => (
                <a key={c.handle} href="#" className={s.creator}>
                  <div
                    className={s.creatorCover}
                    style={{ background: `linear-gradient(135deg, hsl(${c.hue} 85% 60%), hsl(${c.hue + 40} 80% 45%))` }}
                  />
                  <div className={s.creatorBody}>
                    <div className={s.creatorAvatar} style={{ background: `hsl(${c.hue} 70% 45%)` }}>
                      {c.name[0]}
                    </div>
                    <h3>{c.name}</h3>
                    <p className={s.creatorHandle}>@{c.handle}</p>
                    <span className={s.tag}>{c.category}</span>
                    <div className={s.creatorFoot}>
                      <span>{c.subscribers} подписчиков</span>
                      <strong>от {c.price} сум</strong>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className={`${s.section} ${s.sectionAlt}`}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>Честные условия</h2>
            <p className={s.sectionLead}>Без абонентской платы и скрытых платежей</p>
            <div className={s.pricing}>
              <div className={s.priceCard}>
                <h3>Подписчикам</h3>
                <div className={s.priceBig}>0 сум</div>
                <p>Регистрация бесплатная. Вы платите только за подписки на выбранных авторов.</p>
                <ul>
                  <li>Отмена в любой момент</li>
                  <li>Доступ на всех устройствах</li>
                  <li>Напоминание перед списанием</li>
                </ul>
              </div>
              <div className={`${s.priceCard} ${s.priceCardAccent}`}>
                <h3>Авторам</h3>
                <div className={s.priceBig}>{pricing.commissionPercent}%</div>
                <p>Комиссия платформы с каждой оплаты. Цену подписки вы назначаете сами, от {pricing.minPriceSum} сум в месяц.</p>
                <ul>
                  <li>Без платы за размещение</li>
                  <li>Хостинг видео и защита включены</li>
                  <li>Выплаты на карту Uzcard и Humo</li>
                </ul>
              </div>
            </div>
            <p className={s.finePrint}>
              При оплате в приложениях для iPhone и Android дополнительно удерживается комиссия App Store или Google Play.
            </p>
          </div>
        </section>

        <section id="apps" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>На всех экранах</h2>
            <p className={s.sectionLead}>Одна подписка работает везде</p>
            <div className={s.platforms}>
              {platforms.map((p) => (
                <div key={p.name} className={s.platform}>
                  <h3>{p.name}</h3>
                  <p>{p.store}</p>
                  <small>{p.note}</small>
                </div>
              ))}
            </div>
            <p className={s.finePrint}>Приложения готовятся к публикации. Ссылки появятся после выхода в сторах.</p>
          </div>
        </section>

        <section id="faq" className={`${s.section} ${s.sectionAlt}`}>
          <div className={`${s.container} ${s.narrow}`}>
            <h2 className={s.sectionTitle}>Частые вопросы</h2>
            <div className={s.faq}>
              {faq.map((item) => (
                <details key={item.q} className={s.faqItem}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={s.cta}>
          <div className={`${s.container} ${s.ctaInner}`}>
            <h2>Ваш контент стоит того, чтобы за него платили</h2>
            <p>Создайте страницу автора за 5 минут и пригласите первых подписчиков.</p>
            <Link href="/signup?as=creator" className={`${s.btn} ${s.btnLight}`}>
              Создать страницу автора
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
            <p className={s.footerText}>Платформа подписок на закрытый контент. Ташкент, Узбекистан.</p>
          </div>
          <div className={s.footerCols}>
            <div>
              <h4>Платформа</h4>
              <a href="#how">Как это работает</a>
              <a href="#creators">Авторам</a>
              <a href="#pricing">Условия</a>
            </div>
            <div>
              <h4>Документы</h4>
              <a href="#">Пользовательское соглашение</a>
              <a href="#">Политика конфиденциальности</a>
              <a href="#">Правила контента</a>
            </div>
            <div>
              <h4>Поддержка</h4>
              <a href="#faq">Вопросы и ответы</a>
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
