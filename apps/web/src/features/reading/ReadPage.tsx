import { useNavigate, useParams } from 'react-router-dom'
import { BookReaderPage } from './BookReaderPage'
import { ShelfPage } from './ShelfPage'

/**
 * One route for the whole reading room: `/read` is the shelf, and
 * `/read/:bookKey/:chapterIndex?` is the reader. Keeping both here means the
 * route chunk stays warm when moving between shelf and chapter.
 */
export default function ReadPage() {
  const { bookKey, chapterIndex } = useParams()
  const navigate = useNavigate()

  if (bookKey) {
    const parsed = chapterIndex === undefined ? null : Number(chapterIndex)
    return (
      <BookReaderPage
        key={bookKey}
        bookKey={bookKey}
        chapterIndex={Number.isInteger(parsed) ? parsed : null}
        onNavigate={(index) => navigate(`/read/${encodeURIComponent(bookKey)}/${index}`)}
        onBack={() => navigate('/read')}
      />
    )
  }

  return (
    <ShelfPage
      onOpen={(key, index) => navigate(`/read/${encodeURIComponent(key)}/${index}`)}
    />
  )
}
