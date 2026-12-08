'use client'

import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Chrome, Snowflake } from 'lucide-react'
import { signInWithGoogle } from '@/lib/googleSignIn'

export default function LoginScreen({
  oauthConfigured
}: {
  oauthConfigured: boolean
}) {
  const reduceMotion = useReducedMotion()
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const handleGoogleSignIn = async () => {
    if (!oauthConfigured) {
      setErrorMessage(
        'Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en agent-ui/.env.local.'
      )
      return
    }

    setIsSigningIn(true)
    try {
      await signInWithGoogle('/')
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
      )
      setIsSigningIn(false)
    }
  }

  return (
    <main className="winter-login-background relative grid min-h-dvh place-items-center overflow-hidden px-5 text-slate-50">
      <motion.section
        initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="winter-login-card relative z-10 w-full max-w-[380px] rounded-[28px] p-7 sm:p-9"
      >
        <div className="mb-7 flex items-center justify-center gap-3 text-amber-100">
          <Snowflake className="size-5" aria-hidden="true" />
          <span className="font-dmmono text-xs font-semibold tracking-[0.3em]">
            LA CRIPTA
          </span>
          <Snowflake className="size-5" aria-hidden="true" />
        </div>
        <p className="mb-6 text-center text-sm text-slate-300">
          Regístrate por primera vez o inicia sesión con tu cuenta de Google.
        </p>
        <button
          disabled={isSigningIn}
          className="winter-login-button group flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-4 font-medium transition duration-300 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-200 disabled:cursor-wait disabled:opacity-70"
          onClick={handleGoogleSignIn}
          type="button"
        >
          <Chrome className="size-5 transition-transform group-hover:rotate-[-8deg]" />
          {isSigningIn
            ? 'Conectando con Google...'
            : 'Crear cuenta o iniciar sesión con Google'}
        </button>
        {errorMessage && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-100"
          >
            {errorMessage}
          </p>
        )}
      </motion.section>
    </main>
  )
}
