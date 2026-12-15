import type {GlobalConfig,Access} from 'payload'
const editor:Access=({req})=>req.user?.collection==='editors'
const reader:Access=({req})=>req.user?.collection==='editors'||req.user?.collection==='readers'
export const brandSettings:GlobalConfig={
 slug:'brand-settings',access:{read:reader,update:editor},
 fields:[
 {name:'displayName',type:'text',required:true,maxLength:80},
 {name:'headline',type:'text',required:true,maxLength:120},
 {name:'description',type:'textarea',required:true,maxLength:320},
 {name:'accent',type:'text',required:true,validate:(value)=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)||'Use a six-digit hex color'},
 {name:'background',type:'text',required:true,validate:(value)=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)||'Use a six-digit hex color'},
 {name:'sections',type:'array',maxRows:8,fields:[{name:'heading',type:'text',required:true,maxLength:120},{name:'body',type:'textarea',required:true,maxLength:600}]}
 ]
}
