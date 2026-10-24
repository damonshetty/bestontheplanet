import Link from 'next/link'

export default function NotFound() {
  return (
    <article className="prose">
      <h1 className="page-title">That page is not here</h1>
      <p>The category or person does not exist. Rankings live on the home page.</p>
      <p>
        <Link href="/">Back to the rankings</Link>
      </p>
    </article>
  )
}
