import { renderEmailCard } from '../emailLayout'

const BRAND = 'SATSUKI'
const COLOUR = '#774b30'
const roleLabel = (r?: string) => (r ? r.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Staff')

/** Generic wrapper used for security alerts and any plain staff notice. */
export const noticeHtml = (title: string, text: string) =>
  renderEmailCard({ brand: BRAND, colour: COLOUR, badge: 'Security Notice', title, paragraphs: text.split(/\n{2,}|\n/).filter(Boolean), footnote: 'This is an automated message from the SATSUKI admin.', icons: ['🛡', '↗', '✔'] })

export const inviteHtml = (url: string, opts: { role?: string; emergency?: boolean } = {}) =>
  renderEmailCard({
    brand: BRAND, colour: COLOUR, badge: opts.emergency ? 'Emergency Admin' : 'Staff Invite',
    title: 'You have been invited to the SATSUKI admin',
    paragraphs: ['An administrator created a staff account for you. Choose your own password within the next 24 hours to activate your access.'],
    details: [{ label: 'Assigned role', value: roleLabel(opts.role) }, { label: 'Workspace', value: 'SATSUKI Admin' }, { label: 'Link validity', value: '24h · Single use' }],
    cta: { label: 'Choose your password', url },
    linkNote: 'Or copy and paste this invitation link into your browser:',
    footnote: 'If you were not expecting this invitation, you can safely ignore this email. Your account will not be activated unless you choose a password.',
    icons: ['🚀', '↗', '✔'],
  })

export const resetHtml = (url: string, intro: string) =>
  renderEmailCard({
    brand: BRAND, colour: COLOUR, badge: 'Password Reset',
    title: 'Reset your staff password',
    paragraphs: [intro],
    details: [{ label: 'Workspace', value: 'SATSUKI Admin' }, { label: 'Link validity', value: '30 min · Single use' }],
    cta: { label: 'Choose a new password', url },
    footnote: 'If you did not ask for this, you can ignore this email. Your password has not changed.',
    icons: ['🔑', '↗', '✔'],
  })
