import { useAuth } from '../auth/AuthProvider.jsx'

export default function KidApp() {
  const { me } = useAuth()
  return <main className="screen"><h1>Hi {me?.display_name}!</h1></main>
}
