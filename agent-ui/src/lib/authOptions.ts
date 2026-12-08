import type { NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim()
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim()

export const isGoogleOAuthConfigured = Boolean(
  googleClientId && googleClientSecret && nextAuthSecret
)

export const authOptions: NextAuthOptions = {
  providers:
    googleClientId && googleClientSecret
      ? [
          GoogleProvider({
            clientId: googleClientId,
            clientSecret: googleClientSecret
          })
        ]
      : [],
  secret: nextAuthSecret,
  session: {
    strategy: 'jwt'
  },
  pages: {
    signIn: '/login'
  }
}
