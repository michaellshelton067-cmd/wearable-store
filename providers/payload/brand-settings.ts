import type {GlobalConfig,Access} from 'payload'
const editor:Access=({req})=>req.user?.collection==='editors'
const reader:Access=({req})=>req.user?.collection==='editors'||req.user?.collection==='readers'
export const brandSettings:GlobalConfig={
 slug:'brand-settings',admin:{group:'Content'},access:{read:reader,update:editor},
 fields:[
 {name:'displayName',type:'text',required:true,maxLength:80},
 {name:'headline',type:'text',required:true,maxLength:120},
 {name:'description',type:'textarea',required:true,maxLength:320},
 {name:'accent',admin:{position:'sidebar'},type:'text',required:true,validate:(value: unknown)=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)||'Use a six-digit hex color'},
 {name:'background',admin:{position:'sidebar'},type:'text',required:true,validate:(value: unknown)=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)||'Use a six-digit hex color'},
 ]
}
