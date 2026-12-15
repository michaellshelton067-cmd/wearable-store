const profiles=Object.freeze({
 default:Object.freeze({name:'Ring Edit',headline:'Find your finish.',description:'Explore the wearable reference collection.',eyebrow:'WEARABLE COLLECTION',accent:'#343a32',background:'#f7f6f2'}),
 ouraDemo:Object.freeze({name:'Oura — concept preview',headline:'Discover a deeper understanding of yourself.',description:'Explore a wearable commerce experience designed around everyday wellbeing.',eyebrow:'CLIENT CONCEPT / WEARABLES',accent:'#343b32',background:'#f4f2ed'})
});
export function brandProfile(key=process.env.STOREFRONT_BRAND_PROFILE){return Object.hasOwn(profiles,key)?profiles[key]:profiles.default;}
