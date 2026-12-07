'use client'
import { useState } from 'react'

export function CopyLink({ url, copy, copied, share, shareText }: { url: string; copy: string; copied: string; share: string; shareText: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="link-box">
      <input readOnly value={url} aria-label={copy} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setDone(true)
            setTimeout(() => setDone(false), 1800)
          } catch {}
        }}
      >
        {done ? copied : copy}
      </button>
      <a className="btn-outline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`}>
        {share}
      </a>
    </div>
  )
}