/**
 * Choose dummy answers for form controls.
 *
 * Values are recognisably fake. Contact details, passwords, files and payment
 * fields are never filled unless a target explicitly allows contact details,
 * and even then only with reserved example values.
 */

export const DUMMY = {
  text: 'Test entry for design system component audit',
  givenName: 'Test',
  familyName: 'Audit',
  fullName: 'Test Audit',
  // Documented by HMRC as a test value that is never allocated
  nationalInsurance: 'QQ123456C',
  // Not an allocated postcode
  postcode: 'AA1 1AA',
  // Ofcom reserves 07700 900000 to 900999 for drama use
  phone: '07700 900123',
  // example.com is reserved by RFC 2606
  email: 'component-audit@example.com',
  date: { day: '1', month: '1', year: '1990' }
}

const CONTACT = /\b(e-?mail|phone|mobile|telephone|contact number|text message|sms)\b/i
const PAYMENT = /\b(card number|sort code|account number|iban|security code|cvv|expiry)\b/i
const DECLARATION = /\b(declare|declaration|agree|consent|certify|confirm that|terms|accept)\b/i

/**
 * @typedef {{
 *   kind: 'text' | 'textarea' | 'select' | 'radio' | 'checkbox',
 *   type?: string,
 *   name?: string,
 *   label?: string,
 *   autocomplete?: string,
 *   required?: boolean,
 *   min?: string,
 *   max?: string,
 *   options?: { value: string, label: string }[]
 * }} Control
 */

/**
 * @typedef {{ action: 'fill', value: string }
 *   | { action: 'select', value: string }
 *   | { action: 'choose', value: string }
 *   | { action: 'skip' }
 *   | { action: 'stop', reason: string }} Answer
 */

/**
 * @param {Control} control
 */
function describe(control) {
  return `${control.label ?? ''} ${control.name ?? ''}`.trim()
}

/**
 * Pick an answer for a control.
 *
 * @param {Control} control
 * @param {{ answers?: { match: string, value: string }[], allowContactFields?: boolean }} [options]
 * @returns {Answer}
 */
export function answerFor(control, { answers = [], allowContactFields = false } = {}) {
  const text = describe(control)
  const autocomplete = control.autocomplete ?? ''
  const type = (control.type ?? '').toLowerCase()

  if (type === 'password') return { action: 'stop', reason: 'login' }
  if (type === 'file') return { action: 'stop', reason: 'file-upload' }
  if (/^cc-/.test(autocomplete) || PAYMENT.test(text)) {
    return { action: 'stop', reason: 'payment' }
  }

  for (const override of answers) {
    if (new RegExp(override.match, 'i').test(text)) {
      if (control.kind === 'radio' || control.kind === 'select') {
        const wanted = new RegExp(`^${override.value}$`, 'i')
        const option = control.options?.find(
          (o) => wanted.test(o.label.trim()) || wanted.test(o.value)
        )
        if (option) {
          return { action: control.kind === 'radio' ? 'choose' : 'select', value: option.value }
        }
        continue
      }
      return { action: 'fill', value: override.value }
    }
  }

  const isContact =
    type === 'email' ||
    type === 'tel' ||
    /^(email|tel)/.test(autocomplete) ||
    CONTACT.test(text)
  if (isContact) {
    if (!allowContactFields) {
      return control.required === false
        ? { action: 'skip' }
        : { action: 'stop', reason: 'needs-contact-details' }
    }
    const isEmail = type === 'email' || autocomplete === 'email' || /e-?mail/i.test(text)
    return { action: 'fill', value: isEmail ? DUMMY.email : DUMMY.phone }
  }

  if (control.kind === 'select') {
    const option = control.options?.find((o) => o.value !== '')
    return option ? { action: 'select', value: option.value } : { action: 'skip' }
  }

  if (control.kind === 'radio') {
    const option = control.options?.[0]
    return option ? { action: 'choose', value: option.value } : { action: 'skip' }
  }

  if (control.kind === 'checkbox') {
    const option = control.options?.[0]
    if (!option) return { action: 'skip' }
    if (DECLARATION.test(`${text} ${option.label}`)) {
      return { action: 'stop', reason: 'declaration' }
    }
    return control.required ? { action: 'choose', value: option.value } : { action: 'skip' }
  }

  const name = `${control.name ?? ''} ${control.autocomplete ?? ''}`.toLowerCase()
  if (/bday-day|(^|[-_ ])day($|[-_ ])/.test(name)) return { action: 'fill', value: DUMMY.date.day }
  if (/bday-month|(^|[-_ ])month($|[-_ ])/.test(name)) {
    return { action: 'fill', value: DUMMY.date.month }
  }
  if (/bday-year|(^|[-_ ])year($|[-_ ])/.test(name)) {
    return { action: 'fill', value: DUMMY.date.year }
  }
  if (/national.?insurance|\bni.?number\b|\bnino\b/i.test(text)) {
    return { action: 'fill', value: DUMMY.nationalInsurance }
  }
  if (/postal-code|postcode/i.test(`${autocomplete} ${text}`)) {
    return { action: 'fill', value: DUMMY.postcode }
  }
  if (/given-name|first name/i.test(`${autocomplete} ${text}`)) {
    return { action: 'fill', value: DUMMY.givenName }
  }
  if (/family-name|last name|surname/i.test(`${autocomplete} ${text}`)) {
    return { action: 'fill', value: DUMMY.familyName }
  }
  if (/^name$|full name|your name/i.test(`${autocomplete} ${text}`.trim())) {
    return { action: 'fill', value: DUMMY.fullName }
  }

  if (type === 'number') {
    const min = Number(control.min)
    return { action: 'fill', value: String(Number.isFinite(min) && control.min !== '' ? min : 1) }
  }
  if (type === 'url') return { action: 'fill', value: 'https://example.com' }
  if (type === 'date') return { action: 'fill', value: '1990-01-01' }

  return { action: 'fill', value: DUMMY.text }
}
