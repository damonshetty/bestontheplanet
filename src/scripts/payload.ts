import 'dotenv/config'

import { getPayload, type Payload } from 'payload'

import config from '../payload.config'

export async function scriptPayload(): Promise<Payload> {
  const resolved = await config
  return getPayload({ config: resolved })
}
