/** Stripe.js helpers for an account-configured Payment Element flow. */

const STRIPE_SCRIPT = 'https://js.stripe.com/v3/'
let stripeScriptPromise

export function getStripeKey() {
  return import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim() || ''
}

export function loadStripe() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Stripe is only available in a browser.'))
  if (window.Stripe) return Promise.resolve(window.Stripe)
  if (stripeScriptPromise) return stripeScriptPromise

  stripeScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = STRIPE_SCRIPT
    script.async = true
    script.onload = () => window.Stripe
      ? resolve(window.Stripe)
      : reject(new Error('Stripe.js loaded but did not initialize.'))
    script.onerror = () => reject(new Error('Could not load Stripe.js. Check your connection and try again.'))
    document.head.appendChild(script)
  })
  return stripeScriptPromise
}

export async function mountStripePaymentElement(element, clientSecret, onChange) {
  const key = getStripeKey()
  if (!key) throw new Error('Stripe publishable key is missing. Set VITE_STRIPE_PUBLISHABLE_KEY in .env.')
  if (!element) throw new Error('Secure payment options are unavailable. Refresh checkout and try again.')
  if (!clientSecret) throw new Error('Stripe did not provide a payment session. Please try again.')

  const Stripe = await loadStripe()
  const stripe = Stripe(key)
  const elements = stripe.elements({
    clientSecret,
    appearance: {
      theme: 'stripe',
      variables: {
        colorPrimary: '#1d4ed8',
        colorText: '#17202a',
        colorDanger: '#b42318',
        fontFamily: 'Inter, system-ui, sans-serif',
        borderRadius: '12px',
      },
    },
  })
  const paymentElement = elements.create('payment', {
    layout: { type: 'tabs', defaultCollapsed: false },
  })
  paymentElement.mount(element)
  if (onChange) paymentElement.on('change', onChange)
  return {
    stripe,
    elements,
    paymentElement,
    destroy: () => paymentElement.destroy(),
  }
}

export async function createStripePaymentIntent({ amountAed, description }) {
  const { apiPost } = await import('./api.js')
  const response = await apiPost('/stripe/create-payment-intent', {
    amountAed: Math.round(Number(amountAed) * 100),
    currency: 'aed',
    description: description || 'Online Gulf Uniform order',
  })
  const clientSecret = response?.data?.clientSecret
  if (!clientSecret) throw new Error('The payment server returned no Stripe client secret.')
  return clientSecret
}

export async function confirmStripePayment({ stripe, elements, name, email, phone }) {
  if (!stripe || !elements) {
    throw new Error('Secure payment options are not ready. Refresh checkout and try again.')
  }

  const { error, paymentIntent } = await stripe.confirmPayment({
    elements,
    confirmParams: {
      return_url: window.location.href,
      payment_method_data: {
        billing_details: { name, email, phone },
      },
    },
    redirect: 'if_required',
  })

  if (error) throw new Error(error.message || 'Stripe could not confirm this payment.')
  if (paymentIntent?.status !== 'succeeded') throw new Error('Stripe payment was not completed.')
  return paymentIntent.id
}
