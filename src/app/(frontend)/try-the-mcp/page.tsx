import { McpPlayground } from '@/components/mcp-playground'
import { forecastsPublic } from '@/lib/settings'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'MCP simulation',
  description: 'A browser simulation of the Best on the Planet MCP tools over a saved snapshot. Not the live server.',
  path: '/try-the-mcp',
})

export default function TryTheMcpPage() {
  return (
    <article className="prose">
      <p className="kicker">Coming soon</p>
      <h1 className="page-title">Try the MCP tools on a saved snapshot</h1>
      <p>
        This page runs inside the browser. It reads a saved demonstration snapshot that shipped with the
        draft MCP server. It does not connect to that server, it does not call a model, and it does not
        ask for a key.
      </p>
      <McpPlayground forecastsOn={forecastsPublic()} />
    </article>
  )
}
