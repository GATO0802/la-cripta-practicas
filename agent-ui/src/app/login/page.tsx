import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions, isGoogleOAuthConfigured } from '@/lib/authOptions'
import LoginScreen from '@/components/auth/LoginScreen'

export default async function LoginPage() {
  const session = await getServerSession(authOptions)
  if (session) redirect('/')

  return <LoginScreen oauthConfigured={isGoogleOAuthConfigured} />
}
