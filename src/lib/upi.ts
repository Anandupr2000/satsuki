// Direct UPI QR helpers. Pure, no server imports: used by the checkout route, the payment page and the tests.

/** The standard UPI payment link. Amount, payee and order reference always come from server records, never the browser. */
export function buildUpiUri(v: { upiId: string; payeeName: string; amount: number; orderNumber: string }): string {
    const q = [
      ['pa', v.upiId], ['pn', v.payeeName], ['am', v.amount.toFixed(2)], ['cu', 'INR'],
      ['tn', `Order ${v.orderNumber}`.slice(0, 60)], ['tr', v.orderNumber.slice(0, 35)],
    ]
    return 'upi://pay?' + q.map(([k, val]) => `${k}=${encodeURIComponent(val)}`).join('&')
  }
  
  /** A UTR is 12 digits. Spaces are ignored. Returns null when it does not look right. */
  export function parseUtr(input: unknown): string | null {
    if (typeof input !== 'string') return null
    const d = input.replace(/[\s-]/g, '')
    return /^[0-9]{12}$/.test(d) ? d : null
  }
  export const maskUtr = (u: string) => '••••••••' + u.slice(-4)
  
  export type ShopperDetails = { name: string; email: string; phone: string; line1: string; line2: string; city: string; state: string; postalCode: string }
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
  
  /** Validates the contact/delivery details a UPI shopper types. Indian delivery only. */
  export function validateDetails(raw: any): { ok: true; value: ShopperDetails } | { ok: false; message: string } {
    const name = clean(raw?.name, 80), email = clean(raw?.email, 254).toLowerCase()
    const line1 = clean(raw?.line1, 120), line2 = clean(raw?.line2, 120), city = clean(raw?.city, 60), state = clean(raw?.state, 60)
    const postalCode = clean(raw?.postalCode, 10).replace(/\s/g, '')
    let phone = clean(raw?.phone, 20).replace(/[\s()-]/g, '')
    phone = phone.replace(/^\+?91/, '').replace(/^0/, '')
    if (name.length < 2) return { ok: false, message: 'Enter your full name.' }
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return { ok: false, message: 'Enter a valid email address.' }
    if (!/^[6-9][0-9]{9}$/.test(phone)) return { ok: false, message: 'Enter a valid 10-digit mobile number.' }
    if (line1.length < 3) return { ok: false, message: 'Enter your address.' }
    if (city.length < 2) return { ok: false, message: 'Enter your city.' }
    if (state.length < 2) return { ok: false, message: 'Enter your state.' }
    if (!/^[1-9][0-9]{5}$/.test(postalCode)) return { ok: false, message: 'Enter a valid 6-digit PIN code.' }
    return { ok: true, value: { name, email, phone: '+91' + phone, line1, line2, city, state, postalCode } }
  }
  