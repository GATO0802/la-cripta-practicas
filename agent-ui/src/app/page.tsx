import Sidebar from '@/components/chat/Sidebar/Sidebar'
import { ChatArea } from '@/components/chat/ChatArea'
import { Suspense } from 'react'
import { getServerSession } from 'next-auth'
import { authOptions, isGoogleOAuthConfigured } from '@/lib/authOptions'

export default async function Home() {
  const session = await getServerSession(authOptions)

  return (
    <Suspense fallback={<div>Loading...</div>}>
      <div className="winter-background flex h-dvh min-h-0 overflow-hidden text-primary">
        <Sidebar
          authenticated={Boolean(session)}
          name={session?.user?.name ?? session?.user?.email ?? 'Invitado'}
        />
        <main className="flex h-dvh min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-2 sm:p-3">
          <ChatArea
            authenticated={Boolean(session)}
            googleOAuthConfigured={isGoogleOAuthConfigured}
          />
        </main>
      </div>
    </Suspense>
  )
}
