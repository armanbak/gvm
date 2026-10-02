import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react'
import type { User } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { Spinner } from '../../components/ui/Spinner'
import { useGetSessionQuery, useSaveSettingsMutation } from '../api/apiSlice'
import { replaceSettings } from '../settings/settingsSlice'
import { AccountPicker } from './AccountPicker'
import { messageFor, statusOf } from './apiError'

interface SessionGateProps {
  children: ReactNode
}

interface SettingsPushProps {
  serverJson: { current: string | null }
  children: ReactNode
}

/** 401 means "nobody signed in" — every other failure deserves a retry screen. */
function isSignedOut(error: unknown): boolean {
  return statusOf(error) === 401
}

/** Blocks the app until a profile is signed in, then mirrors their settings. */
export function SessionGate({ children }: SessionGateProps) {
  const { data, error, isLoading, refetch } = useGetSessionQuery()

  if (isLoading) {
    return (
      <SessionScreen>
        <Spinner size={28} />
      </SessionScreen>
    )
  }

  if (error && !isSignedOut(error)) {
    return (
      <SessionScreen>
        <div className="card w-full max-w-sm space-y-3 text-center">
          <p className="flex items-center justify-center gap-2 text-md font-semibold">
            <WarningCircle size={20} weight="fill" className="text-danger" />
            Could not verify your session
          </p>
          <p className="text-base text-muted">{messageFor(error, 'Something went wrong.')}</p>
          <button type="button" className="btn btn-outline w-full" onClick={() => void refetch()}>
            <ArrowClockwise size={18} weight="bold" />
            Try again
          </button>
        </div>
      </SessionScreen>
    )
  }

  // After sign-out the session refetch fails with 401 but RTK Query keeps the
  // last good `data` around, so `!data` alone never flips. A signed-out error
  // must win over that stale user, otherwise the app stays mounted until a
  // hard refresh clears the cache.
  if ((error && isSignedOut(error)) || !data) {
    return <AccountPicker onSignedIn={() => void refetch()} />
  }

  return <SettingsSync user={data.user}>{children}</SettingsSync>
}

function SessionScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-5">
      {children}
    </div>
  )
}

/**
 * Adopts the account's settings exactly once per profile. The push half lives
 * in `SettingsPush`, which only mounts afterwards, so a session refetch can
 * never be mistaken for a local edit.
 */
function SettingsSync({ user, children }: { user: User; children: ReactNode }) {
  const dispatch = useAppDispatch()
  const serverJson = useRef<string | null>(null)
  const [adopted, setAdopted] = useState(false)

  useEffect(() => {
    const json = JSON.stringify(user.settings)
    if (json !== serverJson.current) {
      serverJson.current = json
      dispatch(replaceSettings(user.settings))
    }
    setAdopted(true)
  }, [user, dispatch])

  if (!adopted) {
    return (
      <SessionScreen>
        <Spinner size={28} />
      </SessionScreen>
    )
  }

  return <SettingsPush serverJson={serverJson}>{children}</SettingsPush>
}

/** Debounced write-back of local edits; silent when offline so the UI never blocks. */
function SettingsPush({ serverJson, children }: SettingsPushProps) {
  const settings = useAppSelector((state) => state.settings)
  const [saveSettings] = useSaveSettingsMutation()

  useEffect(() => {
    const json = JSON.stringify(settings)
    if (json === serverJson.current) return
    serverJson.current = json
    const timer = setTimeout(() => saveSettings(settings), 400)
    return () => clearTimeout(timer)
  }, [settings, saveSettings, serverJson])

  return <>{children}</>
}
