import { exportFileName, wrapperToCsv, type ExportWrapper } from '@wortschatz/shared'

/** The two shapes an export can leave in: the full tree, or a spreadsheet. */
export type ExportFormat = 'backup' | 'words'

interface ExportBody {
  name: string
  mime: string
  content: string
}

/** The bytes, filename and type for one format, ready to hand to the browser. */
export function exportBody(wrapper: ExportWrapper, format: ExportFormat): ExportBody {
  if (format === 'backup') {
    return {
      name: exportFileName('backup'),
      mime: 'application/json;charset=utf-8',
      content: `${JSON.stringify(wrapper, null, 2)}\n`,
    }
  }
  return {
    name: exportFileName('words'),
    mime: 'text/csv;charset=utf-8',
    content: wrapperToCsv(wrapper),
  }
}

/**
 * Hands a file to the browser without leaving a page. The object URL is revoked
 * in the same tick as the click, which every current browser survives.
 */
export function saveFile(name: string, mime: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
