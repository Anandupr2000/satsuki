// A "contact the shop" link from the CMS (Account settings → General). Only real web links are ever rendered.
const safe = (u?: string | null) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null)

export function ContactLink({ text, label, url, underline = false }: { text?: string; label: string; url?: string | null; underline?: boolean }) {
  const href = safe(url)
  if (!href) return null
  return (
    <p className="contact-link">
      {text ? <>{text} </> : null}
      <a className={underline ? 'contact-link__link--underline' : undefined} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    </p>
  )
}
