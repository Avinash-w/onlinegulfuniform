import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Img from '../components/Img'
import { useCart } from '../context/CartContext.jsx'
import { art } from '../lib/art.js'
import { apiGet, apiPatch, apiPost, apiUpload } from '../lib/api.js'
import {
  buildImageQuery,
  getUnsplashKey,
  imageUrlToDataUrl,
  searchProductImages,
} from '../lib/imageSearch.js'
import { useStore } from '../store/StoreContext.jsx'
import { allCategories, categoryNames, productByHandle, subcategoriesOf, variantsOf } from '../store/selectors.js'
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from './ui.jsx'

const STEPS = [
  { id: 'details', label: 'Basic Info' },
  { id: 'specs', label: 'Specifications' },
  { id: 'media', label: 'Media & Photos' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'review', label: 'Review' },
]

const PRODUCT_TYPES = [
  { value: 'uniform', label: 'School / Industrial Uniform' },
  { value: 'schoolwear', label: 'Schoolwear' },
  { value: 'workwear', label: 'Workwear & Industrial' },
  { value: 'safety', label: 'Safety & FR Wear' },
  { value: 'corporate', label: 'Corporate Attire' },
  { value: 'other', label: 'Other' },
]

const UNIFORM_FITS = ['', 'Regular Fit', 'Classic School Fit', 'Athletic Fit', 'Tailored Cut', 'Industrial Workwear Fit', 'Pleated']

const FIELD_STEP_MAP = {
  title: 0,
  handle: 0,
  price: 0,
  compareAt: 0,
  sku: 0,
  category: 0,
  shortDescription: 0,
  description: 0,
  material: 1,
  fit: 1,
  gender: 1,
  sleeve: 1,
  weight: 1,
  care: 1,
  occasion: 1,
  dimensions: 1,
  thumbnail: 2,
  images: 2,
  variants: 3,
  stock: 3,
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140)
}

function inferSubcategory(product, cats = []) {
  if (!product) return ''
  const cols = product.collections ?? []
  for (const cat of cats) {
    if (cat.name !== product.category) continue
    const hit = (cat.children ?? []).find((s) => cols.includes(s.slug))
    if (hit) return hit.slug
  }
  for (const cat of cats) {
    const hit = (cat.children ?? []).find((s) => cols.includes(s.slug))
    if (hit) return hit.slug
  }
  return ''
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// Images are picked as data URLs for preview only; on save they are uploaded as files
// named after the product slug and only the returned path/URL is stored.
async function uploadIfDataUrl(src, slug) {
  if (typeof src !== 'string' || !src.startsWith('data:')) return src
  const blob = await (await fetch(src)).blob()
  const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('+xml', '')
  const res = await apiUpload(new File([blob], `${slug || 'product'}.${ext}`, { type: blob.type }), slug)
  const url = res?.data?.url
  if (!url) throw new Error('Image upload failed.')
  return url
}

async function filesToDataUrls(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('image/'))
  return Promise.all(files.map(readFileAsDataUrl))
}

const blank = (defaultCategory) => ({
  title: '',
  handle: '',
  price: 65,
  compareAt: 85,
  color: 'Navy Blue',
  category: defaultCategory || 'Boys',
  subcategory: '',
  kind: 'uniforms',
  productType: 'uniform',
  material: '65% Polyester, 35% Cotton Twill',
  fit: 'Regular Fit',
  gender: 'Boys',
  sleeve: 'Short Sleeve',
  care: 'Machine wash warm, easy iron',
  occasion: 'School Uniform',
  shortDescription: '',
  description: '',
  sku: '',
  weight: '220 GSM',
  dimensions: 'Standard Sizing',
  collections: 'boys,all-products',
  badges: 'NEW ARRIVAL',
  thumbnail: '',
  gallery: [],
  variants: [
    { id: null, size: '28', sku: '', price: 65, selected: true, stock: 50, lowStockAt: 8 },
    { id: null, size: '30', sku: '', price: 65, selected: true, stock: 50, lowStockAt: 8 },
    { id: null, size: '32', sku: '', price: 65, selected: true, stock: 50, lowStockAt: 8 },
    { id: null, size: '34', sku: '', price: 65, selected: true, stock: 50, lowStockAt: 8 },
  ],
  newSize: '',
})

