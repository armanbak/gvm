import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { motion, useReducedMotion } from 'framer-motion'
import {
  GearSix,
  Moon,
  SignOut,
  SlidersHorizontal,
  Sun,
  Desktop,
  Translate,
} from '@phosphor-icons/react'
import type { ThemeChoice } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { apiSlice, useSignOutMutation } from '../../features/api/apiSlice'
import { setShowPersian, setTheme } from '../../features/settings/settingsSlice'
import { ConfirmDialog } from './ConfirmDialog'

const ITEM =
  'flex cursor-pointer select-none items-center gap-2 rounded-[9px] px-3 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-2'

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Desktop },
]

/**
 * Header quick-access menu: Settings plus the theme switch, Persian toggle
 * and sign out in one place. Settings is always shown (it is the only way
 * to reach the page); the other sections are controlled from
 * Settings → Quick access. The trigger pulses gently and the gear turns when
 * the menu opens — both skipped for reduced motion.
 */
export function QuickAccessMenu() {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const settings = useAppSelector((state) => state.settings)
  const [signOut, signOutState] = useSignOutMutation()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [open, setOpen] = useState(false)
  const reduceMotion = useReducedMotion() ?? false

  const showTheme = settings.showQuickTheme
  const showPersian = settings.showQuickPersian
  const showSignOut = settings.showQuickSignOut
  const showRest = showTheme || showPersian || showSignOut

  return (
    <>
      <Menu.Root open={open} onOpenChange={setOpen}>
        <Menu.Trigger asChild>
          <motion.button
            type="button"
            className="icon-btn border border-border bg-surface shadow-card"
            aria-label="Quick settings"
            aria-haspopup="menu"
            whileHover={reduceMotion ? undefined : { scale: 1.08 }}
            whileTap={reduceMotion ? undefined : { scale: 0.9 }}
          >
            <motion.span
              aria-hidden="true"
              className="flex"
              initial={false}
              animate={{ rotate: open ? 90 : 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            >
              <GearSix size={20} weight="bold" />
            </motion.span>
          </motion.button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            sideOffset={6}
            align="end"
            className="z-50 max-h-[70vh] min-w-56 origin-top-right overflow-y-auto rounded-card border border-border bg-surface p-1 shadow-card"
          >
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            >
              <Menu.Item className={ITEM} onSelect={() => navigate('/settings')}>
                <SlidersHorizontal size={16} weight="bold" />
                Settings
              </Menu.Item>

              {showRest && <Menu.Separator className="my-1 h-px bg-border" />}

              {showTheme && (
                <>
                  <Menu.Label className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    Theme
                  </Menu.Label>
                  <Menu.RadioGroup
                    value={settings.theme}
                    onValueChange={(value) => dispatch(setTheme(value as ThemeChoice))}
                  >
                    {THEMES.map((option) => (
                      <Menu.RadioItem key={option.value} value={option.value} className={ITEM}>
                        <Menu.ItemIndicator>
                          <span aria-hidden="true">●</span>
                        </Menu.ItemIndicator>
                        <option.icon size={16} weight="bold" />
                        {option.label}
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                </>
              )}

              {showTheme && (showPersian || showSignOut) && (
                <Menu.Separator className="my-1 h-px bg-border" />
              )}

              {showPersian && (
                <Menu.CheckboxItem
                  checked={settings.showPersian}
                  onCheckedChange={(checked) => dispatch(setShowPersian(checked === true))}
                  className={ITEM}
                >
                  <Translate size={16} weight="bold" />
                  Show Persian text
                </Menu.CheckboxItem>
              )}

              {showPersian && showSignOut && <Menu.Separator className="my-1 h-px bg-border" />}

              {showSignOut && (
                <Menu.Item
                  className={ITEM}
                  onSelect={(event) => {
                    event.preventDefault()
                    setConfirmSignOut(true)
                  }}
                >
                  <SignOut size={16} weight="bold" />
                  Sign out
                </Menu.Item>
              )}
            </motion.div>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>

      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out?"
        description="Your words stay on this profile. You can sign back in from the start screen."
        confirmLabel="Sign out"
        busy={signOutState.isLoading}
        onOpenChange={setConfirmSignOut}
        onConfirm={() => {
          setConfirmSignOut(false)
          void signOut()
            .unwrap()
            .then(() => dispatch(apiSlice.util.resetApiState()))
            .catch(() => dispatch(apiSlice.util.resetApiState()))
        }}
      />
    </>
  )
}
