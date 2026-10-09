/** Originals this big are a wrong pick, not a photo: reject before decoding. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
/** Long edge after downscaling: readable for the model, small on the wire. */
export const MAX_IMAGE_DIMENSION = 1600

const SUPPORTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']

export type ImageProblem = 'type' | 'size' | 'decode'

export interface DownscaledImage {
  mimeType: 'image/jpeg'
  /** Base64 without the `data:` prefix, ready for the inline request part. */
  data: string
  width: number
  height: number
  /** Object URL of the original file, for the on-page preview. */
  previewUrl: string
}

/** The MIME types the worker accepts for inline review photos. */
export function isSupportedImageType(mime: string): boolean {
  return SUPPORTED_TYPES.includes(mime.toLowerCase())
}

/** Fit inside the long-edge cap, never upscale, always whole pixels. */
export function targetDimensions(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= MAX_IMAGE_DIMENSION || longest <= 0) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  }
  const scale = MAX_IMAGE_DIMENSION / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * Downscale a photo in the browser so only a small JPEG travels to the
 * worker. Throws an `ImageProblem` string the page maps onto a message.
 */
export async function downscaleImage(file: File): Promise<DownscaledImage> {
  if (!isSupportedImageType(file.type)) throw 'type' satisfies ImageProblem
  if (file.size > MAX_IMAGE_BYTES) throw 'size' satisfies ImageProblem
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw 'decode' satisfies ImageProblem
  }
  try {
    const { width, height } = targetDimensions(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw 'decode' satisfies ImageProblem
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    )
    if (!blob) throw 'decode' satisfies ImageProblem
    return {
      mimeType: 'image/jpeg',
      data: await blobToBase64(blob),
      width,
      height,
      previewUrl: URL.createObjectURL(file),
    }
  } finally {
    bitmap.close()
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : ''
      const comma = url.indexOf(',')
      if (comma === -1) {
        reject(new Error('Could not read the photo.'))
        return
      }
      resolve(url.slice(comma + 1))
    }
    reader.onerror = () => reject(new Error('Could not read the photo.'))
    reader.readAsDataURL(blob)
  })
}
