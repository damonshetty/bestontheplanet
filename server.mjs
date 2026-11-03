// Production server. Same as `next start`, plus one thing: it records the real socket address
// in an internal header so rate limits never have to trust a client-supplied x-forwarded-for.
// Any incoming copy of that header is thrown away first, so a visitor cannot set it.
import { createServer } from 'node:http'
import next from 'next'

export const SOCKET_IP_HEADER = 'x-botp-socket-ip'

const args = process.argv.slice(2)
const flag = (short, long) => {
  const i = args.findIndex((a) => a === short || a === long)
  return i >= 0 ? args[i + 1] : undefined
}
const hostname = flag('-H', '--hostname') ?? process.env.HOSTNAME ?? '0.0.0.0'
const port = Number(flag('-p', '--port') ?? process.env.PORT ?? 4317)

const app = next({ dev: false, hostname, port })
await app.prepare()
const handle = app.getRequestHandler()

createServer((req, res) => {
  delete req.headers[SOCKET_IP_HEADER]
  const ip = req.socket.remoteAddress
  if (ip) req.headers[SOCKET_IP_HEADER] = ip
  handle(req, res)
}).listen(port, hostname, () => {
  console.log(`> Ready on http://${hostname}:${port}`)
})
