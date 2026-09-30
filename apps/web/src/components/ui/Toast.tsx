import { useEffect, useRef, useState } from 'react'

interface ToastProps {
  message: string | null
  onExpire: () => void
}

const LIFETIME = 2500

/**
 * One line of feedback that clears itself. It announces through `role="status"`
 * rather than stealing focus, so a copy confirmation never interrupts typing.
 */
export function Toast({ message, onExpire }: ToastProps) {
  const expire = useRef(onExpire)
  const [visible, setVisible] = useState<string | null>(null)

  useEffect(() => {
    expire.current = onExpire
  })

  useEffect(() => {
    setVisible(message)
    if (!message) return
    const timer = setTimeout(() => expire.current(), LIFETIME)
    return () => clearTimeout(timer)
  }, [message])

  if (!visible) return null
  return (
    <div
      role="status"
      className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-center text-sm font-semibold shadow-card"
    >
      {visible}
    </div>
  )
}
