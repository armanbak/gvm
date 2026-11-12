import { PageHeader } from '../../components/ui/PageHeader'
import { PracticeReader } from './PracticeReader'

/**
 * The reading room is AI practice only: a fresh, level-appropriate German text
 * with tap-to-translate Persian and comprehension questions. Books are not
 * saved or read here.
 */
export default function ReadPage() {
  return (
    <>
      <PageHeader
        title="Read"
        description="Frische Lesetexte auf deinem Niveau, mit persischer Übersetzung, Verständnisfragen und einer eigenen Wortliste pro Text."
      />
      <PracticeReader />
    </>
  )
}
