const profiles=Object.freeze({
 default:Object.freeze({name:'Ring Edit',headline:'Find your finish.',description:'Explore the wearable reference collection.',eyebrow:'WEARABLE COLLECTION',accent:'#343a32',background:'#f7f6f2'}),
 ouraDemo:Object.freeze({name:'Oura — concept preview',headline:'Discover a deeper understanding of yourself.',description:'Explore a wearable commerce experience designed around everyday wellbeing.',eyebrow:'CLIENT CONCEPT / WEARABLES',accent:'#343b32',background:'#f4f2ed'})
});
export function brandProfile(key=process.env.STOREFRONT_BRAND_PROFILE){return Object.hasOwn(profiles,key)?profiles[key]:profiles.default;}

export async function readBrand(env, request = fetch) {
  const fallback = brandProfile(env.STOREFRONT_BRAND_PROFILE ?? 'default');
  const origin = env.PAYLOAD_INTERNAL_URL;
  const key = env.PAYLOAD_READER_KEY;
  if (!key || !['http://payload.railway.internal:3001', 'http://127.0.0.1:3001'].includes(origin)) return fallback;
  try {
    const response = await request(origin + '/api/globals/brand-settings', {
      headers: {Authorization: 'readers API-Key ' + key},
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2000)
    });
    if (!response.ok) return fallback;
    const {displayName, headline, description, accent, background} = await response.json();
    const validText = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit;
    const color = value => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);
    if (!validText(displayName, 80) || !validText(headline, 120) || !validText(description, 320)
        || !color(accent) || !color(background)) return fallback;
    return {...fallback, name: displayName, headline, description, accent, background};
  } catch {
    return fallback;
  }
}
