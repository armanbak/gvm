import { useLayoutEffect, useRef, useState } from 'react'

interface ClampedTextProps {
  text: string
  /** Number of visible lines while collapsed. */
  lines?: number
  className?: string
  /** Preserve author line breaks while collapsed. */
  preserveLines?: boolean
  /** Label shown for the expand control. */
  moreLabel?: string
  lessLabel?: string
}

/**
 * A description that collapses after a few lines and only offers a toggle when
 * the text actually overflows. Measuring the rendered element (rather than the
 * character count) keeps short descriptions clean and long ones readable.
 */
export function ClampedText({
  text,
  lines = 2,
  className = '',
  preserveLines = false,
  moreLabel = 'Show more',
  lessLabel = 'Show less',
}: ClampedTextProps) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [canExpand, setCanExpand] = useState(false)

  useLayoutEffect(() => {
    if (expanded) return
    const element = ref.current
    if (!element) return
    setCanExpand(element.scrollHeight > element.clientHeight + 1)
  }, [text, lines, expanded])

  return (
    <div className="min-w-0">
      <p
        ref={ref}
        className={[
          'overflow-hidden',
          preserveLines ? 'whitespace-pre-line' : '',
          '[overflow-wrap:anywhere]',
          className,
        ].join(' ')}
        style={
          expanded
            ? undefined
            : {
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: lines,
              }
        }
      >
        {text}
      </p>
      {canExpand && (
        <button
          type="button"
          className="mt-1 text-xs font-semibold text-accent-strong hover:underline"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? lessLabel : moreLabel}
        </button>
      )}
    </div>
  )
}
