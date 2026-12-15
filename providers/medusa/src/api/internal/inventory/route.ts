import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { authorized, expected } from '../../../internal-read'

function quantity(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) {
    throw Error('Missing inventory quantity')
  }
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid inventory quantity')
  return n
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (!authorized(req.headers.authorization)) return res.status(401).json({error:'Unauthorized'})
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {data} = await query.graph({
      entity:'inventory_item',
      fields:['sku','location_levels.location_id','location_levels.stocked_quantity','location_levels.reserved_quantity'],
      filters:{sku:Array.from(expected)}
    })
    const seen = new Set<string>()
    const items = data.map(item => {
      const sku = item.sku
      if (!sku || !expected.has(sku) || seen.has(sku) || !Array.isArray(item.location_levels)) {
        throw Error('Invalid inventory item')
      }
      seen.add(sku)
      const locations = new Set<string>()
      let stocked = 0, reserved = 0
      for (const level of item.location_levels) {
        if (!level?.location_id || locations.has(level.location_id)) throw Error('Invalid location')
        locations.add(level.location_id)
        stocked = quantity(stocked + quantity(level.stocked_quantity))
        reserved = quantity(reserved + quantity(level.reserved_quantity))
      }
      return {sku, locations:locations.size, stocked, reserved}
    })
    return res.json({status:'ready',items})
  } catch {
    return res.status(503).json({error:'Inventory unavailable'})
  }
}
