import { createClient } from 'npm:@supabase/supabase-js@2.90.1';
import webpush from 'npm:web-push@3.6.7';

const url=Deno.env.get('SUPABASE_URL')!;
const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
type Schedule={enabled:boolean;start:string;end:string;interval:number;tz:string;pausedUntil:number;work:boolean;free:boolean;recovery:boolean;daily:boolean;workdays:number[];recover:boolean;overrides:Record<string,number>};
type Subscription={endpoint:string;keys:{auth:string;p256dh:string}};
type Row={user_id:string;endpoint:string;subscription:Subscription;schedule:Schedule};
const allowed=new Set(['https://jacqera.github.io','http://localhost:3000','http://127.0.0.1:3000','https://44bbcaae9a388191b2c944ce9c3ff1b3--3000--preview.chatgpt.site']);
const pushHosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns2-par02p.notify.windows.com']);
function safeSubscription(row:Row){
  const destination=new URL(row.endpoint);
  return row.endpoint===row.subscription.endpoint&&destination.protocol==='https:'&&pushHosts.has(destination.hostname)&&
    !destination.port&&!destination.username&&!destination.password&&!destination.hash&&!destination.search&&
    /^[A-Za-z0-9_:\/-]+$/.test(destination.pathname)&&
    /^[A-Za-z0-9_-]{22}$/.test(row.subscription.keys.auth)&&/^[A-Za-z0-9_-]{87}$/.test(row.subscription.keys.p256dh);
}
function slots(now:Date,s:Schedule){
  if(!s.enabled||s.pausedUntil>+now||!Number.isInteger(s.interval)||s.interval<30||s.interval>360)return [];
  const parts=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{
    timeZone:s.tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now).map(p=>[p.type,p.value]));
  const day=`${parts.year}-${parts.month}-${parts.day}`;
  const utc=new Date(day+'T00:00:00Z');
  const previous=new Date(+utc-86400000);
  const worked=(date:Date)=>s.overrides?.[date.toISOString().slice(0,10)]??Number(s.workdays.includes(date.getUTCDay()));
  const type=s.overrides?.[day]??(worked(utc)===1?1:s.recover&&worked(previous)===1?2:0);
  if(![s.free,s.work,s.recovery][type])return [];
  const minutes=(value:string)=>/^\d{2}:\d{2}$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
  const start=minutes(s.start);
  const end=minutes(s.end);
  const current=Number(parts.hour)*60+Number(parts.minute);
  const due=[];
  const base=current-start;
  if(current>=start&&current<=end&&base%s.interval<3)due.push(day+':check:'+Math.floor(base/s.interval));
  const recovery=Math.min(start+45,end);
  if(s.daily&&current>=recovery&&current<recovery+3&&current<=end)due.push(day+':daily');
  if(s.pausedUntil>Date.now()-3*60000&&s.pausedUntil<=Date.now()&&current>=start&&current<=end)due.push(day+':resume:'+s.pausedUntil);
  return due.slice(0,1);
}
async function validSchedule(req:Request,secret:string){
  const minute=req.headers.get('x-herstel-minute')??'';
  const signature=req.headers.get('x-herstel-cron')??'';
  if(!/^\d+$/.test(minute)||Math.abs(Math.floor(Date.now()/60000)-Number(minute))>1||!/^[a-f0-9]{64}$/.test(signature))return false;
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(signature.match(/../g)!,part=>parseInt(part,16));
  return crypto.subtle.verify('HMAC',key,bytes,encoder.encode(minute));
}
async function send(row:Row){
  if(!safeSubscription(row))return false;
  try{
    await webpush.sendNotification(row.subscription,'',{TTL:300,urgency:'normal',timeout:8000});
    return true;
  }catch(error){
    const status=(error as {statusCode?:number}).statusCode;
    if(status===404||status===410)await db.from('herstel_push').delete().eq('user_id',row.user_id).eq('endpoint',row.endpoint);
    return false;
  }
}
Deno.serve(async req=>{
  const origin=req.headers.get('origin')??'';
  const headers={'Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://jacqera.github.io','Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS',Vary:'Origin','Cache-Control':'no-store'};
  const reply=(status:number,result:unknown)=>Response.json(result,{status,headers});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{message:'Methode niet toegestaan.'});
  const scheduled=req.headers.has('x-herstel-cron');
  let userId;
  if(!scheduled){
    const token=req.headers.get('authorization')?.replace(/^Bearer /i,'')??'';
    const {data:{user}}=await db.auth.getUser(token);
    if(user?.app_metadata?.mijn_herstel!==true)return reply(401,{message:'Sessie verlopen.'});
    userId=user.id;
  }
  const {data:secrets}=await db.rpc('herstel_push_secrets');
  if(!secrets?.herstel_vapid_private)return reply(503,{message:'Push nog niet beschikbaar.'});
  if(scheduled&&!await validSchedule(req,secrets.herstel_cron_token))return reply(401,{message:'Ongeldig verzoek.'});
  webpush.setVapidDetails('https://jacqera.github.io/mijn-herstel/',secrets.herstel_vapid_public,secrets.herstel_vapid_private);
  if(!scheduled){
    const {endpoint}=await req.json().catch(()=>({}));
    if(typeof endpoint!=='string'||endpoint.length>2048)return reply(400,{message:'Ongeldig pushadres.'});
    const {data:row}=await db.from('herstel_push').select('*').eq('user_id',userId).eq('endpoint',endpoint).maybeSingle();
    if(!row)return reply(404,{message:'Geen actief pushabonnement.'});
    const slot='test:'+Math.floor(Date.now()/60000);
    const {error}=await db.from('herstel_delivery').insert({user_id:userId,endpoint,slot});
    if(error)return reply(429,{message:'Wacht een minuut voor de volgende test.'});
    return await send(row)?reply(200,{sent:true}):reply(502,{message:'De pushdienst heeft de melding niet aangenomen.'});
  }
  const now=new Date();
  const {data:rows,error}=await db.from('herstel_push').select('*').limit(1000);
  if(error)return reply(503,{message:'Schema’s niet bereikbaar.'});
  let sent=0;
  for(const row of rows??[]){
    let due;
    try{due=slots(now,row.schedule);}catch{continue;}
    for(const slot of due){
      const {error}=await db.from('herstel_delivery').insert({user_id:row.user_id,endpoint:row.endpoint,slot});
      if(error)continue;
      try{
        if(await send(row)){sent++;continue;}
      }catch{ /* Invalid subscription data is skipped. */ }
      await db.from('herstel_delivery').delete().eq('user_id',row.user_id).eq('endpoint',row.endpoint).eq('slot',slot);
    }
  }
  await db.from('herstel_delivery').delete().lt('sent_at',new Date(+now-3*86400000).toISOString());
  return reply(200,{sent});
});
