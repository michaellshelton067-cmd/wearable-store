import { buildConfig, type CollectionConfig, type Access } from 'payload'
import { postgresAdapter } from '@payloadcms/db-postgres'

const db = process.env.DATABASE_URL
const secret = process.env.PAYLOAD_SECRET
if (!db || new URL(db).pathname !== '/wearable_payload') throw new Error('Dedicated wearable_payload database required')
if (!secret || secret.length < 32) throw new Error('PAYLOAD_SECRET required')
if (process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_TCP_PROXY_DOMAIN) throw new Error('Private staging only')
const isEditor: Access = ({req}) => req.user?.collection === 'editors'
const canRead: Access = ({req}) => req.user?.collection === 'editors' || req.user?.collection === 'readers'
const editors: CollectionConfig = {
 slug:'editors', auth: true,
 access:{read:isEditor,create:isEditor,update:isEditor,delete:isEditor},
 fields:[],
}
const readers: CollectionConfig = {
 slug:'readers',auth:{useAPIKey:true,disableLocalStrategy:true},
 access:{read:isEditor,create:isEditor,update:isEditor,delete:isEditor},
 fields:[],
}
const seoPages: CollectionConfig = {
 slug:'seo-pages', access:{read:canRead,create:isEditor,update:isEditor,delete:isEditor},
 fields:[
  {name:'pageId',type:'select',required:true,unique:true,options:['deep-rose','gold','stealth','brushed-silver','silver','black']},
  {name:'title',type:'text',maxLength:120,required:true},
  {name:'description',type:'textarea',maxLength:320,required:true},
  {name:'keyword',type:'text',maxLength:120},
  {name:'reviewNote',type:'textarea',maxLength:1000},
 ],
}
export default buildConfig({
 secret,
 admin:{user:'editors'},
 db:postgresAdapter({pool:{connectionString:db},push:false}),
 collections:[editors,readers,seoPages],
})
