import { StoreLink } from '@/components/StoreLink'

type Props = { href: string; newTab?: boolean; className?: string; onClick?: () => void; children: React.ReactNode }

// Internal paths use Next's Link; full URLs open as normal anchors.
export function SmartLink({ href, newTab, className, onClick, children }: Props) {
  const external = /^(https?:)?\/\//.test(href) || href.startsWith('mailto:') || href.startsWith('tel:')
  if (external || newTab) {
    return (
      <a href={href} className={className} onClick={onClick} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined}>
        {children}
      </a>
    )
  }
  return <StoreLink href={href} className={className} onClick={onClick}>{children}</StoreLink>
}