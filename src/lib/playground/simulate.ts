import replies from './replies.json'

/**
 * Saved replies captured from RankingService on the MCP fixture.
 * The page does not invent tool output and it holds no keys.
 */

export const PLAYGROUND_BANNER =
  'This is a browser simulation over replies captured from the MCP server. It is not the live MCP server, and it holds no keys.'

export const COMING_SOON_URL = 'https://mcp.bestontheplanet.org/mcp'
export const LOCAL_MCP_URL = 'http://127.0.0.1:5090/mcp'
export const DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble'
export const DISCLAIMER_URL = 'https://www.begambleaware.org/'

export const CLAUDE_DESKTOP_CONFIG = `{
  "mcpServers": {
    "bestontheplanet": {
      "url": "${COMING_SOON_URL}"
    }
  }
}
`

export const VSCODE_MCP_CONFIG = `{
  "servers": {
    "bestontheplanet": {
      "type": "http",
      "url": "${LOCAL_MCP_URL}"
    }
  }
}
`

const ALWAYS_TOOLS = ['search', 'get_entry', 'compare', 'ask'] as const
const FORECAST_TOOLS = ['get_forecast', 'track_record'] as const

export type ToolName = (typeof ALWAYS_TOOLS)[number] | (typeof FORECAST_TOOLS)[number]

type SavedReply = {
  name: string
  arguments: Record<string, unknown>
  body?: { ok?: boolean }
  envelope?: RpcResponse
}

const saved = (replies as { replies: SavedReply[] }).replies

export function toolsFor(forecastsOn: boolean): ToolName[] {
  return forecastsOn ? [...ALWAYS_TOOLS, ...FORECAST_TOOLS] : [...ALWAYS_TOOLS]
}

function canonical(name: string, args: Record<string, unknown>): string {
  const ordered: Record<string, unknown> = {}
  for (const key of Object.keys(args).sort()) ordered[key] = args[key]
  return JSON.stringify({ name, arguments: ordered })
}

const byCall = new Map(saved.map((reply) => [canonical(reply.name, reply.arguments), reply]))

export type RpcRequest = {
  jsonrpc: '2.0'
  id: number
  method: 'tools/call'
  params: { name: string; arguments: Record<string, unknown> }
}

export type RpcResponse = {
  jsonrpc: '2.0'
  id: number
  result?: { content: { type: 'text'; text: string }[]; isError: boolean }
  error?: { code: number; message: string }
}

export function simulateCall(
  name: string,
  args: Record<string, unknown>,
  options: { forecastsOn: boolean; id?: number },
): { request: RpcRequest; response: RpcResponse } {
  const id = options.id ?? 1
  const request: RpcRequest = {
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  }
  if ((FORECAST_TOOLS as readonly string[]).includes(name) && !options.forecastsOn) {
    return {
      request,
      response: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: 'Forecast tools are off because BOTP_PUBLIC_FORECASTS is not exactly on.' },
      },
    }
  }
  const reply = byCall.get(canonical(name, args))
  if (!reply) {
    return {
      request,
      response: {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32602,
          message: 'No saved reply for this call. The page only shows replies captured from the MCP server.',
        },
      },
    }
  }
  if (reply.envelope) {
    return { request, response: { ...reply.envelope, id } }
  }
  return {
    request,
    response: {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(reply.body) }],
        isError: reply.body?.ok === false,
      },
    },
  }
}

export function responseText(response: RpcResponse): string {
  return response.result?.content[0]?.text ?? ''
}
