'use client'

import { signIn } from 'next-auth/react'

const signInErrors: Record<string, string> = {
  AccessDenied:
    'Google no autorizó el acceso. Si la aplicación está en pruebas, agrega tu correo como usuario de prueba en Google Cloud.',
  Configuration:
    'Google OAuth no está configurado. Revisa GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en agent-ui/.env.local.',
  OAuthAccountNotLinked:
    'Ese correo ya está asociado a otra forma de inicio de sesión.',
  OAuthCallback:
    'Google rechazó la configuración. Revisa que la URI de redirección sea http://localhost:3000/api/auth/callback/google y que tu correo esté autorizado para probar la aplicación.',
  OAuthSignin:
    'No se pudo iniciar el acceso con Google. Revisa el ID y el secreto del cliente OAuth.',
  Verification:
    'Google no pudo verificar el acceso. Comprueba la configuración de OAuth e inténtalo de nuevo.'
}

export async function signInWithGoogle(callbackUrl: string) {
  const result = await signIn('google', {
    callbackUrl,
    redirect: false
  })

  if (!result) {
    throw new Error('Google no devolvió una respuesta de inicio de sesión.')
  }

  if (result.error) {
    throw new Error(
      signInErrors[result.error] ??
        `No se pudo iniciar sesión con Google (${result.error}).`
    )
  }

  if (!result.url) {
    throw new Error('Google no devolvió una dirección para continuar.')
  }

  window.location.assign(result.url)
}

export function getGoogleSignInError(errorCode: string) {
  return (
    signInErrors[errorCode] ??
    `No se pudo iniciar sesión con Google (${errorCode}).`
  )
}
