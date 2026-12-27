import { Suspense } from 'react';
import { ChatPage } from './Chat';

export default function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <ChatPage params={params} />
    </Suspense>
  );
}
