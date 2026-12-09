import { useId } from 'react'

/** Tampon rouge « ✓ PAYÉ » (fiche famille soldée). */
export function TamponPaye({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 300 120" role="img" aria-label="Payé" className={className}>
      <defs>
        <filter id={`g${id}`} x="0" y="0" width="1" height="1">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.4 1.6" result="m" />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#g${id})`} fill="none" stroke="#e1252b" strokeLinecap="round" strokeLinejoin="round">
        <path d="M62 22 H18 Q8 22 8 32 V92 Q8 102 18 102 H62" strokeWidth="7" />
        <path d="M60 102 Q 62 96 66 84" strokeWidth="7" />
        <path d="M20 60 L40 84 L80 14" strokeWidth="12" />
        <path d="M90 108 L292 92" strokeWidth="6" />
        <text x="94" y="92" fontFamily="Arial Black,Arial,sans-serif" fontWeight="900" fontSize="74" fill="#e1252b" stroke="none" letterSpacing="2">PAYÉ</text>
      </g>
    </svg>
  )
}
