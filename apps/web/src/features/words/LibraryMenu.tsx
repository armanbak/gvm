import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowSquareOut, DotsThreeVertical, DownloadSimple } from '@phosphor-icons/react'
import type { ExportQuery } from '@wortschatz/shared'
import { ExportDialog } from '../export/ExportDialog'

interface LibraryMenuProps {
  /** What the export dialog should cover: this scope, or a selection. */
  query: ExportQuery
}

const ITEM =
  'flex cursor-pointer select-none items-center gap-2 rounded-[9px] px-3 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-2'

/** Overflow menu on the library header: export the current scope, jump to import. */
export function LibraryMenu({ query }: LibraryMenuProps) {
  const [exportOpen, setExportOpen] = useState(false)

  return (
    <>
      <Menu.Root>
        <Menu.Trigger asChild>
          <button
            type="button"
            className="icon-btn"
            aria-label="More library actions"
            aria-haspopup="menu"
          >
            <DotsThreeVertical size={20} weight="bold" />
          </button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            sideOffset={6}
            align="end"
            className="z-50 min-w-52 rounded-card border border-border bg-surface p-1 shadow-card"
          >
            <Menu.Item
              className={ITEM}
              onSelect={() => {
                setExportOpen(true)
              }}
            >
              <DownloadSimple size={16} weight="bold" />
              Export this scope…
            </Menu.Item>
            <Menu.Item asChild className={ITEM}>
              <Link to="/import">
                <ArrowSquareOut size={16} weight="bold" />
                Import &amp; export page
              </Link>
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} query={query} />
    </>
  )
}
