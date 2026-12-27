import type { ReactNode } from 'react'

export function Field({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
  return (
    <div className="field">
      <div className="f-label">
        <span>{label}</span>
        {value !== undefined && <span className="f-value">{value}</span>}
      </div>
      {children}
    </div>
  )
}

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  disabled
}: {
  value: T
  options: { v: T; label: string; title?: string; disabled?: boolean }[]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          className={o.v === value ? 'active' : ''}
          onClick={() => onChange(o.v)}
          disabled={disabled || o.disabled}
          title={o.title}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SwitchRow({
  label,
  title,
  on,
  onChange
}: {
  label: string
  title?: string
  on: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="switch-row"
      onClick={() => onChange(!on)}
      title={title}
    >
      <span>{label}</span>
      <span className={`switch ${on ? 'on' : ''}`} />
    </button>
  )
}
