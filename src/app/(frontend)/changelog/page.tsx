import { changelogIsThin, loadChangelog } from '@/lib/changelog'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'

const entries = loadChangelog()
const thin = changelogIsThin(entries)

export const metadata = pageMetadata({
  title: 'Changelog',
  description: 'Dated changes to Best on the Planet, taken from the project history.',
  path: '/changelog',
  // A short dated list is thin content. Stay noindex until the file is substantial.
  indexable: !thin,
})

export default function ChangelogPage() {
  return (
    <article className="prose">
      <p className="kicker">Site history</p>
      <h1 className="page-title">Changelog</h1>
      <p className="intro">
        Dated changes to the site and the ranking engine, taken from the project&apos;s git history. This is not a
        marketing feed, and it does not use the page build time as a date.
      </p>
      {entries.length === 0 ? (
        <p>No changelog entries have been recorded yet.</p>
      ) : (
        <ol className="changelog-list">
          {entries.map((entry) => (
            <li key={`${entry.date}-${entry.title}`}>
              <time dateTime={entry.date}>{formatUkDate(entry.date)}</time>
              <h2>{entry.title}</h2>
              <p>{entry.note}</p>
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}
