export function ArchitectureDiagram() {
  return (
    <figure className="architecture-diagram">
      <svg viewBox="0 0 880 460" role="img" aria-labelledby="architecture-diagram-title architecture-diagram-desc">
        <title id="architecture-diagram-title">How the site, the draft services, and the plan fit together</title>
        <desc id="architecture-diagram-desc">
          The browser loads a static snapshot from Cloudflare Pages. A render machine builds that snapshot from
          Next.js and Payload. Draft pull request 33, not merged, holds the .NET MCP server and the forecast
          service. Azure Container Apps and the ten pound budget are plan only and not deployed. CI on main runs
          the site checks. The eval gate is in the same unmerged pull request.
        </desc>
        <rect width="880" height="460" fill="#1b1814" />
        <Box x={40} y={36} w={220} h={78} title="Browser" detail="Rankings and this page" live />
        <Box x={300} y={36} w={260} h={78} title="Cloudflare Pages" detail="Static files. Manual deploy." live />
        <Box x={600} y={36} w={240} h={78} title="CI on main" detail="Typecheck, lint, tests" live />
        <Box x={280} y={168} w={320} h={84} title="Render machine" detail="Next.js and Payload" live />
        <Box x={24} y={320} w={260} h={100} title=".NET MCP server" detail="PR #33, not merged" />
        <Box x={310} y={320} w={260} h={100} title="Forecast service" detail="PR #33, not merged" />
        <Box x={596} y={320} w={250} h={100} title="Container Apps" detail="Plan only. Not deployed." />
        <Arrow x1={260} y1={75} x2={300} y2={75} />
        <Arrow x1={430} y1={114} x2={440} y2={168} />
        <Arrow x1={154} y1={320} x2={280} y2={210} />
        <Arrow x1={440} y1={320} x2={440} y2={252} />
        <Arrow x1={596} y1={370} x2={600} y2={220} />
      </svg>
      <figcaption>
        Solid boxes are in this repository. Dashed boxes are draft pull request #33 or a plan that has not been
        applied. Azure Container Apps is plan only and is not deployed. The .NET MCP server is not merged.
      </figcaption>
    </figure>
  )
}

function Box({
  x,
  y,
  w,
  h,
  title,
  detail,
  live = false,
}: {
  x: number
  y: number
  w: number
  h: number
  title: string
  detail: string
  live?: boolean
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        fill="#100e0c"
        stroke={live ? '#f0c14d' : '#cfc4b4'}
        strokeDasharray={live ? undefined : '6 4'}
        strokeWidth={2}
      />
      <text x={x + 14} y={y + 30} fill="#f6f1e8" fontSize={16} fontFamily="Source Sans 3, Segoe UI, sans-serif">
        {title}
      </text>
      <text x={x + 14} y={y + 54} fill="#cfc4b4" fontSize={13} fontFamily="Source Sans 3, Segoe UI, sans-serif">
        {detail}
      </text>
    </g>
  )
}

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f0c14d" strokeWidth={1.5} />
}
