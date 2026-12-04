import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {backend,key} from '../app/config.js';

const codes=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
async function call(path,{token,method='GET',body}={}){
  const res=await fetch(backend+path,{method,headers:{apikey:key,'Content-Type':'application/json',Prefer:'return=representation',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:res.status,json:await res.json().catch(()=>null)};
}
const activate=code=>call('/functions/v1/herstel-account',{method:'POST',body:{code}});
const remove=token=>call('/functions/v1/herstel-account',{method:'POST',token,body:{action:'delete'}});
const read=token=>call('/rest/v1/herstel_entries?select=*',{token});
const tokens=[];
try{
  for(const code of codes){
    const auth=await activate(code);
    assert.equal(auth.status,200,JSON.stringify(auth.json?.message));
    tokens.push(auth.json.access_token);
  }
  assert.equal((await activate(codes[0])).status,403);
  const [a,b]=tokens;
  const networkSchema=await fetch(backend+'/rest/v1/http_request_queue',{headers:{apikey:key,Authorization:'Bearer '+a,'Accept-Profile':'net'}});
  assert.ok(networkSchema.status>=400);
  const entry={id:randomUUID(),kind:'check',payload:{values:[0,1,2],contexts:[],day:0}};
  const insert=body=>call('/rest/v1/herstel_entries',{token:a,method:'POST',body});
  const own=await insert(entry);
  assert.equal(own.status,201,JSON.stringify(own.json));
  const owner=own.json[0].user_id;
  assert.equal((await read(a)).json.length,1);
  assert.equal((await read(b)).json.length,0);
  assert.ok((await read()).status>=400);
  const resource='/rest/v1/herstel_entries?id=eq.'+entry.id;
  assert.deepEqual((await call(resource,{token:b,method:'DELETE'})).json,[]);
  assert.deepEqual((await call(resource,{token:b,method:'PATCH',body:{payload:{values:[2,2,2]}}})).json,[]);
  assert.ok((await call('/rest/v1/herstel_entries',{token:b,method:'POST',body:{...entry,user_id:owner}})).status>=400);
  assert.ok((await insert({...entry,id:randomUUID(),payload:{note:'Lokaal'}})).status>=400);
  assert.ok((await call('/rest/v1/rpc/herstel_push_secrets',{token:a,method:'POST',body:{}})).status>=400);
  assert.equal((await call('/functions/v1/herstel-push',{method:'POST',body:{}})).status,401);
  assert.equal((await call('/functions/v1/herstel-push',{method:'POST',token:a,body:{endpoint:'https://example.invalid'}})).status,404);
  assert.equal((await remove(a)).status,200);
  assert.deepEqual((await read(a)).json,[]);
  assert.ok((await insert({...entry,id:randomUUID()})).status>=400);
  console.log('Geslaagd: eenmalige activatie, eigenaarstoegang, geweigerde toegang voor andere gebruiker en zonder sessie, lokale notities, afgeschermde pushgeheimen en accountverwijdering.');
}finally{
  await Promise.all(tokens.map(remove));
}
