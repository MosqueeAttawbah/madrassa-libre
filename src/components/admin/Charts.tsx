import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Graphiques mono-série en SVG (pas de légende : le titre nomme la série).
 * Marques fines, barres arrondies posées sur la ligne de base, grille discrète,
 * infobulle au survol/au toucher, tableau accessible équivalent.
 */
export interface Point { label: string; value: number; display: string }

const H = 180
const M = { top: 16, right: 8, bottom: 26, left: 44 }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(240, e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return Math.ceil(v / p / 2) * 2 * p
}

function Frame({ title, points, children, yTicks, tick }: {
  title: string
  points: Point[]
  yTicks: number[]
  tick: (v: number) => string
  children: (ctx: { w: number; x0: number; iw: number; ih: number; y: (v: number) => number }) => ReactNode
}) {
  const [ref, w] = useWidth()
  const iw = w - M.left - M.right
  const ih = H - M.top - M.bottom
  const max = yTicks[yTicks.length - 1] ?? 1
  const y = (v: number) => M.top + ih - (v / max) * ih
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-semibold">{title}</figcaption>
      <div ref={ref} className="relative">
        <svg width={w} height={H} role="img" aria-label={title} className="block overflow-visible">
          {yTicks.map((tv) => (
            <g key={tv}>
              <line x1={M.left} x2={w - M.right} y1={y(tv)} y2={y(tv)} stroke="var(--c-line)" strokeWidth={1} strokeDasharray={tv === 0 ? undefined : '2 4'} />
              <text x={M.left - 8} y={y(tv)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--c-muted)">{tick(tv)}</text>
            </g>
          ))}
          {children({ w, x0: M.left, iw, ih, y })}
        </svg>
      </div>
      <details className="text-sm text-muted">
        <summary className="min-h-9 cursor-pointer">Voir les données</summary>
        <table className="mt-1 w-full text-ink">
          <tbody>{points.map((p) => <tr key={p.label} className="border-t border-line"><td className="py-1">{p.label}</td><td className="text-end tabular-nums">{p.display}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}

function Tooltip({ x, y, point, w }: { x: number; y: number; point: Point; w: number }) {
  const left = Math.min(Math.max(x, 60), w - 60)
  return (
    <foreignObject x={left - 60} y={Math.max(0, y - 46)} width={120} height={40} className="pointer-events-none overflow-visible">
      <div className="rounded-lg bg-ink px-2 py-1 text-center text-xs text-bg shadow-md">
        <div className="opacity-80">{point.label}</div>
        <div className="font-semibold tabular-nums">{point.display}</div>
      </div>
    </foreignObject>
  )
}

export function BarChart({ title, points, tick }: { title: string; points: Point[]; tick: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)))
  const ticks = [0, max / 2, max]
  const best = points.reduce((b, p, i) => (p.value > (points[b]?.value ?? -1) ? i : b), 0)
  return (
    <Frame title={title} points={points} yTicks={ticks} tick={tick}>
      {({ w, x0, iw, y }) => {
        const band = iw / Math.max(points.length, 1)
        const bw = Math.min(36, band - 2) // ≥ 2 px d'écart entre barres
        return points.map((p, i) => {
          const cx = x0 + band * i + band / 2
          const top = y(p.value)
          const base = y(0)
          const h = Math.max(0, base - top)
          const r = Math.min(4, h, bw / 2)
          const d = `M${cx - bw / 2},${base} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${base} Z`
          return (
            <g key={p.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setHover(i)}>
              <rect x={cx - band / 2} y={0} width={band} height={H} fill="transparent" /> {/* zone de survol élargie */}
              {h > 0 && <path d={d} fill="var(--c-chart)" opacity={hover === null || hover === i ? 1 : 0.55} />}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--c-muted)">{p.label}</text>
              {i === best && hover === null && p.value > 0 && (
                <text x={cx} y={top - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--c-ink)">{p.display}</text>
              )}
              {hover === i && <Tooltip x={cx} y={top} point={p} w={w} />}
            </g>
          )
        })
      }}
    </Frame>
  )
}

export function LineChart({ title, points, max = 100, tick }: { title: string; points: Point[]; max?: number; tick: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const ticks = [0, max / 2, max]
  return (
    <Frame title={title} points={points} yTicks={ticks} tick={tick}>
      {({ w, x0, iw, ih, y }) => {
        const step = points.length > 1 ? iw / (points.length - 1) : 0
        const xs = points.map((_, i) => x0 + step * i)
        const path = points.map((p, i) => `${i ? 'L' : 'M'}${xs[i]},${y(p.value)}`).join(' ')
        const last = points.length - 1
        return (
          <g onPointerLeave={() => setHover(null)}>
            <path d={path} fill="none" stroke="var(--c-chart)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) => (
              <g key={p.label}>
                <rect x={xs[i]! - step / 2} y={M.top} width={Math.max(step, 24)} height={ih} fill="transparent"
                  onPointerEnter={() => setHover(i)} onClick={() => setHover(i)} />
                {i % Math.max(1, Math.ceil(points.length / 5)) === 0 && (
                  <text x={xs[i]} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--c-muted)">{p.label}</text>
                )}
              </g>
            ))}
            {last >= 0 && hover === null && (
              <>
                <circle cx={xs[last]} cy={y(points[last]!.value)} r={4} fill="var(--c-chart)" stroke="var(--c-surface)" strokeWidth={2} />
                <text x={xs[last]} y={y(points[last]!.value) - 10} textAnchor="end" fontSize={11} fontWeight={600} fill="var(--c-ink)">{points[last]!.display}</text>
              </>
            )}
            {hover !== null && points[hover] && (
              <g className="pointer-events-none">
                <line x1={xs[hover]} x2={xs[hover]} y1={M.top} y2={M.top + ih} stroke="var(--c-muted)" strokeWidth={1} strokeDasharray="2 3" />
                <circle cx={xs[hover]} cy={y(points[hover].value)} r={5} fill="var(--c-chart)" stroke="var(--c-surface)" strokeWidth={2} />
                <Tooltip x={xs[hover]!} y={y(points[hover].value)} point={points[hover]} w={w} />
              </g>
            )}
          </g>
        )
      }}
    </Frame>
  )
}
