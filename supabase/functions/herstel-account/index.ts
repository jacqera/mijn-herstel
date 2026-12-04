import { createClient } from 'npm:@supabase/supabase-js@2.90.1';

const url=Deno.env.get('SUPABASE_URL')!;
const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const publicClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false}});
const allowed=new Set(['https://jacqera.github.io','http://localhost:3000','http://127.0.0.1:3000','https://44bbcaae9a388191b2c944ce9c3ff1b3--3000--preview.chatgpt.site']);
const hex=(input:ArrayBuffer)=>Array.from(new Uint8Array(input),b=>b.toString(16).padStart(2,'0')).join('');

Deno.serve(async req=>{
  const origin=req.headers.get('origin')??'';
  const headers={'Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://jacqera.github.io','Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS',Vary:'Origin','Cache-Control':'no-store'};
  const reply=(status:number,result:unknown)=>Response.json(result,{status,headers});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{message:'Methode niet toegestaan.'});
  try {
    const body=await req.json();
    if(body.action==='delete'){
      const token=req.headers.get('authorization')?.replace(/^Bearer /i,'')??'';
      const {data:{user}}=await admin.auth.getUser(token);
      if(user?.app_metadata?.mijn_herstel!==true)return reply(401,{message:'Sessie verlopen.'});
      const {error}=await admin.auth.admin.deleteUser(user.id);
      if(error)return reply(503,{message:'Wissen is nog niet gelukt.'});
      return reply(200,{deleted:true});
    }
    if(typeof body.code!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(body.code))return reply(400,{message:'Controleer de activatiecode.'});
    const digest=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code)));
    const {data:claim,error:claimError}=await admin.from('herstel_activation').update({claimed_at:new Date().toISOString()}).eq('digest',digest).is('claimed_at',null).select('digest').maybeSingle();
    if(claimError)return reply(503,{message:'Activeren is tijdelijk niet mogelijk.'});
    if(!claim)return reply(403,{message:'De activatiecode is ongeldig of al gebruikt.'});
    const email=crypto.randomUUID()+'@mijn-herstel.invalid';
    const password=crypto.randomUUID()+crypto.randomUUID();
    const {data:{user},error}=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{mijn_herstel:true}});
    if(error||!user){
      await admin.from('herstel_activation').update({claimed_at:null}).eq('digest',digest);
      return reply(503,{message:'Activeren is tijdelijk niet mogelijk.'});
    }
    await admin.from('herstel_activation').update({user_id:user.id}).eq('digest',digest);
    const {data:{session}}=await publicClient.auth.signInWithPassword({email,password});
    if(!session){
      await admin.auth.admin.deleteUser(user.id);
      await admin.from('herstel_activation').update({claimed_at:null,user_id:null}).eq('digest',digest);
      return reply(503,{message:'Activeren is tijdelijk niet mogelijk.'});
    }
    return reply(200,session);
  }catch{
    return reply(400,{message:'Het verzoek kon niet worden verwerkt.'});
  }
});
