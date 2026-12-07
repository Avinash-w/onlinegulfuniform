import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../context/LanguageContext'
import { useStore } from '../store/StoreContext.jsx'
import { siteSettings, storefrontNav, userById } from '../store/selectors.js'
import { ChevronDown, Close, User, Whatsapp } from './icons'
import Logo from './Logo'

export default function MobileMenu({ open, onClose }) {
  const { state } = useStore()
  const nav = storefrontNav(state)
  const site = siteSettings(state)
  const currentUser = userById(state, state.currentUserId)
  const isCustomer = currentUser && currentUser.role === 'Customer'
  const [expanded, setExpanded] = useState(null)
  const { lang, setLang, languages, t } = useLanguage()

  return (
    <>
      <div
        className={`fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm transition-all duration-300 lg:hidden ${
          open ? 'opacity-100 pointer-events-auto' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[86%] max-w-[340px] flex-col bg-white transition-transform duration-300 lg:hidden ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-4">
          <Logo />
          <button onClick={onClose} aria-label="Close menu" className="p-1.5 text-slate-700">
            <Close className="h-5 w-5" />
          </button>
        </div>

        {/* Mobile Language Selector */}
        <div className="border-b border-line bg-[#EFF4FF]/60 px-4 py-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#0B2545]/60">
            {t('selectLanguage')}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {languages.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  lang === l.code
                    ? 'bg-[#1D4ED8] text-white shadow-xs'
                    : 'border border-line bg-white text-[#0B2545] hover:bg-slate-50'
                }`}
              >
                <span>{l.flag}</span>
                <span className="truncate">{l.native}</span>
              </button>
            ))}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-2">
          {nav.map((item) =>
            item.children ? (
              <div key={item.label} className="border-b border-line/70">
                <div className="flex w-full items-center justify-between px-4 py-3">
                  <Link
                    to={item.href}
                    onClick={onClose}
                    className="label-caps font-bold text-ink hover:text-[#1D4ED8]"
                  >
                    {t(item.label)}
                  </Link>
                  <button
                    type="button"
                    className="p-1 text-graphite hover:text-[#1D4ED8]"
                    onClick={() => setExpanded((e) => (e === item.label ? null : item.label))}
                    aria-label={`Toggle ${t(item.label)}`}
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        expanded === item.label ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>
                {expanded === item.label && (
                  <div className="bg-slate-50 border-t border-slate-100 py-1">
                    {item.children.map((c) => (
                      <Link
                        key={c.label}
                        to={c.href}
                        onClick={onClose}
                        className="block px-6 py-2 text-[12px] text-slate-700 hover:text-[#1D4ED8] hover:bg-white"
                      >
                        {t(c.label)}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Link
                key={item.label}
                to={item.href}
                onClick={onClose}
                className="label-caps block border-b border-line/70 px-4 py-3.5 font-bold hover:text-[#1D4ED8]"
              >
                {t(item.label)}
              </Link>
            )
          )}

          <div className="mt-2 space-y-1 px-4 py-4 text-[12px]">
            <Link
              to={isCustomer ? '/account' : '/login'}
              onClick={onClose}
              className="flex w-full items-center gap-2.5 py-2 font-medium"
            >
              {currentUser?.avatar ? (
                <span className="h-6 w-6 min-w-[24px] min-h-[24px] shrink-0 aspect-square rounded-full overflow-hidden ring-1 ring-gray-200 bg-white p-0.5 flex items-center justify-center">
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.name || 'Account'}
                    className="h-full w-full rounded-full object-cover"
                  />
                </span>
              ) : (
                <User className="h-4 w-4 shrink-0" />
              )}
              <span>{isCustomer ? t('myAccount') : t('logIn')}</span>
            </Link>
            <a
              href={site.whatsapp || 'https://api.whatsapp.com/send/?phone=971501234567'}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 py-2"
            >
              <Whatsapp className="h-4 w-4 text-[#25D366]" /> {t('whatsappQuotation')}
            </a>
            <Link to="/track" onClick={onClose} className="block py-2">
              {t('trackOrder')}
            </Link>
            <Link to="/policies/contact-information" onClick={onClose} className="block py-2">
              {t('contactUs')}
            </Link>
            <p className="pt-3 text-[11px] text-slate-500">
              {t('currencyAedOnly')}
            </p>
          </div>
        </nav>
      </aside>
    </>
  )
}
