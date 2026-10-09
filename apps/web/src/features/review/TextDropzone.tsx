import { useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Camera, X } from '@phosphor-icons/react'

interface TextDropzoneProps {
  previewUrl: string | null
  disabled?: boolean
  onFile: (file: File | undefined) => void
  onClear: () => void
}

/**
 * Photo input for the text review: a dashed dropzone like the backup import,
 * with a live preview once a photo is picked. The file itself never leaves
 * this component — only the downscaled bytes go up.
 */
export function TextDropzone({ previewUrl, disabled, onFile, onClear }: TextDropzoneProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const reduceMotion = useReducedMotion() ?? false
  const [dragging, setDragging] = useState(false)

  if (previewUrl) {
    return (
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className="relative overflow-hidden rounded-control border border-border"
      >
        <img src={previewUrl} alt="Uploaded text photo" className="max-h-64 w-full object-contain bg-surface-2" />
        <button
          type="button"
          className="icon-btn absolute right-2 top-2 border border-border bg-surface"
          aria-label="Remove photo"
          disabled={disabled}
          onClick={onClear}
        >
          <X size={18} weight="bold" />
        </button>
      </motion.div>
    )
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Photo of your text"
        disabled={disabled}
        onChange={(event) => {
          onFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <motion.div
        whileTap={reduceMotion ? undefined : { scale: 0.985 }}
        className={[
          'rounded-control border border-dashed bg-surface-2 p-4 text-center transition-colors',
          dragging ? 'border-accent bg-accent-soft' : 'border-border',
        ].join(' ')}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          onFile(event.dataTransfer.files?.[0])
        }}
      >
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
        >
          <Camera size={18} weight="bold" />
          Take or choose a photo
        </button>
        <p className="muted-label mt-2">or drop a photo of your text here</p>
      </motion.div>
    </>
  )
}
