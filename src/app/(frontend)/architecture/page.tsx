import Link from 'next/link'

import { ArchitectureDiagram } from '@/components/architecture-diagram'
import { adrBlocks, linkParts, loadAdrs } from '@/lib/architecture/adrs'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Architecture',
  description: 'How the static site, the .NET services on main, and the plan-only Azure layout fit together.',
  path: '/architecture',
})

export default function ArchitecturePage() {
  const adrs = loadAdrs()
  return (
    <article className="prose">
      <p className="kicker">Architecture</p>
      <h1 className="page-title">How this site is put together</h1>
      <p>
        This page is for the interview walk-through. Solid boxes run today. Dashed boxes are code on main that
        is not deployed, or a plan that has not been applied. The .NET MCP server and forecast service were
        merged in pull request #33 on 29 November 2026. CI builds their images, but neither is deployed, and
        Azure Container Apps is plan only.
      </p>
      <ArchitectureDiagram />
      <p>
        <Link href="/">Back to the rankings</Link>
        {' · '}
        <Link href="/methodology">How the score works</Link>
      </p>
      <h2>Decision records</h2>
      <p>Eight short notes. Each says whether it is deployed, merged but not deployed, or a plan.</p>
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
