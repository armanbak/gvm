import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Flask } from '@phosphor-icons/react'
import { splitAffix, type LabDirection } from './labUtils'

interface TransformStageProps {
  source: string
  target: string | null
  direction: LabDirection
  loading: boolean
}

function Bubbles() {
  return (
    <span className="flex items-end gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="inline-block h-2 w-2 rounded-full bg-accent"
          animate={{ y: [0, -8, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
        />
      ))}
    </span>
  )
}

/** The playful centre of the lab: source word bubbles into its derivation. */
export function TransformStage({ source, target, direction, loading }: TransformStageProps) {
  const reduceMotion = useReducedMotion()
  const shown = target ?? source
  const { stem, affix } = splitAffix(shown, direction)
  const spring = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 260, damping: 22 }

  return (
    <div
      className="card flex flex-col items-center gap-4 overflow-hidden py-8"
      aria-live="polite"
    >
      <Flask size={28} className={loading ? 'text-accent-strong' : 'text-muted'} />
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-3">
        <motion.span
          key={`source-${source}`}
          initial={reduceMotion ? false : { opacity: 0, x: -12, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={spring}
          className="chip border border-border bg-surface-2 px-3 py-1.5 text-base"
        >
          {source}
        </motion.span>
        <motion.span
          animate={loading && !reduceMotion ? { rotate: [0, 8, -8, 0] } : { rotate: 0 }}
          transition={loading ? { duration: 0.8, repeat: Infinity } : { duration: 0.2 }}
          className="text-accent-strong"
          aria-hidden="true"
        >
          <ArrowRight size={22} weight="bold" />
        </motion.span>
        <AnimatePresence mode="wait" initial={false}>
          {loading || !target ? (
            <motion.span
              key="pending"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, scale: 0.9 }}
              className="chip border border-dashed border-border px-3 py-1.5 text-base text-muted"
            >
              {loading ? <Bubbles /> : '…'}
            </motion.span>
          ) : (
            <motion.span
              key={`target-${target}`}
              initial={reduceMotion ? false : { opacity: 0, x: 12, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, scale: 0.9 }}
              transition={spring}
              className="chip border border-accent bg-accent-soft px-3 py-1.5 text-base text-accent-strong"
            >
              <span>{stem}</span>
              {affix && (
                <motion.span
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 }}
                  className="font-bold underline decoration-wavy underline-offset-2"
                >
                  {affix}
                </motion.span>
              )}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <p className="muted-label">
        {loading ? 'Gemini is deriving…' : target ? 'Derived form' : 'Your result appears here'}
      </p>
    </div>
  )
}
