'use client'

import { useEffect, useState } from 'react'
import { getGoogleSignInError } from '@/lib/googleSignIn'

export default function GoogleOAuthErrorToast() {
  const [message, setMessage] = useState('')

  useEffect(() => {
    const url = new URL(window.location.href)
    const errorCode = url.searchParams.get('error')
    if (!errorCode) return

    setMessage(getGoogleSignInError(errorCode))
    url.searchParams.delete('error')
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    )
  }, [])

  if (!message) return null

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-x-4 top-4 z-[100] mx-auto flex max-w-xl items-start gap-4 rounded-xl border border-red-400/40 bg-[#24110f] px-4 py-3 text-sm text-red-100 shadow-2xl shadow-black/40"
    >
      <p className="flex-1">{message}</p>
      <button
        type="button"
        onClick={() => setMessage('')}
        className="rounded px-2 text-lg leading-5 text-red-100/80 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-200"
        aria-label="Cerrar aviso"
      >
        ×
      </button>
    </div>
  )
}
