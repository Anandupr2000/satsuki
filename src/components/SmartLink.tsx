import Link from 'next/link'

type Props = { href: string; newTab?: boolean; className?: string; children: React.ReactNode }

// Internal paths use Next's Link; full URLs open as normal anchors.
export function SmartLink({ href, newTab, className, children }: Props) {
  const external = /^(https?:)?\/\//.test(href) || href.startsWith('mailto:') || href.startsWith('tel:')
  if (external || newTab) {
    return (
      <a href={href} className={className} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined}>
        {children}
      </a>
    )
  }
  return <Link href={href} className={className}>{children}</Link>
}