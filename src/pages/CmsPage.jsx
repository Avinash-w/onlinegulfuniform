import { Link, useLocation } from 'react-router-dom'
import Seo from '../components/Seo'
import { useStore } from '../store/StoreContext.jsx'
import { pageByPath } from '../store/selectors.js'

const PAGE_CONTENT = {
  '/pages/about-us': {
    layout: 'about',
    title: 'About Us',
    eyebrow: 'About Online Gulf Uniform',
    highlights: ['School uniforms', 'Corporate wear', 'Industrial workwear'],
    intro: 'Uniforms should help people feel ready for the day. We bring together dependable schoolwear, corporate uniforms and industrial workwear for customers across the UAE, the GCC and India.',
    sections: [
      ['Made for everyday work', 'From classroom essentials to high-visibility workwear, our catalogue is built around practical comfort, useful details and styles made for regular wear.'],
      ['For schools and organisations', 'Families can shop individual pieces, while schools, businesses and institutions can ask us about coordinated orders, custom branding and bulk supply.'],
      ['Here to help you choose', 'Need help with sizing, a product or a larger order? Our team can help you find the right option before you place your order.'],
    ],
    action: ['Browse all products', '/collections/all-products'],
  },
  '/policies/shipping-policy': {
    layout: 'shipping',
    title: 'Shipping Policy',
    eyebrow: 'Delivery information',
    highlights: ['Order preparation', 'UAE and GCC delivery', 'India delivery'],
    intro: 'We deliver school uniforms and workwear across the UAE, the GCC and India. Available delivery methods, charges and the estimated arrival window are shown at checkout for your address.',
    sections: [
      ['Order processing', 'In-stock orders are usually prepared within 1–2 business days. Orders that need customisation, embroidery or special sourcing may take longer; we will confirm the expected timeline with you.'],
      ['Delivery estimates', 'Delivery time depends on your destination, the selected service and stock availability. UAE and GCC shipments can vary by area and customs handling. For India, metro and non-metro delivery windows may differ. The estimate shown at checkout is the best guide for your order.'],
      ['Tracking your order', 'When tracking is available, we will share the shipment details using the contact information provided at checkout. You can also use the Track Order page for help with an existing order.'],
      ['Delivery assistance', 'Please provide a complete address and a reachable phone number. If a delivery attempt is missed or your parcel is delayed, contact us with your order number and we will help check its status.'],
    ],
    action: ['Track an order', '/track'],
  },
  '/policies/refund-policy': {
    title: 'Refund Policy',
    eyebrow: 'Returns and exchanges',
    highlights: ['Request within 7 days', 'Unworn items with tags', 'Custom orders have separate terms'],
    intro: 'We want you to receive the right uniform for your needs. If an item is damaged, incorrect or the size is not right, contact our team with your order number so we can guide you through the available options.',
    sections: [
      ['Requesting a return or exchange', 'Please contact us within 7 days of delivery to request a return or size exchange. Items should be unworn, unwashed and in their original condition with tags and packaging. We will confirm eligibility and return instructions before you send anything back.'],
      ['Damaged or incorrect items', 'If an item arrives damaged or differs from your order, let us know as soon as possible and include clear photos of the item and packaging. We will review the issue and arrange an appropriate resolution.'],
      ['Customised and bulk orders', 'Items made or altered to your specifications, including embroidery and other custom branding, may not be eligible for a change-of-mind return. This does not affect help for an item that arrives damaged or incorrect. We will confirm the terms for a custom or bulk order before it is placed.'],
      ['Refund processing', 'Once an approved return is received and checked, we will let you know the outcome. Approved refunds are sent to the original payment method where possible; processing time depends on the payment provider and your bank. Delivery charges, if any, are handled according to the return reason and the terms confirmed for your order.'],
    ],
    action: ['Contact our team', '/policies/contact-information'],
  },
  '/pages/work-with-us': {
    title: 'Work With Us',
    eyebrow: 'Partnerships and bulk supply',
    highlights: ['Schools and institutions', 'Corporate teams', 'Retail partners'],
    intro: 'We work with schools, retailers, uniform coordinators and businesses looking for a reliable supply partner for uniforms and workwear.',
    sections: [
      ['School and institutional programmes', 'Plan coordinated uniform requirements for students, staff or multiple locations. Share your garment list, size range, quantities and delivery destination so we can understand your needs.'],
      ['Corporate and industrial orders', 'We support enquiries for corporate apparel, hospitality clothing and industrial workwear. Tell us about the roles, working conditions and any required branding or garment specifications.'],
      ['Wholesale and retail partnerships', 'Interested in stocking our products or building a longer-term supply relationship? Include your business details, target range and expected volumes when you get in touch.'],
      ['What to include', 'For a faster response, provide your organisation name, contact person, product requirements, estimated quantities, customisation needs and preferred delivery date. We will review the brief and follow up with next steps.'],
    ],
    action: ['Request a bulk quote', '/#b2b-quote'],
  },
  '/policies/contact-information': {
    title: 'Contact Information',
    eyebrow: 'We are here to help',
    highlights: ['Phone support', 'WhatsApp assistance', 'Bulk order enquiries'],
    intro: 'Reach out for product, sizing, delivery, return or bulk-order support. Include your order number when asking about an existing purchase so we can help more quickly.',
    sections: [
      ['Call us', 'UAE support: +971 4 228 8990. Please contact us during local business hours.', 'tel:+97142288990', 'Call support'],
      ['WhatsApp', 'Message our team for product questions and order assistance. For an existing order, include your order number and the name used at checkout.', 'https://wa.me/918546063989', 'Message on WhatsApp'],
      ['Bulk and partnership enquiries', 'For school, corporate, industrial or wholesale requirements, use our quote request page and share the items, quantities and delivery destination you have in mind.', '/#b2b-quote', 'Open quote request'],
      ['Helpful details', 'Product links, size requirements, delivery postcode and clear photos (for a damaged or incorrect item) help us understand your request.'],
    ],
    action: ['Browse products', '/collections/all-products'],
  },
}

