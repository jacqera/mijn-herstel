import {backend,key} from './config.js';

const storageKey='mijn-herstel-v1';
const read=(name,fallback)=> {
  try {return JSON.parse(localStorage.getItem(name)) ?? fallback;} catch {return fallback;}
};
export let state=read(storageKey,{entries:[],settings:{},pending:[]});
export let session=read('mh-session',null);
export const logbookSyncEnabled=()=>Boolean(session&&state.logbookSync!==false);
let syncing;
let refreshing;
let deleting=false;
const baseHeaders={apikey:key,'Content-Type':'application/json'};
export function persist() {
  localStorage.setItem(storageKey,JSON.stringify(state));
}
export function add(kind,payload) {
  const entry={id:crypto.randomUUID(),created_at:new Date().toISOString(),kind,payload};
  state.entries.unshift(entry);
  state.pending.push(entry.id);
  try {persist();} catch (error) {
    state.entries.shift();
    state.pending.pop();
    throw error;
  }
}
async function request(path,{method='GET',body,token,headers={}}={}) {
  const response=await fetch(backend+path,{
    method,headers:{...baseHeaders,...headers,...(token?{Authorization:'Bearer '+token}:{})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  });
  const result=await response.json().catch(()=>null);
  if (!response.ok) throw new Error(result?.msg || result?.message || result?.error_description || 'Verbinding mislukt ('+response.status+')');
  return result;
}
function saveSession(value) {
  localStorage.setItem('mh-session',JSON.stringify(value));
  session=value;
}
export async function connect(code) {
  if (session) return;
  const auth=await request('/functions/v1/herstel-account',{method:'POST',body:{code}});
  if (!auth.access_token) throw new Error('Synchronisatie is nog niet beschikbaar.');
  state.logbookSync=false;
  persist();
  saveSession(auth);
}
export function setLogbookSync(enabled){
  state.logbookSync=enabled;
  persist();
}
async function access() {
  if (!session) throw new Error('Activeer eerst je toegang met de activatiecode.');
  if (session.expires_at*1000>Date.now()+60000) return session.access_token;
  refreshing ??=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}})
    .then(auth=>{saveSession(auth);return auth.access_token;}).finally(()=>{refreshing=null;});
  return refreshing;
}
export async function api(path,options={}) {
  return request(path,{...options,token:await access()});
}
export function sync() {
  if (!logbookSyncEnabled() || !navigator.onLine || deleting) return Promise.resolve(false);
  syncing ??=(async()=>{
    do {await runSync();} while(state.pending.length&&navigator.onLine&&logbookSyncEnabled()&&!deleting);
    return true;
  })().finally(()=>{syncing=null;});
  return syncing;
}
async function runSync() {
  const pending=new Set(state.pending);
  const items=state.entries.filter(entry=>pending.has(entry.id)).map(entry=>{
    const {note,...payload}=entry.payload;
    return {...entry,payload};
  });
  for(let offset=0;offset<items.length;offset+=100){
    if(!logbookSyncEnabled())return;
    await api('/rest/v1/herstel_entries?on_conflict=user_id,id',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:items.slice(offset,offset+100)
    });
  }
  const known=new Set(state.entries.map(entry=>entry.id));
  for(let offset=0;;offset+=500){
    if(!logbookSyncEnabled())return;
    const rows=await api('/rest/v1/herstel_entries?select=id,created_at,kind,payload&order=created_at.desc,id.desc&limit=500&offset='+offset);
    for(const row of rows) if(!known.has(row.id)) {state.entries.push(row);known.add(row.id);}
    if(rows.length<500) break;
  }
  state.entries.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  state.pending=state.pending.filter(id=>!pending.has(id));
  persist();
  return true;
}
export async function clearRegistrations() {
  deleting=true;
  try {
    if(syncing)await syncing.catch(()=>{});
    if(session)await api('/rest/v1/herstel_entries?kind=in.(check,exercise)',{method:'DELETE'});
    const entries=state.entries.filter(entry=>!['check','exercise'].includes(entry.kind));
    const remaining=new Set(entries.map(entry=>entry.id));
    const next={...state,entries,pending:state.pending.filter(id=>remaining.has(id))};
    if(state.work)next.work={...state.work,blocks:[],reflections:[]};
    localStorage.setItem(storageKey,JSON.stringify(next));
    state=next;
  } finally {deleting=false;}
}
export async function clearAll() {
  deleting=true;
  try {
    if(syncing) await syncing.catch(()=>{});
    if(session)await api('/functions/v1/herstel-account',{method:'POST',body:{action:'delete'}});
    localStorage.removeItem(storageKey);
    localStorage.removeItem('mh-session');
    session=null;
    state={entries:[],settings:{},pending:[]};
  } finally {deleting=false;}
}
export function restoreEntries(entries) {
  const known=new Map(state.entries.map(row=>[row.id,row]));
  for(const entry of entries){
    const existing=known.get(entry.id);
    if(existing){
      if(existing.kind==='check'&&!existing.payload.note&&entry.kind==='check'&&entry.payload.note)existing.payload.note=entry.payload.note;
      continue;
    }
    known.set(entry.id,entry);
    state.entries.push(entry);
    state.pending.push(entry.id);
  }
  state.entries.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  persist();
}
