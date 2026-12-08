import { useQueryState } from 'nuqs'
import { SessionEntry } from '@/types/os'
import { Button } from '../../../ui/button'
import useSessionLoader from '@/hooks/useSessionLoader'
import { deleteSessionAPI, renameSessionAPI } from '@/api/os'
import { useStore } from '@/store'
import { toast } from 'sonner'
import Icon from '@/components/ui/icon'
import { useState } from 'react'
import DeleteSessionModal from './DeleteSessionModal'
import useChatActions from '@/hooks/useChatActions'
import { truncateText, cn } from '@/lib/utils'

type SessionItemProps = SessionEntry & {
  isSelected: boolean
  currentSessionId: string | null
  onSessionClick: () => void
}
const SessionItem = ({
  session_name: title,
  session_id,
  isSelected,
  currentSessionId,
  onSessionClick
}: SessionItemProps) => {
  const [agentId] = useQueryState('agent')
  const [teamId] = useQueryState('team')
  const [dbId] = useQueryState('db_id')
  const [, setSessionId] = useQueryState('session')
  const authToken = useStore((state) => state.authToken)
  const { getSession } = useSessionLoader()
  const { selectedEndpoint, sessionsData, setSessionsData, mode } = useStore()
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [isSavingName, setIsSavingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(title)
  const { clearChat } = useChatActions()

  const handleGetSession = async () => {
    if (!(agentId || teamId || dbId)) return

    onSessionClick()
    const messages = await getSession(
      {
        entityType: mode,
        agentId,
        teamId,
        dbId: dbId ?? ''
      },
      session_id
    )
    if (messages === null) {
      setSessionId(null)
    } else if (messages !== undefined) {
      setSessionId(session_id)
    }
  }

  const handleDeleteSession = async () => {
    if (!(agentId || teamId || dbId)) return
    setIsDeleting(true)
    try {
      const response = await deleteSessionAPI(
        selectedEndpoint,
        dbId ?? '',
        session_id,
        authToken
      )

      if (response?.ok && sessionsData) {
        setSessionsData(sessionsData.filter((s) => s.session_id !== session_id))
        // If the deleted session was the active one, clear the chat
        if (currentSessionId === session_id) {
          setSessionId(null)
          clearChat()
        }
        toast.success('Session deleted')
      } else {
        const errorMsg = await response?.text()
        toast.error(
          `Failed to delete session: ${response?.statusText || 'Unknown error'} ${errorMsg || ''}`
        )
      }
    } catch (error) {
      toast.error(
        `Failed to delete session: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      setIsDeleteModalOpen(false)
      setIsDeleting(false)
    }
  }

  const handleRenameSession = async () => {
    const newName = nameDraft.trim()
    if (!newName) {
      toast.error('El nombre de la sesión no puede estar vacío.')
      return
    }
    if (!agentId && !teamId) return

    setIsSavingName(true)
    try {
      await renameSessionAPI(
        selectedEndpoint,
        session_id,
        newName,
        teamId ? 'team' : 'agent',
        dbId ?? '',
        authToken
      )
      setSessionsData(
        (currentSessions) =>
          currentSessions?.map((session) =>
            session.session_id === session_id
              ? { ...session, session_name: newName }
              : session
          ) ?? []
      )
      setIsRenaming(false)
      toast.success('Sesión renombrada.')
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'No se pudo renombrar la sesión.'
      )
    } finally {
      setIsSavingName(false)
    }
  }

  return (
    <>
      <div
        className={cn(
          'group flex min-h-11 w-full items-center justify-between rounded-xl border border-transparent px-3 py-2 transition-colors duration-200',
          isSelected
            ? 'cursor-default border-amber-100/15 bg-amber-100/[0.07]'
            : 'cursor-pointer bg-white/[0.025] hover:border-slate-200/10 hover:bg-white/[0.06]'
        )}
        onClick={handleGetSession}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isRenaming ? (
            <input
              autoFocus
              value={nameDraft}
              maxLength={200}
              aria-label="Nombre de la sesión"
              className="w-full rounded-md border border-primary/20 bg-background px-2 py-1 text-xs text-primary outline-none focus:border-amber-200/60"
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => setNameDraft(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') void handleRenameSession()
                if (event.key === 'Escape') {
                  setNameDraft(title)
                  setIsRenaming(false)
                }
              }}
            />
          ) : (
            <h4
              className={cn(
                'truncate text-xs font-medium text-slate-300',
                isSelected && 'text-amber-100'
              )}
            >
              {truncateText(title, 20)}
            </h4>
          )}
        </div>
        {isRenaming ? (
          <div className="flex shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Guardar nombre de sesión"
              disabled={isSavingName}
              onClick={(event) => {
                event.stopPropagation()
                void handleRenameSession()
              }}
            >
              <Icon type="save" size="xs" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Cancelar cambio de nombre"
              disabled={isSavingName}
              onClick={(event) => {
                event.stopPropagation()
                setNameDraft(title)
                setIsRenaming(false)
              }}
            >
              <Icon type="x" size="xs" />
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Renombrar sesión"
              onClick={(event) => {
                event.stopPropagation()
                setNameDraft(title)
                setIsRenaming(true)
              }}
            >
              <Icon type="edit" size="xs" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Eliminar sesión"
              onClick={(event) => {
                event.stopPropagation()
                setIsDeleteModalOpen(true)
              }}
            >
              <Icon type="trash" size="xs" />
            </Button>
          </div>
        )}
      </div>
      <DeleteSessionModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onDelete={handleDeleteSession}
        isDeleting={isDeleting}
      />
    </>
  )
}

export default SessionItem
