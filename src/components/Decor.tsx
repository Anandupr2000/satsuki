// Quiet decorative artwork for the storefront (pure SVG, no image files, hidden from screen readers).
// LaceSprig: soft white embroidery sprigs laid over the left edge of the hero photo.
// FloralSketch: a fine line-art blossom for the "new pieces and restocks" card.

const sprig = (x: number, y: number, s: number, r: number, k: string) => (
  <g key={k} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <path d="M0 0 C -4 -22 4 -44 0 -70" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
    {[0, 60, 120, 180, 240, 300].map((a) => <ellipse key={a} cx="0" cy="-70" rx="4.2" ry="11" transform={`rotate(${a} 0 -70)`} fill="#fff" fillOpacity=".62" />)}
    <circle cx="0" cy="-70" r="3" fill="#f4dcd0" fillOpacity=".9" />
    <ellipse cx="-9" cy="-30" rx="3.2" ry="8" transform="rotate(-38 -9 -30)" fill="#fff" fillOpacity=".55" />
    <ellipse cx="9" cy="-46" rx="3.2" ry="8" transform="rotate(38 9 -46)" fill="#fff" fillOpacity=".55" />
  </g>
)

export function LaceSprig({ className = '' }: { className?: string }) {
  return (
    <svg className={`decor-lace ${className}`} viewBox="0 0 120 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs><filter id="lace-soft"><feGaussianBlur stdDeviation=".55" /></filter></defs>
      <g filter="url(#lace-soft)">
        {sprig(34, 150, 1, -14, 'a')}
        {sprig(78, 290, 1.15, 12, 'b')}
        {sprig(30, 410, 1.05, -6, 'c')}
        {sprig(92, 70, .7, 18, 'd')}
        {[[58, 40], [22, 210], [100, 200], [64, 350], [14, 320], [104, 128]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 2 : 3} fill="#fff" fillOpacity=".6" />)}
      </g>
    </svg>
  )
}

export function FloralSketch({ className = '' }: { className?: string }) {
  const petal = 'M0 0 C -14 -16 -12 -42 0 -54 C 12 -42 14 -16 0 0 Z'
  return (
    <svg className={`decor-floral ${className}`} viewBox="0 0 160 170" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#b9826f" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M82 168 C 80 140 86 120 80 92" />
        <path d="M82 138 C 62 130 50 114 46 98 C 66 100 78 112 82 138 Z" fill="#f2cfc1" fillOpacity=".35" />
        <path d="M84 124 C 104 118 116 104 120 88 C 100 90 88 102 84 124 Z" fill="#f2cfc1" fillOpacity=".3" />
        <g transform="translate(80 92)">
          {[-64, -32, 0, 32, 64].map((a) => <path key={a} d={petal} transform={`rotate(${a})`} fill="#f2cfc1" fillOpacity={a === 0 ? '.5' : '.32'} />)}
          {[-46, -16, 16, 46].map((a) => <path key={a} d={petal} transform={`rotate(${a}) scale(.62)`} stroke="#c99a8a" />)}
        </g>
        <path d="M30 150 C 34 138 44 132 52 134 M130 142 C 126 132 118 126 110 128" stroke="#cfa896" />
        <circle cx="24" cy="60" r="2" fill="#e8c2b2" stroke="none" /><circle cx="138" cy="48" r="2.4" fill="#e8c2b2" stroke="none" /><circle cx="128" cy="86" r="1.6" fill="#e8c2b2" stroke="none" />
      </g>
    </svg>
  )
}
