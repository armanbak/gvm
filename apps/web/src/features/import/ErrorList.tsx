import type { ParseIssue } from '@wortschatz/shared'

interface ErrorListProps {
  issues: ParseIssue[]
}

/** Every reason the paste failed, in one scrollable list, most specific first. */
export function ErrorList({ issues }: ErrorListProps) {
  if (issues.length === 0) return null
  return (
    <ul
      role="alert"
      aria-label="Problems found in the paste"
      className="max-h-56 space-y-1 overflow-y-auto rounded-control border border-danger bg-danger-soft p-3 text-base"
    >
      {issues.map((issue, index) => (
        <li key={index}>
          {issue.word !== undefined ? `Word ${issue.word}: ` : ''}
          {issue.line !== undefined ? `Line ${issue.line}: ` : ''}
          {issue.path}: {issue.message}
        </li>
      ))}
    </ul>
  )
}
