import { buildConfig, type CollectionConfig, type Access } from 'payload'
import { postgresAdapter } from '@payloadcms/db-postgres'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import { brandSettings } from './brand-settings'

const db = process.env.DATABASE_URL
const secret = process.env.PAYLOAD_SECRET
if (!db || new URL(db).pathname !== '/wearable_payload') throw new Error('Dedicated wearable_payload database required')
if (!secret || secret.length < 32) throw new Error('PAYLOAD_SECRET required')
if (process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_TCP_PROXY_DOMAIN) throw new Error('Private staging only')
const isEditor: Access = ({req}) => req.user?.collection === 'editors'
const canRead: Access = ({req}) => req.user?.collection === 'editors' || req.user?.collection === 'readers'
const editors: CollectionConfig = {
 slug:'editors', admin:{group:'Team access'}, auth: true,
 access:{read:isEditor,create:isEditor,update:isEditor,delete:isEditor},
 fields:[],
}
const readers: CollectionConfig = {
 slug:'readers',admin:{group:'Team access'},auth:{useAPIKey:true,disableLocalStrategy:true},
 access:{read:isEditor,create:isEditor,update:isEditor,delete:isEditor},
 fields:[],
}
const seoPages: CollectionConfig = {
 slug:'seo-pages', admin:{group:'Content',useAsTitle:'title'}, labels:{singular:'SEO page',plural:'SEO pages'}, access:{read:canRead,create:isEditor,update:isEditor,delete:isEditor},
 fields:[
  {name:'pageId',type:'select',required:true,unique:true,options:['deep-rose','gold','stealth','brushed-silver','silver','black']},
  {name:'title',type:'text',maxLength:120,required:true},
  {name:'description',type:'textarea',maxLength:320,required:true},
  {name:'keyword',admin:{position:'sidebar'},type:'text',maxLength:120},
  {name:'reviewNote',admin:{position:'sidebar'},type:'textarea',maxLength:1000},
 ],
}
// Immutable internal revisions. Public REST, GraphQL and ordinary editor sessions
// cannot read originals or bypass review through direct collection writes.
const productRecords: CollectionConfig = {
 slug:'product-records',admin:{hidden:true},lockDocuments:false,
 access:{read:()=>false,create:()=>false,update:()=>false,delete:()=>false},
 fields:[
  {name:'identity',type:'text',required:true,unique:true},
  {name:'product',type:'text',required:true,index:true},
  {name:'kind',type:'text',required:true},
  {name:'actor',type:'text',required:true},
  {name:'record',type:'json',required:true}
 ]
}
export default buildConfig({
 secret,
 admin:{
   user:'editors', theme:'light', avatar:'default',
   meta:{titleSuffix:' · rogercms'},
   components:{
     graphics:{Icon:'./RogerBrand#Icon',Logo:'./RogerBrand#Logo'},
     beforeDashboard:['./RogerBrand#Dashboard'],
     beforeLogin:['./RogerBrand#LoginIntro'],
   },
   importMap:{baseDir:path.dirname(fileURLToPath(import.meta.url))}},
 typescript:{outputFile:path.resolve(path.dirname(fileURLToPath(import.meta.url)),'payload-types.ts')},
 db:postgresAdapter({pool:{connectionString:db},push:false,disableCreateDatabase:true}),
 collections:[editors,readers,seoPages,productRecords],
 globals:[brandSettings],
})
