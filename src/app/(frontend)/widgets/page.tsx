import { EMBED_SPORTS, loadWidget } from '@/lib/embed/load'
import { widgetHeight } from '@/lib/embed/widget'
import { notFound } from 'next/navigation'

import { publicWidgetEnabled } from '@/lib/settings'
import { pageMetadata } from '@/lib/seo'
import { siteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: 'Free current-form top 10 widget',
  description: 'Put a live current-form top 10 on your blog or podcast page. No cookies, no tracking, one line of HTML.',
  path: '/widgets',
  indexable: false,
})

export const dynamic = 'force-dynamic'

export default async function WidgetsPage() {
  if (!publicWidgetEnabled()) notFound()
  const base = siteUrl()
  const shown = await Promise.all(EMBED_SPORTS.slice(0, 2).map(async (slug) => ({ slug, data: await loadWidget(slug) })))
  return (
    <article className="prose wide-prose">
      <p className="kicker">For bloggers and podcasters</p>
      <h1 className="page-title">Current-form top 10 widget</h1>
      <p className="intro">
        Free to use. It sets no cookies, runs no scripts and loads nothing from anyone else. Please keep the credit link.
      </p>
      <p className="flag demo">Preview. The lists below use demonstration data with fictional names.</p>
      {shown.map(({ slug, data }) => {
        const height = data ? widgetHeight(data) : 460
        const code = `<iframe src="${base}/embed/${slug}" title="Current form top 10" width="360" height="${height}" style="border:0" loading="lazy"></iframe>`
        return (
          <section key={slug} className="section widget-demo">
            <h2>{slug === 'formula-1' ? 'Formula 1' : slug[0].toUpperCase() + slug.slice(1)}</h2>
            <div className="widget-row">
              <iframe src={`/embed/${slug}`} title={`${slug} current form top 10`} width={360} height={height} style={{ border: 0 }} loading="lazy" />
              <div>
                <label htmlFor={`code-${slug}`}>Copy this into your page</label>
                <textarea id={`code-${slug}`} readOnly rows={6} value={code} className="widget-code" />
                <p className="meta">
                  Raw data: <a href={`/embed/${slug}/top10.json`}>/embed/{slug}/top10.json</a>
                </p>
              </div>
            </div>
          </section>
        )
      })}
      <p className="meta">
        Also available: {EMBED_SPORTS.map((slug) => `/embed/${slug}`).join(', ')}.
      </p>
    </article>
  )
}
