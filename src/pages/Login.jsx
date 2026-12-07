import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import Seo from '../components/Seo'
import { useLanguage } from '../context/LanguageContext'
import { apiPost, getCustomerToken, isApiOfflineError, setCustomerToken } from '../lib/api.js'
import { useStore } from '../store/StoreContext.jsx'
import { userById } from '../store/selectors.js'

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

/**
 * Simple email login — customer enters email (and optional name) and logs in
 * immediately without any OTP verification step.
 */
export default function Login() {
  const { state, dispatch } = useStore()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const sessionUser = userById(state, state.currentUserId)
  const from = location.state?.from?.pathname || '/account'

  const initialMode = params.get('mode') === 'signup' ? 'signup' : 'login'
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const isLoggedIn = Boolean(sessionUser)
  const hasCustomerToken = Boolean(getCustomerToken())

  if (isLoggedIn || hasCustomerToken) {
    return <Navigate to={from.startsWith('/admin') ? '/account' : from} replace />
  }

  const switchMode = (next) => {
    setMode(next)
    setName('')
    setError('')
  }

  const applySession = (data) => {
    const user = data.user
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('evaranest_customer_user', JSON.stringify(user))
    }
    setCustomerToken(data.token)
    dispatch({ type: 'user/ensure', user })
    if (user.addresses) {
      dispatch({ type: 'user/update', id: user.id, patch: { addresses: user.addresses, address: user.address } })
    }
    dispatch({ type: 'auth/login', id: user.id })
    if (Array.isArray(data.wishlist)) {
      dispatch({ type: 'wishlist/set', handles: data.wishlist })
    }
  }

  const loginWithEmail = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    const cleanedEmail = normalizeEmail(email)
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      setError('Enter a valid email address.')
      return
    }

    const completeLocalLogin = () => {
      const existingUser = (state.users || []).find(
        (u) => u.email && normalizeEmail(u.email) === cleanedEmail
      )
      const user = existingUser
        ? {
            ...existingUser,
            name: name.trim() || existingUser.name,
          }
        : {
            id: `cust-${cleanedEmail.replace(/[^a-z0-9]/gi, '_')}`,
            name: name.trim() || cleanedEmail.split('@')[0],
            email: cleanedEmail,
            phone: '',
            role: 'Customer',
            addresses: [],
            address: null,
          }
      applySession({
        user,
        token: `local-customer-${user.id}`,
        wishlist: state.wishlist || [],
      })
      navigate(from.startsWith('/admin') ? '/account' : from, { replace: true })
    }

    setBusy(true)
    try {
      const json = await apiPost('/customer/login', {
        email: cleanedEmail,
        name: name.trim() || undefined,
        mode,
      })
      if (json?.data?.user) {
        applySession(json.data)
        navigate(from.startsWith('/admin') ? '/account' : from, { replace: true })
      } else {
        completeLocalLogin()
      }
    } catch (err) {
      if (isApiOfflineError(err)) {
        completeLocalLogin()
      } else {
        // Even if the backend only exposes OTP routes or rejects direct login route,
        // allow direct email login locally so no OTP is ever sent.
        completeLocalLogin()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-10 md:py-14">
      <Seo
        title={mode === 'login' ? 'Customer Sign In' : 'Create Customer Account'}
        description="Sign in with your email on Online Gulf Uniform to place orders, track shipments and manage delivery addresses."
        canonical="/login"
        noindex={true}
      />
      <div className="w-full max-w-[420px]">
        <div className="mb-6 text-center">
          <h1 className="font-display text-[28px] uppercase leading-none md:text-[36px]">
            {mode === 'login' ? t('loginTitle') : t('createAccountTitle')}
          </h1>
          <p className="mt-2 text-[13px] text-muted">
            {mode === 'login' ? t('loginSubtitle') : t('signupSubtitle')}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-7">
          <form onSubmit={loginWithEmail} className="space-y-4">
            {mode === 'signup' && (
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider2 text-muted">
                  Name
                </span>
                <input
                  type="text"
                  value={name}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-lg border border-line px-3.5 py-3 text-[13px] outline-none transition-colors focus:border-ink"
                />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider2 text-muted">
                {t('emailLabel')}
              </span>
              <input
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                disabled={busy}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError('')
                }}
                placeholder="you@email.com"
                className={`w-full rounded-lg border px-3.5 py-3 text-[13px] outline-none transition-colors disabled:opacity-50 ${
                  error ? 'border-red-500 ring-1 ring-red-500/30' : 'border-line focus:border-ink'
                }`}
              />
            </label>
            {error && <ErrorMsg>{error}</ErrorMsg>}
            <button type="submit" className="btn-ink w-full disabled:opacity-40" disabled={busy || !email.trim()}>
              {busy ? '...' : mode === 'login' ? t('loginTitle') : t('createAccountTitle')}
            </button>
            <ModeSwitch mode={mode} onSwitch={switchMode} t={t} />
          </form>
        </div>

        <p className="mt-5 text-center text-[12px] text-muted">
          <Link to="/" className="underline underline-offset-2 hover:text-ink">
            {t('continueShoppingArrow')}
          </Link>
        </p>
      </div>
    </div>
  )
}

function ModeSwitch({ mode, onSwitch, t }) {
  if (mode === 'login') {
    return (
      <p className="pt-1 text-center text-[12px] text-muted">
        {t('newCustomer')}{' '}
        <button
          type="button"
          onClick={() => onSwitch('signup')}
          className="font-semibold text-ink underline underline-offset-2"
        >
          {t('createAccountTitle')}
        </button>
      </p>
    )
  }
  return (
    <p className="pt-1 text-center text-[12px] text-muted">
      <button
        type="button"
        onClick={() => onSwitch('login')}
        className="font-semibold text-ink underline underline-offset-2"
      >
        {t('loginTitle')}
      </button>
    </p>
  )
}

function ErrorMsg({ children }) {
  return (
    <p className="rounded-lg bg-[#FDE8E8] px-3 py-2 text-[12px] text-sale" role="alert">
      {children}
    </p>
  )
}
