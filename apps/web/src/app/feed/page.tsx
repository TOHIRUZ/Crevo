import type { Metadata } from 'next';
import { SiteShell } from '../_site/SiteShell';
import { Feed } from './Feed';

export const metadata: Metadata = { title: 'Лента · Crevo' };

export default function FeedPage() {
  return (
    <SiteShell>
      <Feed />
    </SiteShell>
  );
}
