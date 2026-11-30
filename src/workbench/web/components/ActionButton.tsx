import type { ButtonHTMLAttributes, ReactNode } from "react"

export function ActionButton({
  children,
  variant = "secondary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  variant?: "primary" | "secondary" | "quiet"
}) {
  return (
    <button type="button" className={`button button-${variant}`} {...props}>
      {children}
    </button>
  )
}
