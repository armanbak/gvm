import { useState } from 'react'
import { SignIn, Trash } from '@phosphor-icons/react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { TextField } from '../../components/ui/FormField'
import { useAppDispatch } from '../../app/hooks'
import {
  apiSlice,
  useDeleteAccountMutation,
  useGetSessionQuery,
  useSignOutMutation,
} from '../api/apiSlice'

/** Sign out and delete account: both destructive, both behind a confirmation. */
export function AccountSection() {
  const dispatch = useAppDispatch()
  const { data } = useGetSessionQuery()
  const user = data?.user
  const [signOut, signOutState] = useSignOutMutation()
  const [deleteAccount, deleteState] = useDeleteAccountMutation()

  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [name, setName] = useState('')

  return (
    <>
      <div className="space-y-3">
        <button
          type="button"
          className="btn btn-outline w-full"
          onClick={() => setConfirmSignOut(true)}
        >
          <SignIn size={18} weight="bold" />
          Sign out
        </button>

        <div className="rounded-control border border-danger/40 bg-surface-2 p-3">
          <p className="text-md font-semibold text-danger">Danger zone</p>
          <p className="mt-1 text-base text-muted">
            Deleting your account wipes every word, meaning and example you have saved.
          </p>
          <div className="mt-3">
            <TextField
              label="Type your profile name to confirm"
              value={name}
              maxLength={60}
              placeholder={user?.name ?? ''}
              onChange={setName}
            />
          </div>
          <button
            type="button"
            className="btn btn-danger mt-3 w-full"
            disabled={!user || name.trim() !== user.name}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash size={18} weight="bold" />
            Delete this account
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out?"
        description="Your words stay on this profile. You can sign back in from the start screen."
        confirmLabel="Sign out"
        busy={signOutState.isLoading}
        onOpenChange={setConfirmSignOut}
        onConfirm={() => {
          setConfirmSignOut(false)
          // Drop every cached query (words, categories, session) so the next
          // profile starts clean and the gate refetches the session at once.
          void signOut()
            .unwrap()
            .then(() => dispatch(apiSlice.util.resetApiState()))
            .catch(() => dispatch(apiSlice.util.resetApiState()))
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${user?.name ?? ''}?`}
        description="Every word, meaning, example, category and section is erased. This cannot be undone."
        confirmLabel="Delete everything"
        busy={deleteState.isLoading}
        onOpenChange={setConfirmDelete}
        onConfirm={() => {
          if (!user) return
          setConfirmDelete(false)
          setName('')
          void deleteAccount({ name: user.name })
            .unwrap()
            .then(() => dispatch(apiSlice.util.resetApiState()))
            .catch(() => dispatch(apiSlice.util.resetApiState()))
        }}
      />
    </>
  )
}
