// Trust is only a persistence preference. The server checks session identity,
// the verified TOTP factor and its absolute expiry on every protected request.
export const ADMIN_STORAGE_KEY="forjados-admin-auth-v2";
const TRUST_KEY="forjados-admin-trust-until";
const LEGACY_KEY="sb-oxdskhrbfslrjakutoye-auth-token";
const MAX_TRUST_MS=30*24*60*60*1000;

function browserStores(){
  if(typeof window==="undefined")return null;
  try{return {local:window.localStorage,session:window.sessionStorage};}catch{return null;}
}
function trustedUntil(local:Storage){
  const v=Number(local.getItem(TRUST_KEY)||0);
  return Number.isFinite(v)&&v>Date.now()&&v<=Date.now()+MAX_TRUST_MS? v:0;
}
function cleanOld(local:Storage){local.removeItem(LEGACY_KEY);local.removeItem(LEGACY_KEY+"-code-verifier");}
export function clearTrustedDevice(){
  const stores=browserStores();if(!stores)return;
  try{stores.local.removeItem(TRUST_KEY);stores.local.removeItem(ADMIN_STORAGE_KEY);stores.local.removeItem(ADMIN_STORAGE_KEY+"-code-verifier");}catch{}
}
export function clearAdminSession(){
  clearTrustedDevice();const stores=browserStores();if(!stores)return;try{stores.session.removeItem(ADMIN_STORAGE_KEY);stores.session.removeItem(ADMIN_STORAGE_KEY+"-code-verifier");}catch{}
}
export function persistTrustedDevice(expiresAt:string){
  const stores=browserStores();if(!stores)return false;
  const expires=Date.parse(expiresAt);
  if(!(expires>Date.now()&&expires<=Date.now()+MAX_TRUST_MS))return false;
  try{
    const raw=stores.session.getItem(ADMIN_STORAGE_KEY)||stores.local.getItem(ADMIN_STORAGE_KEY);
    if(!raw)return false;
    stores.local.setItem(ADMIN_STORAGE_KEY,raw);
    stores.local.setItem(TRUST_KEY,String(expires));
    stores.session.removeItem(ADMIN_STORAGE_KEY);
    return true;
  }catch{clearTrustedDevice();return false;}
}
export function adminTrustExpiry(){
  const stores=browserStores();if(!stores)return 0;
  try{return trustedUntil(stores.local);}catch{return 0;}
}
export const adminAuthStorage={
  getItem(key:string){
    const stores=browserStores();if(!stores)return null;
    try{cleanOld(stores.local);if(trustedUntil(stores.local))return stores.local.getItem(key)||stores.session.getItem(key);clearTrustedDevice();return stores.session.getItem(key);}catch{return null;}
  },
  setItem(key:string,value:string){
    const stores=browserStores();if(!stores)return;
    try{cleanOld(stores.local);if(trustedUntil(stores.local)){stores.local.setItem(key,value);stores.session.removeItem(key);}else{clearTrustedDevice();stores.session.setItem(key,value);}}catch{}
  },
  removeItem(key:string){
    const stores=browserStores();if(!stores)return;
    try{stores.local.removeItem(key);stores.session.removeItem(key);if(key===ADMIN_STORAGE_KEY)clearTrustedDevice();}catch{}
  },
};
