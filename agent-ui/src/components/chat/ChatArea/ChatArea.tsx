'use client'

import ChatInput from './ChatInput'
import MessageArea from './MessageArea'

const ChatArea = ({
  authenticated,
  googleOAuthConfigured
}: {
  authenticated: boolean
  googleOAuthConfigured: boolean
}) => {
  return (
    <section className="winter-chat-panel relative m-0 flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[24px] sm:rounded-[28px]">
      <MessageArea />
      <div className="sticky bottom-0 z-20 shrink-0 bg-gradient-to-t from-[#07101d] via-[#07101d]/95 to-transparent px-3 pb-3 pt-4 sm:px-6 sm:pb-5">
        <ChatInput
          authenticated={authenticated}
          googleOAuthConfigured={googleOAuthConfigured}
        />
      </div>
    </section>
  )
}

export default ChatArea
