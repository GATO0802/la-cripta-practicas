'use client'

import { signOut } from 'next-auth/react'
import { LogOut, Radio, Snowflake } from 'lucide-react'

export function CriptaFooter({
  name,
  authenticated
}: {
  name: string
  authenticated: boolean
}) {
  return (
    <footer className="winter-footer mt-auto w-full shrink-0 rounded-2xl px-3 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-amber-200/20 bg-amber-100/[0.07] text-amber-100">
          <Snowflake className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold tracking-wide text-slate-100">
            La Cripta
          </p>
          <p className="truncate text-[10px] text-slate-400">
            {authenticated ? name : 'Modo invitado'}
          </p>
        </div>
        {authenticated ? (
          <button
            aria-label="Cerrar sesión"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-slate-300 transition hover:border-amber-200/25 hover:bg-amber-100/[0.08] hover:text-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
            onClick={() => signOut({ callbackUrl: '/' })}
            title="Cerrar sesión"
            type="button"
          >
            <LogOut className="size-4" aria-hidden="true" />
          </button>
        ) : (
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200/15 bg-emerald-200/[0.05] px-2 py-1 text-[9px] text-emerald-100/80">
            <Radio className="size-2.5 animate-pulse" aria-hidden="true" />
            AgentOS
          </span>
        )}
      </div>
    </footer>
  )
}
