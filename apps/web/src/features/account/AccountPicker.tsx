import { useState, type FormEvent } from 'react'
import { Plus, UserPlus, WarningCircle } from '@phosphor-icons/react'
import { userNameSchema, type User } from '@wortschatz/shared'
import { Logo } from '../../components/brand/Logo'
import { Spinner } from '../../components/ui/Spinner'
import { useCreateUserMutation, useListUsersQuery, useLoginAsMutation } from '../api/apiSlice'
import { messageFor } from './apiError'

interface AccountPickerProps {
  onSignedIn: () => void
}

/** First-run screen: tap an existing profile, or create a new one. */
export function AccountPicker({ onSignedIn }: AccountPickerProps) {
  const users = useListUsersQuery()
  const [createUser, createState] = useCreateUserMutation()
  const [loginAs, loginState] = useLoginAsMutation()
  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)

  const trimmed = name.trim()
  const valid = userNameSchema.safeParse(trimmed).success
  const showFieldError = touched && trimmed.length > 0 && !valid
  const busy = createState.isLoading || loginState.isLoading
  const listFailed = users.isError && !users.isFetching

  async function handleLogin(user: User): Promise<void> {
    try {
      await loginAs(user.id).unwrap()
      onSignedIn()
    } catch {
      /* surfaced below from loginState.error */
    }
  }

  async function handleCreate(event: FormEvent): Promise<void> {
    event.preventDefault()
    setTouched(true)
    if (!userNameSchema.safeParse(trimmed).success) return
    try {
      await createUser({ name: trimmed }).unwrap()
      setName('')
      setTouched(false)
      onSignedIn()
    } catch {
      /* surfaced below from createState.error */
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-5 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo size={56} />
        <h1 className="text-2xl font-bold tracking-tight">Wortschatz</h1>
        <p className="text-base text-muted">Who is learning German today?</p>
      </div>

      <section className="w-full max-w-sm space-y-3">
        {users.isLoading && (
          <div className="flex items-center justify-center py-8">
            <Spinner size={24} />
          </div>
        )}

        {listFailed && (
          <div className="card flex items-start gap-3 border-danger text-base">
            <WarningCircle size={20} className="mt-0.5 shrink-0 text-danger" weight="fill" />
            <div className="min-w-0 flex-1">
              <p>{messageFor(users.error, 'Could not load profiles.')}</p>
              <button
                type="button"
                className="btn btn-outline mt-3 w-full"
                onClick={() => void users.refetch()}
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {!users.isLoading && !listFailed && users.data?.users.length === 0 && (
          <p className="text-center text-base text-muted">
            No profiles yet — create the first one below.
          </p>
        )}

        <ul className="space-y-2">
          {users.data?.users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                className="card flex w-full items-center justify-between gap-3 text-left transition-colors hover:border-accent"
                onClick={() => void handleLogin(user)}
                disabled={busy}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
                    <UserPlus size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-md font-semibold">{user.name}</span>
                    <span className="block text-base text-muted">Tap to continue</span>
                  </span>
                </span>
                {loginState.isLoading && loginState.originalArgs === user.id && (
                  <Spinner size={20} />
                )}
              </button>
            </li>
          ))}
        </ul>

        {loginState.error && (
          <p role="alert" className="flex items-center gap-2 text-base text-danger">
            <WarningCircle size={18} weight="fill" />
            {messageFor(loginState.error, 'Could not sign in.')}
          </p>
        )}
      </section>

      <form
        className="w-full max-w-sm space-y-2"
        onSubmit={(event) => void handleCreate(event)}
        noValidate
      >
        <label className="muted-label" htmlFor="account-name">
          New profile
        </label>
        <div className="flex gap-2">
          <input
            id="account-name"
            className={`field ${showFieldError ? 'field-error' : ''}`}
            placeholder="Your name"
            value={name}
            maxLength={30}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value)
              setTouched(true)
            }}
          />
          <button type="submit" className="btn btn-primary shrink-0" disabled={busy}>
            {createState.isLoading ? <Spinner size={18} /> : <Plus size={18} weight="bold" />}
            Add
          </button>
        </div>
        {showFieldError && (
          <p className="text-base text-danger" role="alert">
            Use 2 to 30 characters.
          </p>
        )}
        {createState.error && (
          <p className="text-base text-danger" role="alert">
            {messageFor(createState.error, 'Could not create the profile.')}
          </p>
        )}
      </form>
    </main>
  )
}
