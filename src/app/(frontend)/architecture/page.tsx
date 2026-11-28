import Link from 'next/link'

import { ArchitectureDiagram } from '@/components/architecture-diagram'
import { adrBlocks, linkParts, loadAdrs } from '@/lib/architecture/adrs'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Architecture',
  description: 'How the static site, the draft .NET services, and the plan-only Azure layout fit together.',
  path: '/architecture',
})

export default function ArchitecturePage() {
  const adrs = loadAdrs()
  return (
    <article className="prose">
      <p className="kicker">Architecture</p>
      <h1 className="page-title">How this site is put together</h1>
      <p>
        This page is for the interview walk-through. Solid boxes exist today. Dashed boxes are draft pull
        request #33 or a plan that has not been applied. Azure Container Apps is plan only and has not been
        deployed. The .NET MCP server lives in draft pull request #33 and is not merged.
      </p>
      <ArchitectureDiagram />
      <p>
        <Link href="/">Back to the rankings</Link>
        {' · '}
        <Link href="/methodology">How the score works</Link>
      </p>
      <h2>Decision records</h2>
      <p>Eight short notes. The longer version of a draft item is in that pull request, not on this branch.</p>
      {adrs.map((adr) => (
        <section key={adr.slug} id={adr.slug} className="section">
          <h3>{adr.title}</h3>
          <p className="meta">{adr.status}</p>
          {adrBlocks(adr.body).map((block, index) =>
            block.type === 'list' ? (
              <ul key={index}>
                {block.items.map((item) => (
                  <li key={item}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            ) : (
              <p key={index}>
                <Inline text={block.text} />
              </p>
            ),
          )}
        </section>
      ))}
    </article>
  )
}

function Inline({ text }: { text: string }) {
  return linkParts(text).map((part, index) =>
    part.kind === 'link' ? (
      <a key={index} href={part.href}>
        {part.text}
      </a>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  )
}
