import { notFound } from 'next/navigation'

import { EXAMPLE_CONFIG_TEMPLATE } from '@/lib/intake/proposal'
import { formClock } from '@/lib/intake/server'
import { signStamp } from '@/lib/intake/validate'
import { pageMetadata } from '@/lib/seo'
import { isReadonly } from '@/lib/readonly'
import { publicResultsEnabled, SETTINGS } from '@/lib/settings'

import { ReadonlyNotice } from '@/components/readonly-notice'

import { ProposalForm } from './proposal-form'

export const metadata = pageMetadata({
  title: 'Propose a category',
  description: 'Suggest a new ranking. It needs official sources and an example scoring config.',
  path: '/propose-a-category',
  indexable: false,
})

export const dynamic = 'force-dynamic'

export default function ProposeCategoryPage() {
  if (!publicResultsEnabled()) notFound()
  if (isReadonly()) {
    return (
      <article className="prose">
        <p className="kicker">Contribute</p>
        <h1 className="page-title">Propose a category</h1>
        <ReadonlyNotice />
      </article>
    )
  }
  const clock = formClock(signStamp)
  return (
    <article className="prose">
      <p className="kicker">Contribute</p>
      <h1 className="page-title">Propose a category</h1>
      <p className="intro">We only rank things with official, published results. Tell us where they are and how you would score them.</p>
      <p className="flag">Every proposal is read by a person. Nothing is created automatically; an accepted idea starts as a draft with a method review.</p>
      <p className="flag demo">Preview only, behind {SETTINGS.publicResults.label}.</p>
      <ProposalForm stamp={clock.stamp} template={JSON.stringify(EXAMPLE_CONFIG_TEMPLATE, null, 2)} />
      <p className="meta">You must be 18 or over. We keep your name and a one-way code made from your email. Limit: 2 an hour, 5 a day.</p>
    </article>
  )
}
