import type { ExecArgs } from '@medusajs/framework/types'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createProductsWorkflow } from '@medusajs/medusa/core-flows'
const drafts = [
  {
    "title": "Oura Ring 5 – Deep Rose",
    "handle": "draft-or5-deep-rose",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-DEEP-ROSE-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-DEEP-ROSE-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-DEEP-ROSE-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-DEEP-ROSE-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-DEEP-ROSE-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-DEEP-ROSE-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-DEEP-ROSE-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-DEEP-ROSE-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  },
  {
    "title": "Oura Ring 5 – Gold",
    "handle": "draft-or5-gold",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-GOLD-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-GOLD-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-GOLD-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-GOLD-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-GOLD-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-GOLD-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-GOLD-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-GOLD-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  },
  {
    "title": "Oura Ring 5 – Stealth",
    "handle": "draft-or5-stealth",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-STEALTH-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-STEALTH-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-STEALTH-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-STEALTH-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-STEALTH-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-STEALTH-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-STEALTH-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-STEALTH-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  },
  {
    "title": "Oura Ring 5 – Brushed Silver",
    "handle": "draft-or5-brushed-silver",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-BRUSHED-SILVER-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-BRUSHED-SILVER-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-BRUSHED-SILVER-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-BRUSHED-SILVER-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-BRUSHED-SILVER-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-BRUSHED-SILVER-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-BRUSHED-SILVER-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-BRUSHED-SILVER-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  },
  {
    "title": "Oura Ring 5 – Silver",
    "handle": "draft-or5-silver",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-SILVER-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-SILVER-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-SILVER-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-SILVER-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-SILVER-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-SILVER-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-SILVER-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-SILVER-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  },
  {
    "title": "Oura Ring 5 – Black",
    "handle": "draft-or5-black",
    "status": "draft",
    "options": [
      {
        "title": "Size",
        "values": [
          "6",
          "7",
          "8",
          "9",
          "10",
          "11",
          "12",
          "13"
        ]
      }
    ],
    "variants": [
      {
        "title": "Size 6",
        "sku": "OR5-BLACK-6",
        "options": {
          "Size": "6"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 7",
        "sku": "OR5-BLACK-7",
        "options": {
          "Size": "7"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 8",
        "sku": "OR5-BLACK-8",
        "options": {
          "Size": "8"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 9",
        "sku": "OR5-BLACK-9",
        "options": {
          "Size": "9"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 10",
        "sku": "OR5-BLACK-10",
        "options": {
          "Size": "10"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 11",
        "sku": "OR5-BLACK-11",
        "options": {
          "Size": "11"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 12",
        "sku": "OR5-BLACK-12",
        "options": {
          "Size": "12"
        },
        "manage_inventory": true,
        "allow_backorder": false
      },
      {
        "title": "Size 13",
        "sku": "OR5-BLACK-13",
        "options": {
          "Size": "13"
        },
        "manage_inventory": true,
        "allow_backorder": false
      }
    ],
    "metadata": {
      "reference_only": true,
      "checkout_disabled": true
    }
  }
] as const
export default async function seed({container}: ExecArgs) {
 if(process.env.ALLOW_DRAFT_SEED !== 'true') throw new Error('Explicit draft seed opt-in required')
 if(new URL(process.env.DATABASE_URL || '').pathname !== '/wearable_medusa') throw new Error('Dedicated database required')
 const query = container.resolve(ContainerRegistrationKeys.QUERY)
 let count=0
 for(const p of drafts){
  const {data:existing}=await query.graph({entity:'product',fields:['id','status','variants.sku'],filters:{handle:p.handle}})
  if(existing.length){
   const row=existing[0]
   if(existing.length!==1 || row.status!=='draft' || row.variants?.length!==p.variants.length || !p.variants.every(v=>row.variants?.some((x: {sku?: string | null} | null | undefined)=>x?.sku===v.sku))) throw new Error('Existing draft differs; manual review required')
  }else{
   await createProductsWorkflow(container).run({input:{products:[{title:p.title,handle:p.handle,status:'draft',options:p.options.map(o=>({title:o.title,values:[...o.values]})),variants:p.variants.map(v=>({...v,options:{...v.options}})),metadata:{...p.metadata}}]}})
  }
  count+=p.variants.length
 }
 console.log('Verified draft variants: '+count)
}
