import { forwardRef, type ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'
type Size = 'md' | 'lg' | 'sm'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-primary-ink shadow-sm hover:brightness-110',
  secondary: 'bg-surface text-ink ring-1 ring-line hover:bg-surface-2',
  ghost: 'text-primary hover:bg-primary-soft',
  danger: 'bg-danger-soft text-danger ring-1 ring-danger/20 hover:brightness-95',
  accent: 'bg-accent-soft text-accent-ink ring-1 ring-accent/30 hover:brightness-95',
}
const SIZES: Record<Size, string> = {
  sm: 'min-h-11 px-3 text-sm',           // 44 px minimum même en petit
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-14 px-5 text-base',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block, className = '', type = 'button', ...props }, ref,
) {
  return (
    <button ref={ref} type={type}
      className={`pressable inline-flex items-center justify-center gap-2 rounded-xl font-semibold disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${block ? 'w-full' : ''} ${className}`}
      {...props} />
  )
})
