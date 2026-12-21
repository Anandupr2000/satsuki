import { getPayloadClient } from './payload'
import { cachedRead } from './cache'

// One source of truth: the CMS fields (AccountSettings global) are generated from this object,
// and the pages read it through getAccountSettings(), so every string here is editable in the CMS.
export const ACCOUNT_DEFAULTS = {
  general: {
    accountLabel: 'Account',
    maskPrivateLink: true,
    contactLabel: 'Message us on Instagram',
    contactUrl: 'https://www.instagram.com/satsuki.co',
  },
  tracking: {
    title: 'Your order',
    placedOn: 'Placed on',
    stepPlaced: 'Order placed',
    stepPaid: 'Order processed',
    stepPacked: 'Packed',
    stepShipped: 'Shipped',
    statusProcessing: 'Order placed, processing',
    processingNote: 'We are checking your payment. Your order will update here once it is confirmed.',
    cancelledReasonExpired: 'The payment window closed before we received confirmation.',
    cancelledReasonFailed: 'The payment could not be completed.',
    stepDelivered: 'Delivered',
    statusCancelled: 'Cancelled',
    statusRefunded: 'Refunded',
    itemsTitle: 'Items',
    quantityLabel: 'Qty',
    totalLabel: 'Total',
    addressTitle: 'Delivery address',
    courierTitle: 'Delivery partner',
    courierName: 'Courier',
    trackingNumber: 'Tracking number',
    trackingLink: 'Track with the courier',
    noCourierYet: 'Tracking details will appear here once your order is on its way.',
    cancelledNotice: 'This order was cancelled. If you have any questions, we are happy to help.',
    refundedNotice: 'This order was refunded.',
    cancelledContactText: 'Questions about this order?',
    helpText: 'Need help with this order?',
    maskedNote: 'Some personal details are hidden on this page. Log in to see them in full.',
    createAccountTitle: 'Keep all your orders in one place',
    createAccountText: 'Create an account to see every order you place with us.',
    createAccountButton: 'Create an account',
    accountExistsText: 'You have an account with us. Log in to see all your orders.',
    loginButton: 'Log in',
  },
  login: {
    title: 'Log in',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    button: 'Log in',
    busy: 'Logging in',
    forgotLink: 'Forgot your password?',
    registerPrompt: 'New here?',
    registerLink: 'Create an account',
    error: 'Email or password is incorrect.',
    locked: 'Too many attempts. Please try again in a few minutes.',
  },
  register: {
    title: 'Create an account',
    nameLabel: 'Name',
    emailLabel: 'Email',
    phoneLabel: 'Phone (optional)',
    passwordLabel: 'Password',
    passwordHint: 'At least 8 characters',
    button: 'Create account',
    busy: 'Creating account',
    loginPrompt: 'Already have an account?',
    loginLink: 'Log in',
    fromOrderIntro: 'Your details from order {orderNumber} are filled in. Just choose a password.',
    exists: 'An account with this email already exists. Please log in instead.',
    weakPassword: 'Choose a password with at least 8 characters.',
    invalid: 'Please check your details and try again.',
  },
  forgot: {
    title: 'Forgot your password?',
    intro: 'Enter your email and we will send you a link to choose a new one.',
    emailLabel: 'Email',
    button: 'Send reset link',
    busy: 'Sending',
    sent: 'If an account exists for that email, a reset link is on its way.',
    backToLogin: 'Back to log in',
  },
  reset: {
    title: 'Choose a new password',
    passwordLabel: 'New password',
    passwordHint: 'At least 8 characters',
    button: 'Save password',
    busy: 'Saving',
    invalidLink: 'This reset link has expired or was already used. Please request a new one.',
    weakPassword: 'Choose a password with at least 8 characters.',
    requestNew: 'Request a new link',
  },
  setup: {
    title: 'Choose your password',
    intro: 'Your account is almost ready. Choose a password to finish setting it up. You will then log in with your email address and this password.',
    passwordLabel: 'New password',
    confirmLabel: 'Confirm password',
    passwordHint: 'At least 12 characters, with an uppercase letter, a lowercase letter, a number and a symbol.',
    button: 'Save password',
    busy: 'Saving',
    mismatch: 'The two passwords do not match.',
    invalidLink: 'This link has expired, was already used, or is not valid. If you already chose a password, log in instead.',
    error: 'We could not finish setting up your account just now. Please try again in a moment.',
    loginLink: 'Go to log in',
  },
  verify: {
    successTitle: 'Email confirmed',
    successText: 'Thank you. Your email address is confirmed and your earlier orders are now in your account.',
    failTitle: 'Link not valid',
    failText: 'This link has expired or is not valid. Log in and ask for a new one from your account page.',
    continue: 'Go to your account',
  },
  account: {
    title: 'Your account',
    ordersTitle: 'Your orders',
    noOrders: 'You have no orders yet.',
    viewOrder: 'View order',
    logout: 'Log out',
    unverifiedNotice: 'Please confirm your email address using the link we sent you.',
    resendVerification: 'Send the link again',
    resendDone: 'We have sent you a new link.',
    emailProblem: 'We could not send an email just now. Please try again later or contact us.',
  },
  confirm: {
    title: 'Thank you.',
    body: 'Your order is placed and your payment went through. There is nothing more you need to do.',
    orderNumberLabel: 'Order number',
    linkIntro: 'Follow your order any time with this private link:',
    copy: 'Copy link',
    copied: 'Copied',
    share: 'Share on WhatsApp',
    processing: 'We are finalising your order. This page updates by itself.',
    accountTitle: 'Keep your orders in one place',
    accountText: 'Create an account to see every order in one place.',
    accountButton: 'Create an account',
    viewOrder: 'View your order',
    setupDone: 'Your password is saved. Log in with your email address and this password to see your order.',
    setupEmailSent: 'We sent a link to {email} so you can choose your password. It works for 24 hours.',
    setupFallback: 'Did not get the email? Check your spam folder, or contact us with your order number and we will help.',
    continue: 'Keep browsing',
  },
  reminder: {
    title: 'Your order is waiting',
    body: 'You started an order and have not finished paying yet. Continue where you left off to keep your items.',
    orderLabel: 'Order',
    timeLabel: 'Time left',
    button: 'Continue to payment',
    cancelledLine: 'You went back before paying. Your items are still held for you for a little while.',
    endedLine: 'That payment page has closed, so the items went back on the shelf. Your bag is still here if you would like to try again.',
    retryLine: 'We could not reopen the payment page just now. Please try again in a moment.',
  },
}

export type AccountSettings = typeof ACCOUNT_DEFAULTS
export const GROUP_LABELS: Record<keyof AccountSettings, string> = {
  general: 'General',
  tracking: 'Order progress',
  login: 'Log in',
  register: 'Create account',
  forgot: 'Forgot password',
  reset: 'Reset password',
  setup: 'Set password (account from an order)',
  verify: 'Email confirmation',
  account: 'Account page',
  confirm: 'After payment',
  reminder: 'Finish your order',
}

// Fills any empty CMS value with its default so pages never show blanks.
export function mergeDefaults<T>(def: T, val: any): T {
  if (def && typeof def === 'object' && !Array.isArray(def)) {
    const out: any = {}
    for (const k of Object.keys(def as object)) out[k] = mergeDefaults((def as any)[k], val?.[k])
    return out
  }
  return (val === null || val === undefined || val === '' ? def : val) as T
}

export async function getAccountSettings(): Promise<AccountSettings> {
  let raw: any = {}
  try {
    raw = await cachedRead('account-settings', async () => (await (await getPayloadClient()) as any).findGlobal({ slug: 'account-settings', depth: 0 }))
  } catch {}
  return mergeDefaults(ACCOUNT_DEFAULTS, raw)
}

export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))