export default function CmsPage() {
  const { pathname } = useLocation()
  const { state } = useStore()
  const page = pageByPath(state, pathname)
  const fallback = PAGE_CONTENT[pathname.replace(/\/$/, '')]
  // These built-in storefront pages have route-specific copy. Prefer it over
  // stale or incorrectly keyed CMS records so one policy cannot title another.
  const title = fallback?.title || page?.title || pathname
    .split('/')
    .filter(Boolean)
    .pop()
    ?.replace(/-/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase()) || 'Page'
  const paragraphs = (page?.body || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const excerpt = fallback?.intro || paragraphs[0]?.slice(0, 155) || `Information about ${title} from Online Gulf Uniform.`

  return (
    <div className="container max-w-6xl py-7 sm:py-10 lg:py-14">
      <Seo title={`${title} | Online Gulf Uniform`} description={excerpt} canonical={pathname} />
      <header className="grid overflow-hidden rounded-2xl border border-slate-200 bg-[#F5F8FC] sm:rounded-3xl lg:grid-cols-[minmax(0,1fr)_290px]">
        <div className="px-5 py-7 sm:px-9 sm:py-10 lg:px-12 lg:py-12">
          <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#1D4ED8] sm:text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#1D4ED8]" />{fallback?.eyebrow || 'Online Gulf Uniform'}
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-tight text-[#0B2545] sm:text-4xl lg:text-[46px]">{title}</h1>
          {fallback?.intro && <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base sm:leading-8">{fallback.intro}</p>}
        </div>
        {fallback?.highlights && (
          <aside className="border-t border-slate-200 bg-white px-5 py-5 sm:px-9 lg:border-l lg:border-t-0 lg:px-7 lg:py-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{pathname.includes('shipping-policy') ? 'Delivery overview' : pathname.includes('refund') ? 'At a glance' : pathname.includes('work-with-us') ? 'Who we work with' : pathname.includes('contact-information') ? 'Support options' : 'Our range'}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {fallback.highlights.map((item, index) => (
                <li key={item} className="flex items-center gap-2.5 text-[12px] font-medium text-slate-700 sm:text-[13px]">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-50 text-[10px] font-bold text-[#1D4ED8]">0{index + 1}</span>{item}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </header>

      {fallback?.layout === 'about' ? (
        <div className="mt-7 sm:mt-9">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#1D4ED8]">What guides us</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#0B2545] sm:text-2xl">Uniforms for real working days</h2>
            </div>
            <span className="hidden text-xs text-slate-400 sm:block">Online Gulf Uniform</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
            {fallback.sections.map(([heading, body], index) => (
              <section key={heading} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <span className="text-xs font-bold tracking-widest text-[#1D4ED8]">0{index + 1}</span>
                <h3 className="mt-4 text-base font-semibold tracking-tight text-[#0B2545]">{heading}</h3>
                <p className="mt-2 text-[13px] leading-6 text-slate-600">{body}</p>
              </section>
            ))}
          </div>
          <div className="mt-5 flex flex-col gap-4 rounded-2xl bg-[#0B2545] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div>
              <p className="text-sm font-semibold">Looking for uniforms for your organisation?</p>
              <p className="mt-1 text-xs leading-5 text-blue-100">We can help with coordinated requirements and bulk enquiries.</p>
            </div>
            <Link to="/pages/work-with-us" className="inline-flex min-h-10 w-fit items-center rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#0B2545] transition hover:bg-blue-50">Work with us</Link>
          </div>
        </div>
      ) : fallback?.layout === 'shipping' ? (
        <div className="mt-7 grid gap-5 sm:mt-9 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5 sm:px-7">
            {fallback.sections.map(([heading, body], index) => (
              <section key={heading} className="grid gap-2 py-5 sm:grid-cols-[42px_minmax(0,1fr)] sm:gap-4 sm:py-6">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-50 text-xs font-bold text-[#1D4ED8]">0{index + 1}</span>
                <div>
                  <h2 className="text-sm font-semibold text-[#0B2545] sm:text-base">{heading}</h2>
                  <p className="mt-2 text-[13px] leading-6 text-slate-600 sm:text-sm sm:leading-7">{body}</p>
                </div>
              </section>
            ))}
          </div>
          <aside className="h-fit rounded-2xl bg-[#F5F8FC] p-5 sm:p-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#1D4ED8]">Need an update?</p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-[#0B2545]">We can help track it</h2>
            <p className="mt-2 text-[13px] leading-6 text-slate-600">Have a delay or delivery question? Keep your order number handy and contact our team.</p>
            <Link to="/track" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E40AF]">Track an order</Link>
          </aside>
        </div>
      ) : fallback ? (
        <div className={`mt-7 grid gap-3.5 sm:mt-8 sm:grid-cols-2 sm:gap-5 ${fallback.sections.length === 3 ? 'lg:grid-cols-3' : ''}`}>
          {fallback.sections.map(([heading, body, href, linkLabel]) => (
            <section key={heading} className="group rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-200 sm:rounded-2xl sm:p-6">
              <div className="mb-4 h-1 w-9 rounded-full bg-[#1D4ED8] transition-all group-hover:w-14" />
              <h2 className="text-[15px] font-semibold tracking-tight text-[#0B2545] sm:text-base">{heading}</h2>
              <p className="mt-2.5 text-[13px] leading-6 text-slate-600 sm:text-sm sm:leading-7">{body}</p>
              {href && (href.startsWith('https://') ? (
                <a href={href} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-[#1D4ED8] hover:underline">{linkLabel}</a>
              ) : href.startsWith('tel:') ? (
                <a href={href} className="mt-3 inline-flex text-sm font-semibold text-[#1D4ED8] hover:underline">{linkLabel}</a>
              ) : (
                <Link to={href} className="mt-3 inline-flex text-sm font-semibold text-[#1D4ED8] hover:underline">{linkLabel}</Link>
              ))}
            </section>
          ))}
          <div className="sm:col-span-2">
            <Link to={fallback.action[1]} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0B2545] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#163D6B]">
              {fallback.action[0]}
            </Link>
          </div>
        </div>
      ) : paragraphs.length ? (
        <div className="mt-8 max-w-3xl space-y-4 text-sm leading-7 text-slate-600 sm:mt-10 sm:text-base">
          {paragraphs.map((p) => <p key={p.slice(0, 40)}>{p}</p>)}
        </div>
      ) : (
        <p className="mt-8 text-sm text-muted">This page has no content yet. Add it under Admin → Storefront → Pages.</p>
      )}
    </div>
  )
}
