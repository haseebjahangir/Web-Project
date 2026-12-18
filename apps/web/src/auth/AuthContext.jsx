import { createContext, useContext, useEffect, useState } from 'react'
import { api, onDataChange, setToken } from '../lib/api.js'
import { forgetPushOnLogout, syncPushAfterLogin } from '../lib/push.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  const refresh = async () => {
    try {
      const { user } = await api.me()
      setUser(user)
    } catch {
      setUser(null)
    }
  }

  useEffect(() => {
    refresh().finally(() => setReady(true))
    // Verification status or strikes can change after any action; keep the user fresh.
    return onDataChange(() => refresh())
  }, [])

  const login = async (email, password) => {
    const { accessToken, user } = await api.login(email, password)
    setToken(accessToken)
    setUser(user)
    syncPushAfterLogin()
    return user
  }

  const register = async (data) => {
    const { accessToken, user } = await api.register(data)
    setToken(accessToken)
    setUser(user)
    return user
  }

  const logout = async () => {
    await forgetPushOnLogout() // while still signed in as them
    try { await api.logout() } catch { /* ignore */ }
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, ready, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

/** Where each role lands after logging in. */
export function homeFor(user) {
  if (!user) return '/browse'
  if ((user.role === 'PROVIDER' || user.role === 'ORGANIZATION') && !user.isVerified) return '/pending'
  return {
    ADMIN: '/admin',
    PROVIDER: '/provider',
    VOLUNTEER: '/volunteer',
    ORGANIZATION: '/browse',
    RECIPIENT: '/browse',
  }[user.role]
}
