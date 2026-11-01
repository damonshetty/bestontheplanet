import { whyRanked, type WhyInput } from '@/lib/why-ranked'

export function WhyRanked({
  input,
  demo,
  id = 'why-heading',
  heading = 'h2',
}: {
  input: WhyInput
  demo: boolean
  id?: string
  heading?: 'h2' | 'h3'
}) {
  const brief = whyRanked(input)
  const Title = heading
  const ColumnTitle = heading === 'h2' ? 'h3' : 'h4'
  return (
    <section className="section why" aria-labelledby={id}>
      <Title id={id}>Why this place</Title>
      <p className="meta">
        Read from the published score, the rating deviation and the verified results on this page. This is not a vote
        and it does not change the rank.
      </p>
      {demo ? <p className="meta">Demonstration record. These lines describe fictional results.</p> : null}
      <div className="why-grid">
        <div>
          <ColumnTitle>For</ColumnTitle>
          <ul>
            {brief.forPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
        <div>
          <ColumnTitle>Against</ColumnTitle>
          <ul>
            {brief.againstPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
