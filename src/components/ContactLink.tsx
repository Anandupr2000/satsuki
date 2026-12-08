// A "contact the shop" link from the CMS (Account settings → General). Only real web links are ever rendered.
const safe = (u?: string | null) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null)

export function ContactLink({ text, label, url }: { text?: string; label: string; url?: string | null }) {
  const href = safe(url)
  if (!href) return null
  return (
    <p className="order-contact">
      {text ? <>{text} </> : null}
      <a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    </p>
  )
}
