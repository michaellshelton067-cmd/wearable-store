import { defineConfig } from '@medusajs/framework/utils'
function required(key: string): string {
  const value = process.env[key]
  if (!value) throw new Error('Missing required staging setting: ' + key)
  return value
}
if (process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_TCP_PROXY_DOMAIN) throw new Error('Private staging only')
const databaseUrl = required('DATABASE_URL')
if (new URL(databaseUrl).pathname !== '/wearable_medusa') throw new Error('Use a dedicated wearable_medusa database')
const jwtSecret = required('JWT_SECRET'), cookieSecret = required('COOKIE_SECRET')
if (jwtSecret.length < 32 || cookieSecret.length < 32 || jwtSecret === cookieSecret) throw new Error('Separate strong secrets required')
export default defineConfig({
  admin: { disable: true },
  projectConfig: {
    databaseUrl,
    redisUrl: required('REDIS_URL'),
    http: {
      storeCors: required('STORE_CORS'),
      adminCors: required('ADMIN_CORS'),
      authCors: required('AUTH_CORS'),
      jwtSecret, cookieSecret,
    },
  },
})
