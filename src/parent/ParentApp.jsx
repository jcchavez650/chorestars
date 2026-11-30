import { useAuth } from '../auth/AuthProvider.jsx'

export default function ParentApp() {
  const { me } = useAuth()
  return <main className="screen"><h1>Hi {me?.display_name}!</h1></main>
}
