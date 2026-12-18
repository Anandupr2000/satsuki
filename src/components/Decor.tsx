// Quiet decorative artwork for the storefront (pure SVG, no image files, hidden from screen readers).
// LeafShadow: a soft leaf-branch shadow on the wall at the left of the hero photo.
// FloralSketch: a fine line-art blossom for the "new pieces and restocks" card.

export function LeafShadow({ className = '' }: { className?: string }) {
  // Soft shadow of a leafy branch, as if cast on the wall behind the model.
  const leaves: [number, number, number, number][] = [[58, 70, -38, 1], [92, 120, 34, 1.1], [52, 170, -42, 1.15], [98, 222, 38, 1.05], [60, 268, -34, 1], [104, 62, 44, .8], [46, 120, -64, .75], [90, 300, 30, .9]]
  return (
    <svg className={`decor-leaf ${className}`} viewBox="0 0 160 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs><filter id="leaf-soft"><feGaussianBlur stdDeviation="3.2" /></filter></defs>
      <g filter="url(#leaf-soft)" fill="#8a6657">
        <path d="M76 340 C 70 260 84 160 74 40" fill="none" stroke="#8a6657" strokeWidth="3" strokeLinecap="round" />
        {leaves.map(([x, y, r, k], i) => <ellipse key={i} cx={x} cy={y} rx={9 * k} ry={24 * k} transform={`rotate(${r} ${x} ${y})`} />)}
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
