'use client'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { TextArea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'
import useAIChatStreamHandler from '@/hooks/useAIStreamHandler'
import {
  getClipboardImages,
  validateChatAttachments
} from '@/lib/chatAttachments'
import { useQueryState } from 'nuqs'
import Icon from '@/components/ui/icon'
import {
  Chrome,
  FileText,
  Image as ImageIcon,
  Paperclip,
  X
} from 'lucide-react'
import { signInWithGoogle } from '@/lib/googleSignIn'

const ChatInput = ({
  authenticated,
  googleOAuthConfigured
}: {
  authenticated: boolean
  googleOAuthConfigured: boolean
}) => {
  const { chatInputRef } = useStore()

  const { handleStreamResponse } = useAIChatStreamHandler()
  const [selectedAgent] = useQueryState('agent')
  const [teamId] = useQueryState('team')
  const [inputMessage, setInputMessage] = useState('')
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isStreaming = useStore((state) => state.isStreaming)
  const messages = useStore((state) => state.messages)
  const [loginPromptDismissed, setLoginPromptDismissed] = useState(false)
  const sentMessageCount = messages.reduce(
    (count, message) => count + (message.role === 'user' ? 1 : 0),
    0
  )

  useEffect(() => {
    if (messages.length === 0) setLoginPromptDismissed(false)
  }, [messages.length])

  const handleSubmit = async () => {
    if (!inputMessage.trim() && selectedFiles.length === 0) return

    const currentMessage =
      inputMessage.trim() ||
      'Analiza los archivos adjuntos y responde en español.'
    const filesToSend = selectedFiles
    setInputMessage('')
    setSelectedFiles([])

    try {
      const formData = new FormData()
      formData.append('message', currentMessage)
      filesToSend.forEach((file) => formData.append('files', file, file.name))
      await handleStreamResponse(formData)
    } catch (error) {
      toast.error(
        `Error in handleSubmit: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  const handleFilesSelected = (files: ArrayLike<File> | null) => {
    if (!files) return

    const result = validateChatAttachments(selectedFiles, Array.from(files))
    result.errors.forEach((error) => toast.error(error))
    setSelectedFiles(result.files)
  }

  const continueAsGuest =
    !authenticated && sentMessageCount >= 2 && !loginPromptDismissed

  const handleGoogleSignIn = () => {
    if (!googleOAuthConfigured) {
      toast.error(
        'Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en agent-ui/.env.local para iniciar sesión.'
      )
      return
    }

    const callbackUrl = `${window.location.pathname}${window.location.search}`
    void signInWithGoogle(callbackUrl).catch((error: unknown) => {
      toast.error(
        error instanceof Error
          ? error.message
          : 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
      )
    })
  }

  return (
    <div className="relative mx-auto mb-1 w-full max-w-2xl font-geist">
      {continueAsGuest && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-100/15 bg-[#111c2a]/95 px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.22)]">
          <p className="min-w-0 flex-1 text-xs leading-5 text-slate-200/80">
            ¿Quieres iniciar sesión con Google? Es opcional; puedes seguir
            conversando como invitado.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-amber-200 px-3 py-2 text-xs font-medium text-slate-950 transition hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
              onClick={handleGoogleSignIn}
              type="button"
            >
              <Chrome className="size-4" aria-hidden="true" />
              Iniciar sesión
            </button>
            <button
              aria-label="Seguir sin iniciar sesión"
              className="flex size-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
              onClick={() => setLoginPromptDismissed(true)}
              title="Seguir sin iniciar sesión"
              type="button"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {selectedFiles.length > 0 && (
        <div
          className="mb-2 flex flex-wrap gap-2"
          aria-label="Archivos adjuntos"
        >
          {selectedFiles.map((file, index) => {
            const isImage = file.type.startsWith('image/')
            return (
              <div
                className="flex max-w-full items-center gap-2 rounded-lg border border-amber-100/15 bg-[#111c2a]/95 px-2.5 py-1.5 text-xs text-slate-200"
                key={`${file.name}-${file.lastModified}-${index}`}
              >
                {isImage ? (
                  <ImageIcon
                    className="size-4 shrink-0 text-amber-200"
                    aria-hidden="true"
                  />
                ) : (
                  <FileText
                    className="size-4 shrink-0 text-amber-200"
                    aria-hidden="true"
                  />
                )}
                <span className="max-w-48 truncate">{file.name}</span>
                <button
                  type="button"
                  aria-label={`Quitar ${file.name}`}
                  className="rounded p-0.5 text-slate-300 hover:bg-white/10 hover:text-white"
                  onClick={() =>
                    setSelectedFiles((currentFiles) =>
                      currentFiles.filter(
                        (_, currentIndex) => currentIndex !== index
                      )
                    )
                  }
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            )
          })}
        </div>
      )}
      <div className="flex items-end justify-center gap-x-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".avif,.bmp,.csv,.doc,.docx,.gif,.heic,.heif,.html,.jpeg,.jpg,.json,.md,.pdf,.png,.ppt,.pptx,.rtf,.tif,.tiff,.txt,.webp,.xls,.xlsx,.xml"
          className="sr-only"
          onChange={(event) => {
            handleFilesSelected(event.currentTarget.files)
            event.currentTarget.value = ''
          }}
          aria-label="Seleccionar archivos para adjuntar"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Adjuntar archivos o imágenes"
          title="Adjuntar archivos o imágenes"
          disabled={!(selectedAgent || teamId) || isStreaming}
          onClick={() => fileInputRef.current?.click()}
          className="shrink-0 rounded-xl text-amber-100 hover:bg-white/10 hover:text-white"
        >
          <Paperclip className="size-5" aria-hidden="true" />
        </Button>
        <TextArea
          placeholder={'Escribe un mensaje o adjunta archivos...'}
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          onPaste={(event) => {
            const pastedImages = getClipboardImages(event.clipboardData.items)
            if (pastedImages.length === 0) return
            event.preventDefault()
            handleFilesSelected(pastedImages)
          }}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing &&
              !e.shiftKey &&
              !isStreaming
            ) {
              e.preventDefault()
              handleSubmit()
            }
          }}
          className="winter-input w-full px-4 text-sm text-primary placeholder:text-slate-400 focus:border-amber-200/40 focus:ring-2 focus:ring-amber-200/10"
          disabled={!(selectedAgent || teamId)}
          ref={chatInputRef}
        />
        <Button
          onClick={handleSubmit}
          disabled={
            !(selectedAgent || teamId) ||
            (!inputMessage.trim() && selectedFiles.length === 0) ||
            isStreaming
          }
          size="icon"
          className="winter-send-button rounded-xl p-5 transition disabled:shadow-none"
        >
          <Icon type="send" color="primaryAccent" />
        </Button>
      </div>
    </div>
  )
}

export default ChatInput