function getInitialForm(existingProduct, existingVariants, defaultCategory, managedCats) {
  if (!existingProduct) {
    return blank(defaultCategory)
  }

  const variantsList = existingVariants.length
    ? existingVariants.map((v) => ({
        id: v.id || null,
        size: v.size,
        color: v.color || existingProduct.color || '—',
        sku: v.sku || '',
        price: v.price ?? existingProduct.price ?? 0,
        compareAt: v.compareAt !== undefined ? v.compareAt : (existingProduct.compareAt ?? null),
        stock: Number(v.stock ?? 0),
        lowStockAt: Number(v.lowStockAt ?? 8),
        selected: true,
      }))
    : (existingProduct.sizes?.length
        ? existingProduct.sizes.map((s) => ({
            id: null,
            size: s,
            color: existingProduct.color || '—',
            sku: '',
            price: existingProduct.price ?? 0,
            compareAt: existingProduct.compareAt ?? null,
            stock: 25,
            lowStockAt: 8,
            selected: true,
          }))
        : [
            {
              id: null,
              size: 'One size',
              color: existingProduct.color || '—',
              sku: '',
              price: existingProduct.price ?? 0,
              compareAt: existingProduct.compareAt ?? null,
              stock: 25,
              lowStockAt: 8,
              selected: true,
            },
          ])

  const images = existingProduct.images || []
  const thumbnail = images[0] || ''
  const gallery = images.slice(1)

  return {
    title: existingProduct.title || '',
    handle: existingProduct.handle || '',
    price: existingProduct.price ?? 799,
    compareAt: existingProduct.compareAt || existingProduct.price || 1099,
    color: existingProduct.color || '',
    category: existingProduct.category || defaultCategory,
    subcategory: inferSubcategory(existingProduct, managedCats),
    kind: existingProduct.kind || 'uniforms',
    productType: existingProduct.productType || 'uniform',
    material: existingProduct.material || existingProduct.waxType || '65% Polyester, 35% Cotton Twill',
    fit: existingProduct.fit || 'Regular Fit',
    gender: existingProduct.gender || 'Boys',
    sleeve: existingProduct.sleeve || 'Short Sleeve',
    care: existingProduct.careInstructions || 'Machine wash warm, easy iron',
    shortDescription: existingProduct.shortDescription || '',
    description: existingProduct.description || '',
    sku: existingProduct.sku || '',
    weight: existingProduct.weight || '',
    dimensions: existingProduct.dimensions || '',
    candleType: existingProduct.candleType || '',
    scent: existingProduct.scent || existingProduct.fragrance || '',
    fragrance: existingProduct.fragrance || existingProduct.scent || '',
    burnTime: existingProduct.burnTime || '',
    occasion: existingProduct.occasion || 'School Uniform',
    scentTop: existingProduct.scentNotes?.top || '',
    scentMiddle: existingProduct.scentNotes?.middle || '',
    scentBase: existingProduct.scentNotes?.base || '',
    collections: Array.isArray(existingProduct.collections)
      ? existingProduct.collections.join(',')
      : 'new-arrivals,all-products',
    badges: Array.isArray(existingProduct.badges)
      ? existingProduct.badges.join(',')
      : 'NEW ARRIVAL',
    thumbnail,
    gallery,
    variants: variantsList,
    newSize: '',
  }
}

