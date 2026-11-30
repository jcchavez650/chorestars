import { HashRouter, Routes, Route, Link } from 'react-router-dom'

function Welcome() {
  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <p className="muted">Do chores. Earn stars. Get rewards.</p>
      <Link className="btn primary" to="/login">I'm a parent</Link>
      <Link className="btn" to="/kid-login">I'm a kid</Link>
    </main>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="*" element={<Welcome />} />
      </Routes>
    </HashRouter>
  )
}
