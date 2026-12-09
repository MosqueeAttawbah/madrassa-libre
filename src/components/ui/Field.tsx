import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

export const inputClass =
  'w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 aria-invalid:border-danger'

function Wrapper({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-ink">{label}</label>
      {children}
      {error ? <p id={`${id}-err`} className="text-sm text-danger">{error}</p>
        : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

type Common = { label: string; error?: string; hint?: string }

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Common>(
  function TextField({ label, error, hint, className = '', type, ...props }, ref) {
    const id = useId()
    const [visible, setVisible] = useState(false)
    const mdp = type === 'password'
    const input = (
      <input ref={ref} id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
        type={mdp && visible ? 'text' : type} className={`${inputClass} ${mdp ? 'pe-12' : ''} ${className}`} {...props} />
    )
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        {mdp ? (
          <div className="relative">
            {input}
            {/* Afficher / masquer le mot de passe */}
            <button type="button" onClick={() => setVisible((v) => !v)}
              aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={visible}
              className="pressable absolute inset-y-0 end-0 grid w-12 place-items-center rounded-e-xl text-muted hover:text-primary">
              {visible ? <EyeOff aria-hidden size={20} /> : <Eye aria-hidden size={20} />}
            </button>
          </div>
        ) : input}
      </Wrapper>
    )
  })

export const SelectField = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & Common>(
  function SelectField({ label, error, hint, className = '', children, ...props }, ref) {
    const id = useId()
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        <select ref={ref} id={id} aria-invalid={!!error} className={`${inputClass} ${className}`} {...props}>{children}</select>
      </Wrapper>
    )
  })

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Common>(
  function TextAreaField({ label, error, hint, className = '', ...props }, ref) {
    const id = useId()
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        <textarea ref={ref} id={id} aria-invalid={!!error} className={`${inputClass} py-2.5 ${className}`} rows={3} {...props} />
      </Wrapper>
    )
  })
