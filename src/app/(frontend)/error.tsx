'use client'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <article className="prose">
      <h1 className="page-title">This page did not load</h1>
      <p>The ranking could not be read. Check that Postgres is running, then try again.</p>
      <button className="retry" type="button" onClick={() => reset()}>
        Try again
      </button>
    </article>
  )
}
