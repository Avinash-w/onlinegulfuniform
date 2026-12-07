import { createContext, useContext, useEffect, useMemo, useReducer, useState } from 'react'
import {
  apiGet,
  getAdminToken,
  getCustomerToken,
  isApiOfflineError,
  setAdminToken,
  setCustomerToken,
} from '../lib/api.js'
import { mergeContentDefaults } from './contentSeed.js'
import { reducer } from './reducer.js'
import { buildSeed } from './seed.js'
import { products as localCatalogue } from '../data/products.js'

const StoreContext = createContext(null)
const LOCAL_STORE_KEY = 'evaranest_local_state_v1'

const DEFAULT_LOCAL_COUPONS = [
  { code: 'GLOW10', type: 'percent', value: 10, minCart: 0, active: true },
  { code: 'FLAT200', type: 'flat', value: 200, minCart: 800, active: true },
  { code: 'UNIFORM15', type: 'percent', value: 15, minCart: 500, active: true },
]

function loadLocalPersistedState() {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(LOCAL_STORE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function getInitialState() {
  const seed = buildSeed()
  const persisted = loadLocalPersistedState()
  let cachedCustomerUser = null
  let cachedAdminUser = null
  try {
    if (typeof localStorage !== 'undefined') {
      const uStr = localStorage.getItem('evaranest_customer_user')
      if (uStr) cachedCustomerUser = JSON.parse(uStr)
      const aStr = localStorage.getItem('evaranest_admin_user')
      if (aStr) cachedAdminUser = JSON.parse(aStr)
    }
  } catch {}

  const initialUsers = [...(persisted?.users?.length ? persisted.users : seed.users || [])]
  if (cachedCustomerUser && !initialUsers.some((u) => u.id === cachedCustomerUser.id)) {
    initialUsers.push(cachedCustomerUser)
  }
  if (cachedAdminUser && !initialUsers.some((u) => u.id === cachedAdminUser.id)) {
    initialUsers.push(cachedAdminUser)
  }

  return {
    ...seed,
    content: mergeContentDefaults(seed.content),
    catalogReady: false,
    catalogue: seed.catalogue?.length ? seed.catalogue : localCatalogue,
    variants: seed.variants || [],
    categories: seed.categories || [],
    coupons: persisted?.coupons?.length ? persisted.coupons : (seed.coupons?.length ? seed.coupons : DEFAULT_LOCAL_COUPONS),
    orders: persisted?.orders ?? [],
    payments: persisted?.payments ?? [],
    shipments: persisted?.shipments ?? [],
    refunds: persisted?.refunds ?? [],
    users: initialUsers,
    wishlist: persisted?.wishlist ?? [],
    adminUserId: cachedAdminUser?.id || null,
    currentUserId: cachedCustomerUser?.id || null,
  }
}

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, getInitialState)
  const [catalogError, setCatalogError] = useState(null)

  useEffect(() => {
    try {
      localStorage.removeItem('evaranest.platform.v1')
      localStorage.removeItem('juneberry.platform.v1')
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    try {
      if (typeof localStorage === 'undefined') return
      const payload = {
        users: state.users,
        orders: state.orders,
        payments: state.payments,
        shipments: state.shipments,
        refunds: state.refunds,
        wishlist: state.wishlist,
        coupons: state.coupons,
      }
      localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(payload))
    } catch {
      /* ignore */
    }
  }, [state.users, state.orders, state.payments, state.shipments, state.refunds, state.wishlist, state.coupons])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const json = await apiGet('/bootstrap')
        if (cancelled) return
        const data = json.data ?? {}
        dispatch({
          type: 'catalog/hydrate',
          products: data.products ?? [],
          variants: data.variants ?? [],
          categories: data.categories ?? [],
          content: data.content ?? {},
          deletedProducts: data.deletedProducts ?? [],
        })
        if (Array.isArray(data.coupons) && data.coupons.length > 0) {
          dispatch({ type: 'coupons/set', coupons: data.coupons })
        }
        setCatalogError(null)
      } catch (err) {
        if (!cancelled) {
          if (!isApiOfflineError(err)) {
            setCatalogError(err?.message || 'Unable to load catalogue from API.')
          }
          dispatch({ type: 'catalog/markReady' })
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const token = getAdminToken()
    if (!token) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('evaranest_admin_user')
      return
    }
    if (String(token).startsWith('local-')) return

    let cancelled = false
    ;(async () => {
      try {
        const json = await apiGet('/auth/me', { auth: true })
        if (cancelled) return
        const user = json.data?.user
        if (user?.id) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('evaranest_admin_user', JSON.stringify(user))
          }
          dispatch({ type: 'user/ensure', user })
          dispatch({ type: 'admin/login', id: user.id })
          try {
            const [ordersJson, customersJson] = await Promise.all([
              apiGet('/orders', { auth: true }),
              apiGet('/customers', { auth: true }),
            ])
            if (cancelled) return
            dispatch({
              type: 'commerce/hydrate',
              orders: ordersJson.data?.orders ?? [],
              payments: ordersJson.data?.payments ?? [],
              shipments: ordersJson.data?.shipments ?? [],
              refunds: ordersJson.data?.refunds ?? [],
              users: customersJson.data?.users ?? undefined,
            })
          } catch {
            /* ignore */
          }
        }
      } catch (err) {
        if (isApiOfflineError(err)) return
        if (typeof localStorage !== 'undefined') localStorage.removeItem('evaranest_admin_user')
        setAdminToken(null)
        dispatch({ type: 'admin/logout' })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const token = getCustomerToken()
    if (!token) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('evaranest_customer_user')
      return
    }
    if (String(token).startsWith('local-')) return

    let cancelled = false
    ;(async () => {
      try {
        const json = await apiGet('/customer/me', { auth: 'customer' })
        if (cancelled) return
        const user = json.data?.user
        if (user?.id) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('evaranest_customer_user', JSON.stringify(user))
          }
          dispatch({ type: 'user/ensure', user })
          if (user.addresses) {
            dispatch({
              type: 'user/update',
              id: user.id,
              patch: { addresses: user.addresses, address: user.address },
            })
          }
          dispatch({ type: 'auth/login', id: user.id })
          try {
            const wish = await apiGet('/wishlist', { auth: 'customer' })
            if (!cancelled) {
              dispatch({ type: 'wishlist/set', handles: wish.data?.wishlist ?? [] })
            }
          } catch {
            /* ignore */
          }
          try {
            const ordersJson = await apiGet('/orders', { auth: 'customer' })
            if (!cancelled) {
              dispatch({
                type: 'commerce/hydrate',
                orders: ordersJson.data?.orders ?? [],
                payments: ordersJson.data?.payments ?? [],
                shipments: ordersJson.data?.shipments ?? [],
                refunds: ordersJson.data?.refunds ?? [],
              })
            }
          } catch {
            /* ignore */
          }
        } else {
          if (typeof localStorage !== 'undefined') localStorage.removeItem('evaranest_customer_user')
          setCustomerToken(null)
          dispatch({ type: 'auth/logout' })
        }
      } catch (err) {
        if (isApiOfflineError(err)) return
        if (typeof localStorage !== 'undefined') localStorage.removeItem('evaranest_customer_user')
        setCustomerToken(null)
        dispatch({ type: 'auth/logout' })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo(
    () => ({ state, dispatch, catalogError }),
    [state, catalogError]
  )
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}

export const aed = (n, lang = 'en') => {
  const val = Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  if (lang === 'ar') return `${val} د.إ`
  return `AED ${val}`
}

export const inr = (n) => aed(n)

export const shortDate = (ts) =>
  new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })

export const longDate = (ts) =>
  new Date(ts).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