export default function ProductNew() {
  const { handle } = useParams()
  const { state, dispatch } = useStore()
  const { notify } = useCart()
  const navigate = useNavigate()
  const managedCats = allCategories(state)
  const defaultCategory = categoryNames(state)[0] || 'Boys'

  const isEdit = Boolean(handle)
  const existingProduct = isEdit && handle ? productByHandle(state, handle) : null
  const existingVariants = isEdit && handle ? variantsOf(state, handle) : []

  const [step, setStep] = useState(0)
  const [form, setForm] = useState(() =>
    getInitialForm(existingProduct, existingVariants, defaultCategory, managedCats)
  )
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [imageHits, setImageHits] = useState([])
  const [imageBusy, setImageBusy] = useState(false)
  const [imageMsg, setImageMsg] = useState('')
  const submittingRef = useRef(false)
  const dirtyRef = useRef(false)
  const hydratedKeyRef = useRef('')

  useEffect(() => {
    dirtyRef.current = false
    hydratedKeyRef.current = ''
    setError('')
    setFieldErrors({})
  }, [handle])

  useEffect(() => {
    if (!isEdit || !existingProduct || dirtyRef.current) return
    const variantKey = existingVariants.map((v) => `${v.id}:${v.stock}:${v.price}:${v.size}`).join('|')
    const key = `${existingProduct.handle}::${variantKey}::${state.catalogReady}`
    if (hydratedKeyRef.current === key) return
    hydratedKeyRef.current = key
    setForm(getInitialForm(existingProduct, existingVariants, defaultCategory, managedCats))
  }, [isEdit, existingProduct, existingVariants, state.catalogReady, defaultCategory, managedCats])

  const set = (k) => (e) => {
    const v = e?.target ? e.target.value : e
    dirtyRef.current = true
    setForm((f) => ({ ...f, [k]: v }))
    setError('')
    setFieldErrors((prev) => {
      if (!prev[k]) return prev
      const next = { ...prev }
      delete next[k]
      return next
    })
  }

  const catOptions = useMemo(() => {
    const names = managedCats.filter((c) => c.active !== false).map((c) => c.name)
    if (form.category && !names.includes(form.category)) names.unshift(form.category)
    return names.length ? names : [defaultCategory]
  }, [managedCats, form.category, defaultCategory])

  const subOptions = useMemo(() => {
    const subs = subcategoriesOf({ categories: managedCats }, form.category)
    return [{ value: '', label: '— None —' }, ...subs.map((s) => ({ value: s.slug, label: s.name }))]
  }, [managedCats, form.category])

  const resolvedHandle = useMemo(() => {
    const trimmed = form.handle.trim()
    if (trimmed) return slugify(trimmed) || trimmed
    return slugify(form.title) || 'new-product'
  }, [form.handle, form.title])

  const selectedVariants = useMemo(
    () => form.variants.filter((v) => v.selected),
    [form.variants]
  )

  const validateFieldsForSteps = (stepsToCheck) => {
    const errs = {}
    if (stepsToCheck.includes(0)) {
      if (!form.title.trim()) errs.title = 'Enter a product title.'
      if (!form.category) errs.category = 'Choose a category.'
      if (form.price === '' || !Number.isFinite(Number(form.price)) || Number(form.price) <= 0) {
        errs.price = 'Enter a valid price greater than 0.'
      }
      if (form.compareAt !== '' && form.compareAt !== null && Number(form.compareAt) < 0) {
        errs.compareAt = 'Compare-at price cannot be negative.'
      }
      if (form.handle.trim() && !slugify(form.handle)) {
        errs.handle = 'Handle must contain letters or numbers.'
      }
    }
    if (stepsToCheck.includes(2)) {
      if (!form.thumbnail) errs.thumbnail = 'Upload a thumbnail image.'
    }
    if (stepsToCheck.includes(3)) {
      if (selectedVariants.length === 0) {
        errs.variants = 'Select at least one variant, or add a new one.'
      } else {
        for (const v of selectedVariants) {
          if (!String(v.size || '').trim()) {
            errs.variants = 'Every selected variant must have a size.'
            break
          }
          if (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0) {
            errs.variants = `Stock for size "${v.size}" must be a whole number of 0 or more.`
            break
          }
          if (v.price !== '' && v.price !== null && v.price !== undefined && Number(v.price) < 0) {
            errs.variants = `Price for size "${v.size}" cannot be negative.`
            break
          }
        }
      }
    }
    return errs
  }

  const next = () => {
    const errs = validateFieldsForSteps([step])
    const keys = Object.keys(errs)
    if (keys.length) {
      setFieldErrors(errs)
      setError(errs[keys[0]])
      return
    }
    setError('')
    setFieldErrors({})
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  const back = () => {
    setError('')
    setStep((s) => Math.max(s - 1, 0))
  }

  const toggleVariant = (size) => {
    dirtyRef.current = true
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v) =>
        v.size === size ? { ...v, selected: !v.selected } : v
      ),
    }))
    setError('')
    setFieldErrors((prev) => {
      if (!prev.variants) return prev
      const next = { ...prev }
      delete next.variants
      return next
    })
  }

  const setVariantField = (size, field, value) => {
    dirtyRef.current = true
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v) => (v.size === size ? { ...v, [field]: value } : v)),
    }))
    setError('')
    setFieldErrors((prev) => {
      if (!prev.variants) return prev
      const next = { ...prev }
      delete next.variants
      return next
    })
  }

  const selectAll = (on) => {
    dirtyRef.current = true
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v) => ({ ...v, selected: on })),
    }))
  }

  const addCustomSize = () => {
    const size = form.newSize.trim()
    if (!size) {
      setError('Enter a variant name to add.')
      return
    }
    if (form.variants.some((v) => v.size.toLowerCase() === size.toLowerCase())) {
      setError('That variant already exists — tick its checkbox to include it.')
      return
    }
    dirtyRef.current = true
    setForm((f) => ({
      ...f,
      newSize: '',
      variants: [
        ...f.variants,
        {
          id: null,
          size,
          color: f.color.trim() || '—',
          sku: '',
          price: Number(f.price) || 0,
          compareAt: Number(f.compareAt) || Number(f.price) || 0,
          stock: Math.max(0, Number(f.variants[0]?.stock ?? 25) || 0),
          lowStockAt: 8,
          selected: true,
        },
      ],
    }))
    setError('')
    setFieldErrors((prev) => {
      const next = { ...prev }
      delete next.variants
      return next
    })
  }

  const onThumbnail = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    dirtyRef.current = true
    setBusy(true)
    setError('')
    try {
      const url = await readFileAsDataUrl(file)
      setForm((f) => ({ ...f, thumbnail: url }))
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next.thumbnail
        delete next.images
        return next
      })
    } catch {
      setError('Could not read the selected thumbnail file.')
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  const onGallery = async (e) => {
    const list = e.target.files
    if (!list?.length) return
    dirtyRef.current = true
    setBusy(true)
    setError('')
    try {
      const urls = await filesToDataUrls(list)
      setForm((f) => ({ ...f, gallery: [...f.gallery, ...urls] }))
    } catch {
      setError('Could not read one or more gallery image files.')
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  const removeGallery = (idx) => {
    dirtyRef.current = true
    setForm((f) => ({ ...f, gallery: f.gallery.filter((_, i) => i !== idx) }))
  }

  const create = async () => {
    if (submittingRef.current || busy) return

    const clientErrs = validateFieldsForSteps([0, 2, 3])
    const clientKeys = Object.keys(clientErrs)
    if (clientKeys.length) {
      setFieldErrors(clientErrs)
      setError(clientKeys.map((k) => `${k}: ${clientErrs[k]}`).join(' · '))
      const targetStep = FIELD_STEP_MAP[clientKeys[0]]
      if (typeof targetStep === 'number') setStep(targetStep)
      return
    }

    submittingRef.current = true
    setBusy(true)
    setError('')
    setFieldErrors({})

    let collections = form.collections
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (form.subcategory && !collections.includes(form.subcategory)) {
      collections = [form.subcategory, ...collections]
    }
    const parent = managedCats.find((c) => c.name === form.category)
    if (parent?.slug && !collections.includes(parent.slug)) {
      collections = [...collections, parent.slug]
    }

    const requestedHandle = isEdit
      ? (form.handle.trim() ? slugify(form.handle) || existingProduct.handle : existingProduct.handle)
      : resolvedHandle

    let uploadedThumbnail = form.thumbnail
    let uploadedGallery = form.gallery
    let uploadField = 'thumbnail'
    try {
      const cache = new Map()
      const upload = async (src) => {
        if (!src) return ''
        if (!cache.has(src)) cache.set(src, uploadIfDataUrl(src, requestedHandle))
        return cache.get(src)
      }
      if (form.thumbnail) {
        uploadedThumbnail = await upload(form.thumbnail)
        if (uploadedThumbnail !== form.thumbnail) {
          setForm((f) => ({ ...f, thumbnail: uploadedThumbnail }))
        }
      }
      if (form.gallery.length) {
        uploadField = 'images'
        const results = await Promise.allSettled(form.gallery.map(upload))
        uploadedGallery = results.map((result, index) =>
          result.status === 'fulfilled' ? result.value : form.gallery[index]
        )
        if (uploadedGallery.some((url, index) => url !== form.gallery[index])) {
          setForm((f) => ({ ...f, gallery: uploadedGallery }))
        }
        const failedUpload = results.find((result) => result.status === 'rejected')
        if (failedUpload) throw failedUpload.reason
      }
      // Persist uploaded URLs in form state immediately so retries never re-upload the same files
      if (uploadedThumbnail !== form.thumbnail || uploadedGallery.some((u, i) => u !== form.gallery[i])) {
        setForm((f) => ({ ...f, thumbnail: uploadedThumbnail, gallery: uploadedGallery }))
      }
    } catch (uploadErr) {
      submittingRef.current = false
      setBusy(false)
      const uploadMessage = uploadErr?.errors
        ? Object.values(uploadErr.errors).join(' · ')
        : (uploadErr.message || 'Image upload failed.')
      setFieldErrors({ [uploadField]: uploadMessage })
      setError(`${uploadField === 'images' ? 'Gallery images' : 'Thumbnail'}: ${uploadMessage}`)
      setStep(2)
      return
    }

    const images = [...new Set([
      uploadedThumbnail,
      ...uploadedGallery.filter((src) => src && src !== uploadedThumbnail),
    ].filter(Boolean))]

    const fallback = art('frame', '#F3F4F1', '#C9D3C4', '#4F6B49')
    const price = Number(form.price)
    const compareAt = form.compareAt !== '' && form.compareAt !== null ? Number(form.compareAt) : price
    const badges = form.badges
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean)

    const onlyOneSize =
      selectedVariants.length === 1 && selectedVariants[0].size === 'One size'
    const sizesForProduct = onlyOneSize ? [] : selectedVariants.map((v) => v.size.trim())

    const scentNotes =
      form.scentTop || form.scentMiddle || form.scentBase
        ? { top: form.scentTop, middle: form.scentMiddle, base: form.scentBase }
        : undefined

    const product = {
      handle: requestedHandle,
      title: form.title.trim(),
      price,
      compareAt,
      discount: compareAt > price ? Math.round((1 - price / compareAt) * 100) : 0,
      color: form.color.trim() || '—',
      category: form.category,
      kind: form.kind || 'uniforms',
      productType: form.productType || 'uniform',
      fit: form.fit || '',
      gender: form.gender || '',
      sleeve: form.sleeve || '',
      careInstructions: form.care || '',
      sizes: sizesForProduct,
      collections,
      badges: badges.length ? badges : ['NEW ARRIVAL'],
      soldOut: selectedVariants.every((v) => Number(v.stock) <= 0),
      images: images.length ? images : [fallback],
      shortDescription: form.shortDescription || '',
      description: form.description || '',
      material: form.material.trim() || '',
      scent: form.scent || form.fragrance || undefined,
      fragrance: form.fragrance || form.scent || undefined,
      burnTime: form.burnTime || undefined,
      occasion: form.occasion || '',
      sku: form.sku.trim() || '',
      weight: form.weight || '',
      dimensions: form.dimensions || '',
      candleType: form.candleType || undefined,
      scentNotes,
      brand: 'Online Gulf Uniform',
      status: existingProduct?.status || 'active',
    }

    const persistedVariantIds = new Set(
      existingVariants
        .map((variant) => variant.id)
        .filter((id) => typeof id === 'string' && id.trim() !== '')
    )
    const variantsPayload = selectedVariants.map((v) => {
      const item = {
        size: String(v.size).trim(),
        color: (v.color && v.color !== '—' ? v.color : form.color.trim()) || '—',
        sku: String(v.sku || '').trim(),
        price: v.price !== '' && v.price !== null && v.price !== undefined ? Number(v.price) : price,
        compareAt: v.compareAt !== undefined ? v.compareAt : compareAt,
        stock: Math.max(0, Number(v.stock) || 0),
        lowStockAt: Number(v.lowStockAt ?? 8),
      }
      if (v.id && typeof v.id === 'string' && persistedVariantIds.has(v.id.trim())) {
        item.id = v.id.trim()
      }
      return item
    })

    try {
      if (isEdit) {
        const previousHandle = existingProduct.handle
        const json = await apiPatch(
          `/products/${encodeURIComponent(previousHandle)}`,
          { product, variants: variantsPayload },
          { auth: true }
        )

        let freshProduct = json.data?.product ?? product
        let freshVariants = json.data?.variants ?? []
        try {
          const refreshed = await apiGet(
            `/products/${encodeURIComponent(freshProduct.handle)}?include_deleted=1`
          )
          if (refreshed.data?.product) {
            freshProduct = refreshed.data.product
            freshVariants = refreshed.data.variants ?? freshProduct._variants ?? freshVariants
          }
        } catch {
          // Use mutation response if follow-up read fails transiently
        }

        dispatch({
          type: 'product/update',
          handle: previousHandle,
          patch: freshProduct,
          fromApi: true,
        })
        dispatch({
          type: 'catalog/replaceProductVariants',
          productHandle: freshProduct.handle,
          previousHandle,
          variants: freshVariants,
        })

        notify(json.message || 'Product updated successfully.')
        navigate('/admin/products', { replace: true })
        return
      }

      const json = await apiPost('/products', { product, variants: variantsPayload }, { auth: true })
      let created = json.data?.product ?? product
      let apiVariants = json.data?.variants ?? []
      try {
        const refreshed = await apiGet(
          `/products/${encodeURIComponent(created.handle)}?include_deleted=1`
        )
        if (refreshed.data?.product) {
          created = refreshed.data.product
          apiVariants = refreshed.data.variants ?? created._variants ?? apiVariants
        }
      } catch {
        // Use create response if follow-up read fails transiently
      }

      dispatch({ type: 'product/create', product: created, fromApi: true })
      dispatch({
        type: 'catalog/replaceProductVariants',
        productHandle: created.handle,
        variants: apiVariants,
      })

      notify(json.message || 'Product created successfully.')
      navigate(`/admin/products/${created.handle}`, { replace: true })
    } catch (err) {
      const apiErrors = err?.errors && typeof err.errors === 'object' ? err.errors : null
      if (apiErrors) {
        setFieldErrors(apiErrors)
        const details = Object.entries(apiErrors)
          .map(([field, msg]) => `${field}: ${msg}`)
          .join(' · ')
        setError(details || err.message || 'Validation failed.')
        const firstKey = Object.keys(apiErrors)[0]
        const targetStep = FIELD_STEP_MAP[firstKey]
        if (typeof targetStep === 'number') setStep(targetStep)
      } else {
        setError(err?.message || (isEdit ? 'Unable to update the product.' : 'Unable to create the product.'))
      }
    } finally {
      submittingRef.current = false
      setBusy(false)
    }
  }

  if (isEdit && !state.catalogReady && !existingProduct) {
    return (
      <Card>
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-forest border-t-transparent" />
          <p className="mt-3 text-[13px] font-medium text-graphite">Loading product data...</p>
        </div>
      </Card>
    )
  }

  if (isEdit && state.catalogReady && !existingProduct) {
    return (
      <Card>
        <p className="py-10 text-center text-muted">
          No product with handle “{handle}”.{' '}
          <Link to="/admin/products" className="underline">Back to products</Link>
        </p>
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        title={isEdit ? `Edit Product: ${existingProduct?.title || handle}` : 'Add product'}
        sub={
          isEdit
            ? `Update details, photos, variants, and pricing for /products/${existingProduct?.handle || handle}`
            : 'Create a new catalogue item with thumbnail and gallery images.'
        }
        action={
          <Link
            to="/admin/products"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBC8C1] bg-white px-3.5 py-2 text-[12px] font-semibold text-graphite shadow-2xs transition-all hover:border-[#ADA9A0] hover:bg-chalk hover:text-ink active:scale-[0.98]"
          >
            <svg className="h-3.5 w-3.5 text-[#8E8B99]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            <span>Cancel</span>
          </Link>
        }
      />

      {/* Modern Sleek Step Navigation */}
      <nav aria-label="Product form steps" className="mb-4 rounded-xl border border-line bg-white p-1.5 shadow-2xs">
        <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {STEPS.map((s, i) => {
            const active = i === step
            const done = i < step
            return (
              <li key={s.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (isEdit || i < step) {
                      setError('')
                      setStep(i)
                    }
                  }}
                  className={`group flex w-full items-center justify-center gap-2 rounded-lg py-2.5 px-3 transition-all duration-200 ${
                    active
                      ? 'bg-[#1C1A17] text-white shadow-xs'
                      : done
                        ? 'bg-[#F7F6F3] text-ink hover:bg-[#EFECE6] cursor-pointer'
                        : isEdit
                          ? 'bg-transparent text-graphite hover:bg-[#F7F6F3] hover:text-ink cursor-pointer'
                          : 'bg-transparent text-muted/50 cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold transition-transform group-hover:scale-105 ${
                      active
                        ? 'bg-white text-[#1C1A17] shadow-2xs'
                        : done
                          ? 'bg-[#E4F7EC] text-save'
                          : isEdit
                            ? 'bg-chalk text-graphite border border-line/60'
                            : 'bg-chalk text-muted/60'
                    }`}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span className="truncate text-[12px] font-semibold">
                    {s.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <Card>
        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <Field label="Title" error={fieldErrors.title}>
                <Input
                  value={form.title}
                  onChange={set('title')}
                  error={fieldErrors.title}
                  placeholder="Product name"
                  autoFocus
                />
              </Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <Field label="Handle" hint="Leave blank to auto-generate." error={fieldErrors.handle}>
                <Input
                  value={form.handle}
                  onChange={set('handle')}
                  error={fieldErrors.handle}
                  placeholder={slugify(form.title) || 'auto'}
                />
              </Field>
            </div>
            <Field label="Price (AED)" error={fieldErrors.price}>
              <Input type="number" value={form.price} onChange={set('price')} error={fieldErrors.price} />
            </Field>
            <Field label="Compare at (AED)" error={fieldErrors.compareAt}>
              <Input type="number" value={form.compareAt} onChange={set('compareAt')} error={fieldErrors.compareAt} />
            </Field>
            <Field label="SKU" hint="Used as prefix for variants." error={fieldErrors.sku}>
              <Input value={form.sku} onChange={set('sku')} error={fieldErrors.sku} placeholder="EN-VA-220" />
            </Field>
            <Field label="Category" error={fieldErrors.category}>
              <Select
                value={form.category}
                error={fieldErrors.category}
                onChange={(e) => {
                  dirtyRef.current = true
                  setForm((f) => ({ ...f, category: e.target.value, subcategory: '' }))
                  setFieldErrors((prev) => {
                    const next = { ...prev }
                    delete next.category
                    return next
                  })
                }}
                options={catOptions}
              />
            </Field>
            <Field label="Subcategory">
              <Select value={form.subcategory} onChange={set('subcategory')} options={subOptions} />
            </Field>
            <Field label="Product type">
              <Select
                value={form.productType || 'uniform'}
                onChange={(e) => {
                  dirtyRef.current = true
                  setForm((f) => ({ ...f, productType: e.target.value, kind: 'uniforms' }))
                }}
                options={PRODUCT_TYPES}
              />
            </Field>
            <Field label="Colour">
              <Input value={form.color} onChange={set('color')} placeholder="Navy / White" />
            </Field>
            <Field label="Badges" hint="Comma separated, e.g. NEW ARRIVAL, BEST SELLER">
              <Input value={form.badges} onChange={set('badges')} />
            </Field>
            <Field label="Collections" hint="Comma separated collection slugs">
              <Input value={form.collections} onChange={set('collections')} />
            </Field>
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Short description" error={fieldErrors.shortDescription}>
                <Textarea
                  rows={2}
                  value={form.shortDescription}
                  onChange={set('shortDescription')}
                  error={fieldErrors.shortDescription}
                  placeholder="Breathable poly-cotton twill · School & corporate ready"
                />
              </Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Full description" error={fieldErrors.description}>
                <Textarea
                  rows={3}
                  value={form.description}
                  onChange={set('description')}
                  error={fieldErrors.description}
                  placeholder="Detailed product overview, stitching specs, and institutional suitability..."
                />
              </Field>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Fabric / Material" hint="e.g. 65% Polyester / 35% Cotton Twill, Nomex FR" error={fieldErrors.material}>
              <Input value={form.material} onChange={set('material')} error={fieldErrors.material} placeholder="65% Poly / 35% Cotton Twill" />
            </Field>
            <Field label="Fit / Cut">
              <Select
                value={form.fit}
                onChange={set('fit')}
                options={UNIFORM_FITS.map((t) => ({ value: t, label: t || '— None —' }))}
              />
            </Field>
            <Field label="Gender / Target Group" hint="e.g. Boys, Girls, Unisex Adults">
              <Input value={form.gender} onChange={set('gender')} placeholder="Boys" />
            </Field>
            <Field label="Sleeve / Length" hint="e.g. Short Sleeve, Long Sleeve, Full Length">
              <Input value={form.sleeve} onChange={set('sleeve')} placeholder="Short Sleeve" />
            </Field>
            <Field label="Fabric Weight / GSM" hint="e.g. 220 GSM">
              <Input value={form.weight} onChange={set('weight')} placeholder="220 GSM" />
            </Field>
            <Field label="Care Instructions" hint="e.g. Machine wash warm, easy iron">
              <Input value={form.care} onChange={set('care')} placeholder="Machine wash warm, easy iron" />
            </Field>
            <div className="md:col-span-2">
              <Field label="Occasion / Work Environment" hint="e.g. School Academic, Oil & Gas Offshore, Kitchen">
                <Input value={form.occasion} onChange={set('occasion')} placeholder="School Uniform / Academic" />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Sizing Standard" hint="e.g. UK / Gulf Standard Size Guide">
                <Input value={form.dimensions} onChange={set('dimensions')} placeholder="Gulf / UK Standard Sizing (Chest/Waist in inches)" />
              </Field>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider2 text-muted">
                Thumbnail
              </h3>
              <p className="mt-1 text-[12px] text-muted">
                Main card image — shown first in grids and as the default PDP shot.
              </p>
              <div className={`mt-3 aspect-square max-w-[220px] overflow-hidden rounded-lg border border-dashed ${fieldErrors.thumbnail ? 'border-red-500' : 'border-line'} bg-chalk`}>
                {form.thumbnail ? (
                  <Img src={form.thumbnail} alt="Thumbnail" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center px-4 text-center text-[11px] text-muted">
                    No thumbnail yet
                  </div>
                )}
              </div>
              {fieldErrors.thumbnail && (
                <p className="mt-1.5 text-[11px] font-medium text-[#D92D20]" role="alert">{fieldErrors.thumbnail}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBC8C1] bg-white px-3.5 py-2 text-[12px] font-semibold text-ink shadow-2xs transition-all hover:border-[#ADA9A0] hover:bg-chalk active:scale-[0.98]">
                  <svg className="h-4 w-4 text-[#5D586C]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  <span>{form.thumbnail ? 'Replace thumbnail' : 'Upload thumbnail'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={onThumbnail} />
                </label>
                <button
                  type="button"
                  disabled={imageBusy || !form.title.trim()}
                  onClick={async () => {
                    setImageMsg('')
                    setImageBusy(true)
                    try {
                      if (!getUnsplashKey()) {
                        setImageMsg('Set VITE_UNSPLASH_ACCESS_KEY in .env to search Unsplash.')
                        return
                      }
                      const q = buildImageQuery({
                        title: form.title,
                        category: form.category,
                        fragrance: form.fragrance || form.scent,
                        waxType: form.material,
                        productType: form.productType,
                      })
                      const hits = await searchProductImages(q)
                      setImageHits(hits)
                      setImageMsg(hits.length ? `Found ${hits.length} images for “${q}”` : 'No images found')
                    } catch (err) {
                      setImageMsg(err.message || 'Image search failed')
                    } finally {
                      setImageBusy(false)
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5D2FE] bg-[#F4F3FF] px-3.5 py-2 text-[12px] font-semibold text-[#574BE8] shadow-2xs transition-all hover:border-[#C4C0FE] hover:bg-[#ECE9FE] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {imageBusy ? (
                    <svg className="h-4 w-4 animate-spin text-[#574BE8]" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v2.5A5.5 5.5 0 006.5 12H4z" />
                    </svg>
                  ) : (
                    <svg className="h-4 w-4 text-[#574BE8]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  )}
                  <span>{imageBusy ? 'Searching…' : 'Find product image'}</span>
                </button>
                {form.thumbnail && (
                  <button
                    type="button"
                    onClick={() => set('thumbnail')('')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2 text-[12px] font-semibold text-[#D92D20] shadow-2xs transition-all hover:border-[#FDA29B] hover:bg-[#FEE4E2] active:scale-[0.98]"
                  >
                    <svg className="h-4 w-4 text-[#D92D20]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    <span>Remove</span>
                  </button>
                )}
              </div>
              {imageMsg && <p className="mt-2 text-[11px] text-muted">{imageMsg}</p>}
              {imageHits.length > 0 && (
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {imageHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      title={hit.credit}
                      className="aspect-square overflow-hidden rounded-lg border border-line hover:border-ink"
                      onClick={async () => {
                        setImageBusy(true)
                        try {
                          const dataUrl = await imageUrlToDataUrl(hit.url)
                          dirtyRef.current = true
                          setForm((f) => ({ ...f, thumbnail: dataUrl }))
                          setImageMsg(`Selected — ${hit.credit}`)
                        } catch (err) {
                          setImageMsg(err.message || 'Could not download image')
                        } finally {
                          setImageBusy(false)
                        }
                      }}
                    >
                      <img src={hit.thumb} alt={hit.alt} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider2 text-muted">
                Gallery images
              </h3>
              <p className="mt-1 text-[12px] text-muted">
                Extra product shots for the PDP gallery (hover scrub on cards).
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {form.gallery.map((src, i) => (
                  <div key={`${src}-${i}`} className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-chalk shadow-2xs">
                    <Img src={src} alt="" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" />
                    <button
                      type="button"
                      onClick={() => removeGallery(i)}
                      title="Remove image"
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-red-600 shadow-xs opacity-0 backdrop-blur-xs transition-all duration-150 hover:bg-red-600 hover:text-white group-hover:opacity-100 active:scale-95"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
                <label className="group flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#CBC8C1] bg-[#FAF9F5] p-2 text-center transition-all hover:border-forest hover:bg-[#F3F6F2] active:scale-[0.98]">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DCD8CF] bg-white shadow-2xs transition-transform group-hover:scale-110 group-hover:border-forest/40">
                    <svg className="h-4 w-4 text-graphite transition-colors group-hover:text-forest" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                  </div>
                  <span className="mt-1.5 text-[11px] font-semibold text-graphite transition-colors group-hover:text-forest">Add images</span>
                  <input type="file" accept="image/*" multiple className="hidden" onChange={onGallery} />
                </label>
              </div>
              {form.gallery.length > 0 && (
                <p className="mt-2 text-[11px] text-muted">{form.gallery.length} gallery image(s)</p>
              )}
              {fieldErrors.images && (
                <p className="mt-2 text-[11px] font-medium text-[#D92D20]" role="alert">{fieldErrors.images}</p>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[12px] font-semibold uppercase tracking-wider2 text-muted">
                  Variants & Stocks
                </h3>
                <p className="mt-1 text-[12px] text-muted">
                  Select available sizes and assign their SKU, price, and current stock.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => selectAll(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBC8C1] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-ink shadow-2xs transition-all hover:border-[#ADA9A0] hover:bg-chalk active:scale-[0.98]"
                >
                  <svg className="h-3.5 w-3.5 text-forest" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Select all</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectAll(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBC8C1] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-graphite shadow-2xs transition-all hover:border-[#ADA9A0] hover:bg-chalk hover:text-ink active:scale-[0.98]"
                >
                  <svg className="h-3.5 w-3.5 text-[#8E8B99]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className={`overflow-x-auto rounded-lg border ${fieldErrors.variants ? 'border-red-500' : 'border-line'}`}>
              <div className="min-w-[540px]">
                <div className="grid grid-cols-[auto_1fr_140px_100px_100px] gap-3 border-b border-line bg-chalk px-3 py-2 text-[10px] font-semibold uppercase tracking-wider2 text-muted sm:px-4">
                  <span>Sell</span>
                  <span>Variant</span>
                  <span>SKU</span>
                  <span>Price</span>
                  <span>Stock</span>
                </div>
                <ul>
                  {form.variants.map((v) => (
                    <li
                      key={v.id || v.size}
                      className="grid grid-cols-[auto_1fr_140px_100px_100px] items-center gap-3 border-b border-line/70 px-3 py-2.5 last:border-0 sm:px-4"
                    >
                      <label className="flex cursor-pointer items-center">
                        <input
                          type="checkbox"
                          checked={v.selected}
                          onChange={() => toggleVariant(v.size)}
                          className="h-4 w-4 accent-forest"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => toggleVariant(v.size)}
                        className={`text-left text-[13px] ${
                          v.selected ? 'text-ink font-medium' : 'text-muted'
                        }`}
                      >
                        {v.size}
                      </button>
                      <Input
                        value={v.sku ?? ''}
                        disabled={!v.selected}
                        placeholder="Auto"
                        onChange={(e) => setVariantField(v.size, 'sku', e.target.value)}
                        className="!py-1.5 !text-[12px] font-mono"
                      />
                      <Input
                        type="number"
                        min="0"
                        value={v.price ?? form.price}
                        disabled={!v.selected}
                        onChange={(e) => setVariantField(v.size, 'price', e.target.value)}
                        className="!py-1.5 !text-[12px]"
                      />
                      <Input
                        type="number"
                        min="0"
                        value={v.stock}
                        disabled={!v.selected}
                        onChange={(e) => setVariantField(v.size, 'stock', e.target.value)}
                        className="!py-1.5 !text-[12px]"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {fieldErrors.variants && (
              <p className="text-[11px] font-medium text-[#D92D20]" role="alert">{fieldErrors.variants}</p>
            )}

            <div className="rounded-lg border border-dashed border-line p-3 sm:p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider2 text-muted">
                Add custom variant size
              </p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={form.newSize}
                  onChange={set('newSize')}
                  placeholder="e.g. 220g, 450g, Set of 3…"
                  className="min-w-0 flex-1"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addCustomSize()
                    }
                  }}
                />
                <Button type="button" onClick={addCustomSize}>+ Add variant</Button>
              </div>
            </div>

            <p className="text-[12px] text-muted">
              {selectedVariants.length} variant{selectedVariants.length === 1 ? '' : 's'} selected
            </p>
          </div>
        )}

        {step === 4 && (
          <div className="grid gap-5 lg:grid-cols-[180px_1fr]">
            <div className="aspect-[3/4] overflow-hidden rounded-lg bg-chalk">
              {form.thumbnail ? (
                <Img src={form.thumbnail} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full place-items-center text-[11px] text-muted">No image</div>
              )}
            </div>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Title & Handle</dt>
                <dd className="mt-0.5 font-semibold text-ink">{form.title || '—'}</dd>
                <dd className="font-mono text-[11.5px] text-muted">/{resolvedHandle}</dd>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Price</dt>
                  <dd className="mt-0.5 font-bold text-ink">AED {form.price}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Compare at</dt>
                  <dd className="mt-0.5 text-muted">AED {form.compareAt}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Category</dt>
                  <dd className="mt-0.5 font-medium text-ink">{form.category}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Fit</dt>
                  <dd className="mt-0.5 text-ink">{form.fit || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Material</dt>
                  <dd className="mt-0.5 text-ink">{form.material || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Gender</dt>
                  <dd className="mt-0.5 text-ink">{form.gender || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Weight</dt>
                  <dd className="mt-0.5 text-ink">{form.weight || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Photos</dt>
                  <dd className="mt-0.5 text-ink">{form.thumbnail ? 1 : 0} thumb · {form.gallery.length} gallery</dd>
                </div>
              </div>
              <div>
                <dt className="text-[10.5px] font-bold uppercase tracking-normal text-graphite">Selected Variants</dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedVariants.map((v) => (
                    <span
                      key={v.id || v.size}
                      className="rounded-md border border-line bg-chalk px-2.5 py-1 text-[11px] font-medium text-ink"
                    >
                      {v.size} · AED {v.price ?? form.price} · {v.stock} pcs
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-lg bg-[#FDE8E8] px-3 py-2 text-[12px] font-medium text-sale" role="alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <Button
            type="button"
            variant="ghost"
            onClick={back}
            disabled={step === 0 || busy}
            className="inline-flex items-center gap-2 !border-[#CBC8C1] !bg-white !px-4 !py-2.5 !text-[12.5px] !font-semibold text-ink shadow-2xs transition-all hover:!border-[#ADA9A0] hover:!bg-chalk active:scale-[0.98] disabled:opacity-40"
          >
            <svg className="h-4 w-4 text-graphite" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span>Back</span>
          </Button>
          <div className="flex gap-2">
            {step < STEPS.length - 1 ? (
              <Button
                type="button"
                onClick={next}
                disabled={busy}
                className="inline-flex items-center gap-2 !bg-[#1E293B] !px-5 !py-2.5 !text-[12.5px] !font-semibold text-white shadow-xs transition-all hover:!bg-black active:scale-[0.98]"
              >
                <span>Continue</span>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </Button>
            ) : (
              <Button
                type="button"
                onClick={create}
                disabled={busy}
                loading={busy}
                loadingText={isEdit ? 'Saving changes...' : 'Creating...'}
                className="inline-flex items-center gap-2 !bg-forest !px-5 !py-2.5 !text-[12.5px] !font-semibold text-white shadow-xs transition-all hover:!bg-[#15341e] active:scale-[0.98]"
              >
                {!busy && (
                  <svg className="h-4 w-4 text-lime" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                )}
                <span>{isEdit ? 'Save changes' : 'Create product'}</span>
              </Button>
            )}
          </div>
        </div>
      </Card>
    </>
  )
}
