export function ArchitectureDiagram() {
  return (
    <figure className="architecture-diagram">
      <svg viewBox="0 0 880 460" role="img" aria-labelledby="architecture-diagram-title architecture-diagram-desc">
        <title id="architecture-diagram-title">How the site, the .NET services, and the plan fit together</title>
        <desc id="architecture-diagram-desc">
          The browser loads a static snapshot from Cloudflare Pages. The render machine publishes that snapshot.
          CI on main checks the site and builds the two .NET service images. Container Apps is a plan-only dashed
          group around the .NET MCP server and the forecast service. Their code was merged in pull request 33 on
          29 November 2026, but neither is deployed. The MCP calls the forecast service. Neither service feeds the
          render machine. Nothing in the dashed group is deployed.
        </desc>
        <defs>
          <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#f0c14d" />
          </marker>
        </defs>
        <rect width="880" height="460" fill="#1b1814" />
        <Box x={36} y={24} w={210} h={72} title="Browser" detail="Rankings and this page" live />
        <Box x={330} y={24} w={250} h={72} title="Cloudflare Pages" detail="Static files. Manual deploy." live />
        <Box x={620} y={24} w={224} h={72} title="CI on main" detail="Tests, audits, image builds" live />
        <Box x={300} y={148} w={300} h={78} title="Render machine" detail="Next.js and Payload" live />
        <rect x={24} y={268} width={560} height={168} rx={8} fill="none" stroke="#cfc4b4" strokeDasharray="6 4" strokeWidth={2} />
        <text x={40} y={292} fill="#f6f1e8" fontSize={15} fontFamily="Source Sans 3, Segoe UI, sans-serif">
          Container Apps
        </text>
        <text x={40} y={312} fill="#cfc4b4" fontSize={13} fontFamily="Source Sans 3, Segoe UI, sans-serif">
          Plan only. Not deployed. It would host the two services.
        </text>
        <Box x={40} y={328} w={240} h={88} title=".NET MCP server" detail="On main. Not deployed." />
        <Box x={320} y={328} w={240} h={88} title="Forecast service" detail="On main. Not deployed." />
        <Arrow x1={246} y1={60} x2={330} y2={60} />
        <Arrow x1={450} y1={148} x2={450} y2={96} />
        <Arrow x1={620} y1={78} x2={600} y2={160} />
        <Arrow x1={280} y1={372} x2={320} y2={372} />
      </svg>
      <figcaption>
        Solid boxes run today. Dashed boxes are code on main that is not deployed, or a plan that has not been applied.
        Arrows point the way data or a check moves: the browser loads Pages, the render machine publishes the
        snapshot, CI checks the build, and the MCP calls the forecast service. Container Apps does not feed
        the render machine. It is plan only and is not deployed.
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
      <text x={x + 14} y={y + 32} fill="#f6f1e8" fontSize={16} fontFamily="Source Sans 3, Segoe UI, sans-serif">
        {title}
      </text>
      <text x={x + 14} y={y + 54} fill="#cfc4b4" fontSize={13} fontFamily="Source Sans 3, Segoe UI, sans-serif">
        {detail}
      </text>
    </g>
  )
}

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f0c14d" strokeWidth={1.5} markerEnd="url(#arch-arrow)" />
}
