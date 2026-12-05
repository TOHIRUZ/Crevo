import type { PaymentProvider } from '@crevo/shared';

const webProviders: PaymentProvider[] = ['payme', 'click'];

export default function Home() {
  return (
    <main style={{ padding: 48, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Crevo</h1>
      <p>Подписки на закрытый контент авторов. Каркас сайта.</p>
      <p>Оплата на сайте: {webProviders.join(', ')}</p>
    </main>
  );
}
