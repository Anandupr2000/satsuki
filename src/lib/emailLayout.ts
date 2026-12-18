// Shared branded email card (beige page, bordered card, badge, banner, details strip, button, link box, footnote).
// Table-based with inline CSS only, so it holds up in Gmail / Outlook / Apple Mail. No remote images.

export const esc = (t: unknown) =>
  String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const isHttpUrl = (u: string) => /^https?:\/\/\S+$/i.test(u)

export type CardInput = {
  brand: string
  colour?: string
  badge: string
  title: string
  /** Plain paragraphs (already text, will be escaped). */
  paragraphs?: string[]
  details?: { label: string; value: string }[]
  cta?: { label: string; url: string }
  linkNote?: string
  footnote?: string
  /** Three glyphs shown in the banner. */
  icons?: [string, string, string]
}

const INK = '#2b1d14'
const MUTED = '#6f5d50'

export function renderEmailCard(i: CardInput): string {
  const c = /^#[0-9a-f]{3,8}$/i.test(i.colour || '') ? (i.colour as string) : '#774b30'
  const icons = i.icons ?? ['✦', '↗', '✔']
  const hex = (g: string) =>
    `<td align="center" style="width:64px"><div style="width:56px;height:56px;line-height:56px;border-radius:16px;background:#e4c9a8;border:2px solid #fff8ee;color:${c};font-size:24px;text-align:center">${esc(g)}</div></td>`
  const dash = `<td style="width:40px"><div style="border-top:2px dashed #d3b896;height:0;font-size:0;line-height:0">&nbsp;</div></td>`
  const banner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1e6d6;border-radius:12px;margin:0 0 24px"><tr><td align="center" style="padding:28px 12px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${hex(icons[0])}${dash}${hex(icons[1])}${dash}${hex(icons[2])}</tr></table></td></tr></table>`

  const paras = (i.paragraphs || [])
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${MUTED}">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('')

  const details = i.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f1e8;border:1px solid #e6dccf;border-radius:10px;margin:8px 0 22px"><tr>${i.details
        .map(
          (d) =>
            `<td valign="top" style="padding:14px 16px"><div style="font-size:12px;color:${MUTED};margin-bottom:4px">${esc(d.label)}</div><div style="font-size:14px;font-weight:700;color:${INK}">${esc(d.value)}</div></td>`,
        )
        .join('')}</tr></table>`
    : ''

  const url = i.cta && isHttpUrl(i.cta.url) ? i.cta.url : ''
  const button = url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="background:${c};border-radius:8px"><a href="${esc(url)}" style="display:inline-block;padding:13px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none">${esc(i.cta!.label)}&nbsp;&rarr;</a></td></tr></table>`
    : ''
  const linkBox = url
    ? `<div style="border-top:1px solid #e6dccf;padding-top:18px"><div style="font-size:13px;color:${MUTED};margin-bottom:10px">${esc(i.linkNote || 'Or copy and paste this link into your browser:')}</div><div style="background:#f7f1e8;border:1px solid #e6dccf;border-radius:8px;padding:12px 14px;font-family:Consolas,Menlo,monospace;font-size:12px;line-height:1.6;color:${INK};word-break:break-all"><a href="${esc(url)}" style="color:${INK};text-decoration:none">${esc(url)}</a></div></div>`
    : ''
  const foot = i.footnote
    ? `<tr><td style="border-top:1px solid #e6dccf;padding:18px 28px;font-size:13px;line-height:1.5;color:${MUTED}"><span style="color:${c}">&#128737;</span>&nbsp; ${esc(i.footnote)}</td></tr>`
    : ''

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f8f5f0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5f0"><tr><td align="center" style="padding:32px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fcfaf6;border:1px solid #e6dccf;border-radius:16px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:${INK}"><tr><td style="padding:22px 28px;border-bottom:1px solid #e6dccf"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-family:Georgia,serif;font-size:26px;letter-spacing:.06em;color:${c}">${esc(i.brand)}</td><td align="right"><span style="display:inline-block;background:#ecdcc8;color:${MUTED};font-size:12px;padding:5px 12px;border-radius:6px">${esc(i.badge)}</span></td></tr></table></td></tr><tr><td style="padding:24px 28px 28px">${banner}<h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:${INK}">${esc(i.title)}</h1>${paras}${details}${button}${linkBox}</td></tr>${foot}</table></td></tr></table></body></html>`
}
