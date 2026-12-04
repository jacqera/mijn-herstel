import {encryptBackup,decryptBackup,isEncryptedBackup} from './backup.js';
import {adjustments,cues,phases,levels,outcomes,cleanWork,dayReflectionTypes,daySignals,dayTrajectories,reflectionKey} from './work.js';
import {questions,clarification,needsClarification,assess,overall,recoveryPlan} from './check.js';
import {domains,colors,tones,signs,contexts,exercises} from './content.js';
import {state,session,persist,add,connect,logbookSyncEnabled,setLogbookSync,sync,api,clearAll,clearRegistrations,restoreEntries} from './data.js';
import {vapid} from './config.js';

const main=document.querySelector('main');
const toast=document.querySelector('#toast');
const status=document.querySelector('#connection');
const localDate=new Intl.DateTimeFormat('sv-SE');
const dateTime=new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short'});
const headingDate=new Intl.DateTimeFormat('nl-NL',{weekday:'long',day:'numeric',month:'long'});
const days=['Zo','Ma','Di','Wo','Do','Vr','Za'];
const dayTypes=['Vrije dag','Werkdag','Hersteldag'];
const defaults={theme:'auto',rule:'max',work:[1,2,3,4,5],recover:true,overrides:{},signs,
  reminders:{enabled:false,start:'09:00',end:'20:00',interval:90,work:true,free:true,recovery:true,daily:true,pausedUntil:0}};
const newDraft=()=>({values:domains.map(()=>null),answers:domains.map(()=>[null,null,null]),followUp:domains.map(()=>null),stage:'home',domain:0,contexts:[],note:'',expanded:false});
let draft=newDraft();
let range='week';
let activity=null;
let toastTimer;
let installPrompt;
let route;
let workId=null;
let workFollowup=false;
let reflection=null;
let sharedAdjustments=[];
let busy=false;
let reminderDirty=false;
const scheduleKey='mh-push-dirty';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const fmt=date=>localDate.format(date);
const dateOf=entry=>new Date(entry.created_at);
const today=()=>fmt(new Date());
const selected=(a,b)=>a===b?' selected':'';
const checked=flag=>flag?' checked':'';
function settings(){
  const cloud=state.entries.find(entry=>entry.kind==='preferences')?.payload??{};
  return {...defaults,...cloud,...state.settings,reminders:{...defaults.reminders,...state.settings.reminders}};
}
function dayType(date=new Date(),prefs=settings()){
  if(prefs.overrides[fmt(date)]!==undefined) return prefs.overrides[fmt(date)];
  if(prefs.work.includes(date.getDay())) return 1;
  const previous=new Date(date);
  previous.setDate(date.getDate()-1);
  return prefs.recover && (prefs.overrides[fmt(previous)]??Number(prefs.work.includes(previous.getDay())))===1?2:0;
}
function inform(message){
  toast.textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{toast.textContent='';},4200);
}
function updateStatus(){
  status.textContent=!navigator.onLine?'Offline':!logbookSyncEnabled()?'Logboek lokaal':state.pending.length?'Wacht op sync':'Synchronisatie aan';
}
function synchronize(){
  updateStatus();
  return sync().then(result=>{
    updateStatus();
    return result;
  }).catch(()=>{
    status.textContent=navigator.onLine?'Sync onderbroken':'Offline';
    return false;
  });
}
function storeSettings(patch){
  const next={...settings(),...patch};
  const {reminders,reminderDraft,theme,signs:localSigns,...cloud}=next;
  state.settings={theme,reminders,reminderDraft,signs:localSigns};
  add('preferences',cloud);
  synchronize();
  render();
}
function colorChoices(values,action,domain){
  return colors.map((color,i)=>'<button type="button" class="choice '+tones[i]+'" data-action="'+action+'" data-domain="'+domain+'" data-color="'+i+'" aria-pressed="'+(values[domain]===i)+'">'+color+'</button>').join('');
}
function signalDetails(i){
  return `<details data-sign="${i}"><summary>Mijn signalen per kleur</summary>${colors.map((color,j)=>`<strong>${color}</strong><ul>${settings().signs[i][j].split('\n').filter(Boolean).map(line=>'<li>'+esc(line)+'</li>').join('')}</ul>`).join('')}<small>Groen is je gebruikelijke belastbaarheid.</small></details>`;
}
function checkRows(values,action){
  return domains.map((domain,i)=>`<section class="check-row" aria-labelledby="${action}-${i}">
    <h3 id="${action}-${i}">${domain}</h3>
    <div class="choices" role="group" aria-labelledby="${action}-${i}">${colorChoices(values,action,i)}</div></section>`).join('');
}
const lastCheck=()=>state.entries.find(item=>item.kind==='check'&&fmt(dateOf(item))===today());
function head(title,subtitle='',label=''){
  return `<div class="lead">${label?'<p class="eyebrow">'+label+'</p>':''}<h1>${title}</h1>${subtitle?'<p class="muted">'+subtitle+'</p>':''}</div>`;
}
function routine(level){
  const slots=['Ochtend','Late ochtend','Middag','Namiddag','Avond'];
  const ids=level===2?['supported-rest','quiet','supported-rest','quiet','breath']:level===1||dayType()===2?['task-dose','motion','interrupt','screen','breath']:['pace-plan','walk','motion','quiet','breath'];
  return `<section class="card section-space"><h2>Ruimte voor herstel</h2><p class="muted">Kies een moment als het uitkomt.</p><ul class="routine">${slots.map((slot,i)=>`<li><span>${slot}</span><button data-action="exercise" data-id="${ids[i]}">${exercises.find(e=>e[0]===ids[i])[1]}</button></li>`).join('')}</ul></section>`;
}
function colorChip(value){
  return `<span class="result-chip ${tones[value]??'unknown'}">${colors[value]??'Open'}</span>`;
}
const overallActions=['Haalbaar houden','Op tijd aanpassen','Belasting onderbreken'];
function overviewList(values){
  return `<ul class="overview-list">${domains.map((name,i)=>`<li class="zone-${tones[values[i]]??'unknown'}"><strong>${name}</strong>${colorChip(values[i])}</li>`).join('')}</ul>`;
}
function overallCard(values,last){
  const {level,partial,priority}=overall(values);
  const title=level===null?'Nog geen totaalkleur':overallActions[level];
  const explanation=level===null?'Vul alle gebieden in om groen te kunnen vaststellen.':
    level===0?'Alle drie gebieden zijn groen. Plan een pauze vóór je merkt dat het zwaarder wordt.':
    `${priority.map(i=>domains[i]).join(' en ')} ${priority.length>1?'bepalen':'bepaalt'} wat nu voorrang krijgt.`;
  return `<section class="overall-card zone-${tones[level]??'unknown'}" aria-label="Totaalbeeld">
    <div class="row spread"><strong>Totaalbeeld</strong>${colorChip(level)}</div>
    <h2>${title}</h2><p>${explanation}</p>
    ${partial&&level!==null?'<small>Op basis van de ingevulde gebieden.</small>':''}
    ${last?`<small>Laatste check · ${dateTime.format(dateOf(last))}</small>${overviewList(values)}`:''}</section>`;
}
function additionalSupport(values,conditions){
  const known=domains.flatMap((name,i)=>values[i]===null?[]:[{name,level:values[i],suggestion:recoveryPlan(i,values[i],conditions)}]);
  if(known.length<2)return '';
  return `<details class="card support-list"><summary>Ondersteuning per gebied</summary>
    ${known.map(({name,level,suggestion:[title,text,id]})=>`<section class="check-row"><div class="row spread"><h3>${name}</h3>${colorChip(level)}</div>
      <p class="support-title">${title}</p><p class="muted">${text}</p><button data-action="exercise" data-id="${id}">Open oefening voor ${name.toLowerCase()}</button></section>`).join('')}</details>`;
}
function pendingWorkFollowup(){
  const yesterday=new Date();
  yesterday.setDate(yesterday.getDate()-1);
  const all=cleanWork(state.work).blocks;
  const blocks=all.filter(block=>block.date===fmt(yesterday)&&block.levels[3]===null);
  if(!blocks.length)return '';
  return `<section class="card"><h2>Hoe gaat het na gisteren?</h2>
  <p class="muted">Als je wilt, vul je bij een werkblok in wat je de volgende ochtend merkt.</p>
  <ul class="routine">${blocks.map(block=>`<li><span>Werkblok ${all.length-all.indexOf(block)}<br>${block.adjustment===null?'':`<small>${adjustments[block.adjustment]}</small>`}</span><button data-action="follow-up-work" data-id="${block.id}">Aanvullen</button></li>`).join('')}</ul></section>`;
}
function homeCheck(){
  const last=lastCheck();
  const values=last?.payload.values??domains.map(()=>null);
  const conditions=last?.payload.contexts??[];
  const {level,leading}=overall(values,settings().rule);
  const suggestion=level===null?null:recoveryPlan(leading,level,conditions);
  const workPlan=cleanWork(state.work).plan;
  return `${last?`<div class="last-result">${overallCard(values,last)}${suggestion?`<section class="card advice"><p class="eyebrow">${domains[leading]} · ${colors[level]}</p>
      <h2>${suggestion[0]}</h2><p>${suggestion[1]}</p><button class="primary" data-action="exercise" data-id="${suggestion[2]}">Open oefening</button></section>`:''}</div>`:''}<section class="today-hero">
    <p class="eyebrow">${headingDate.format(new Date())}</p>
    <h1>Hoe gaat het<br>op dit moment?</h1>
    <p>Sta even stil bij je lichaam, je aandacht en hoe je je voelt.</p>
    <button class="hero-button" data-action="start-check">Start check <span aria-hidden="true">→</span></button>
    <button class="hero-link" data-action="manual-check">Zelf de kleuren kiezen</button>
    <div class="hero-lines" aria-hidden="true"></div>
  </section>
  ${last?'':`<div class="today-grid"><section class="card overview-card"><div class="row spread"><h2>Laatste check</h2><small>Vandaag nog geen check</small></div>${overviewList(values)}</section></div>`}
  ${additionalSupport(values,conditions)}
  ${pendingWorkFollowup()}
  <section class="card work-link"><div><h2>Werkdag en herstel</h2><p class="muted">${workPlan&&dayType()===1&&level!==2?`Mijn plan: ${cues[workPlan.cue].toLowerCase()} → ${adjustments[workPlan.adjustment].toLowerCase()}.`:'Leg vast hoe het na werk gaat of hoe je hersteldag verloopt.'}</p></div><button data-action="open-work">Open werkdag en herstel</button></section>
  <section class="card day-card"><label class="field">Soort dag<select id="day-kind">${dayTypes.map((name,i)=>`<option value="${i}"${selected(i,dayType())}>${name}</option>`).join('')}</select></label></section>
  ${routine(level)}`;
}
function questionnaire(){
  const i=draft.domain;
  const hasFollowUp=needsClarification(draft.answers[i]);
  const block=(question,labels,j,value)=>`<fieldset class="question"><legend>${question}</legend><div class="answer-grid">
    ${[...labels,'Weet ik niet'].map((label,k)=>`<label class="answer"><input type="radio" name="answer-${i}-${j}" data-answer-domain="${i}" data-question="${j}" value="${k}"${checked(value===k)}><span>${label}</span></label>`).join('')}
  </div></fieldset>`;
  const ready=draft.answers[i].every(value=>value!==null)&&(!hasFollowUp||draft.followUp[i]!==null);
  return `<section class="check-stage">
    <p class="eyebrow">Stoplichtcheck · ${i+1} van ${domains.length}</p><h1>${domains[i]}</h1>
    <p class="muted">Vergelijk met wat voor jou gebruikelijk is.</p>
    ${signalDetails(i)}
    <div class="card question-card">${questions[i].map(([q,labels],j)=>block(q,labels,j,draft.answers[i][j])).join('')}
    ${hasFollowUp?block('Wat past nu het beste bij je?',clarification,3,draft.followUp[i]):''}
    <div class="row check-actions"><button data-action="back-check">${i?'Vorige':'Terug naar Vandaag'}</button>
    <button class="primary" data-action="next-check"${ready?'':' disabled'}>${i===domains.length-1?'Bekijk mijn kleuren':'Verder'}</button></div>
    <button class="text-button" data-action="skip-domain">Dit gebied overslaan</button></div>
  </section>`;
}
function reviewCheck(){
  const evaluated=draft.answers.map((answers,i)=>assess(answers.map(value=>value===3?null:value),needsClarification(answers)&&draft.followUp[i]!==3?draft.followUp[i]:null));
  return `<section class="check-stage"><p class="eyebrow">Stoplichtcheck</p><h1>Jouw kleuren</h1>
    <p class="muted">${draft.stage==='manual'?'Kies per gebied wat het beste bij je past.':'De beoordeling weegt wat je merkt, wat haalbaar is en hoe je belasting verandert. Je kunt elke kleur aanpassen.'}</p>
    ${overallCard(draft.values)}
    <section class="card review-card">
    ${domains.map((domain,i)=>`<section class="check-row zone-${tones[draft.values[i]]??'unknown'}" aria-labelledby="review-${i}"><div class="row spread"><h3 id="review-${i}">${domain}</h3>${colorChip(draft.values[i])}</div>
    ${evaluated[i]?`<p class="muted result-reason">${esc(evaluated[i].reason)}${evaluated[i].color!==draft.values[i]?' · kleur aangepast':''}</p>`:''}
    <div class="choices" role="group" aria-labelledby="review-${i}">${colorChoices(draft.values,'check',i)}</div>
    </section>`).join('')}
    <details id="context" ${draft.expanded?'open':''}><summary>Omstandigheden en notitie <small>(optioneel)</small></summary>
    <p class="muted">Kies wat meespeelt, zoals pijn, geluid of een gesprek. Zo kan het oefenvoorstel beter aansluiten.</p>
    <div class="row">${contexts.map((item,i)=>`<label class="tag"><input type="checkbox" data-context="${i}"${checked(draft.contexts.includes(item))}> ${item}</label>`).join('')}</div>
    <label class="field">Korte notitie <small>Blijft op dit toestel. Laat namen en andere herkenbare gegevens weg.</small><textarea id="note" maxlength="400">${esc(draft.note)}</textarea></label></details>
    <div class="row check-actions"><button data-action="back-check">${draft.stage==='manual'?'Terug':'Vragen opnieuw bekijken'}</button><button class="primary" data-action="save-check"${draft.values.every(v=>v===null)?' disabled':''}>Check opslaan</button></div></section>
    <details class="weight-details"><summary>Hoe worden de antwoorden gewogen?</summary><p>Voor het totaalbeeld telt de zwaarste ingevulde kleur. Groen kan pas als alle drie gebieden groen zijn. Binnen een gebied geldt: wat nu haalbaar is telt voor 50%, wat je merkt voor 30% en het verloop voor 20%. Bij gemengde antwoorden kan een extra vraag verduidelijken wat haalbaar is. Geef je dan aan dat je nu wilt stoppen en rusten, dan stelt de app rood voor. Als je één signaal- of verloopvraag overslaat, tellen de beschikbare antwoorden naar verhouding mee. Zonder informatie over wat haalbaar is blijft het gebied open.</p></details></section>`;
}
function renderToday(){
  if(draft.stage==='home')return homeCheck();
  return draft.stage==='questions'?questionnaire():reviewCheck();
}
function updateCheck(stage){
  draft.stage=stage;
  render();
  main.scrollTo(0,0);
  main.focus({preventScroll:true});
}
function finishDomain(skip=false){
  const i=draft.domain;
  const answers=draft.answers[i];
  if(skip){
    draft.answers[i]=[null,null,null];
    draft.followUp[i]=null;
    draft.values[i]=null;
  }else{
    const followUp=needsClarification(answers)&&draft.followUp[i]!==3?draft.followUp[i]:null;
    draft.values[i]=assess(answers.map(value=>value===3?null:value),followUp)?.color??null;
  }
  if(i===domains.length-1)updateCheck('review');
  else{draft.domain++;updateCheck('questions');}
}
function renderLibrary(){
  if(activity)return renderActivity();
  const specific=new Set(['back','pillow','warm','jaw','shoulders','pain-reset']);
  const general=exercises.filter(item=>!specific.has(item[0]));
  const buttons=items=>`<div class="exercise-grid">${items.map(([id,title,,duration])=>`<button class="exercise" data-action="exercise" data-id="${id}"><span>${title}<small>${id==='walk'?'5–20 min':duration+' min'}</small></span><span aria-hidden="true">›</span></button>`).join('')}</div>`;
  return head('Herstel','Kies een kort moment dat nu bij je past.')+
    [...new Set(general.map(item=>item[2]))].map(category=>`<section class="section-space"><h2>${category}</h2>${buttons(general.filter(item=>item[2]===category))}</section>`).join('')+
    `<details class="section-space"><summary>Extra oefeningen bij pijn of spierspanning</summary>${buttons(exercises.filter(item=>specific.has(item[0])))}</details>`;
}
function scale(id,title,value){
  return `<label class="field">${title} <output for="${id}" id="${id}-value">${value}</output>
    <input id="${id}" type="range" min="0" max="10" value="${value}" aria-describedby="${id}-limits"></label>
    <div class="row spread muted" id="${id}-limits"><small>0 · Geen spanning</small><small>10 · Zeer veel spanning</small></div>`;
}
function renderActivity(){
  const [id,title,category,,instructions]=activity.exercise;
  const instructionsHtml=Array.isArray(instructions)
    ? '<ol class="exercise-steps">'+instructions.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol>'
    : '<p>'+esc(instructions)+'</p>';
  let content='';
  if(activity.phase==='ready'){
    content=`${instructionsHtml}<label class="field">Duur in minuten<input id="duration" type="number" min="1" max="120" value="${activity.minutes}"></label>
      ${id==='walk'?'<div class="row">'+[5,10,15,20].map(n=>`<button data-action="duration" data-min="${n}">${n} min</button>`).join('')+'</div>':''}
      ${scale('before','Spanning vóór',activity.before)}
      <button class="primary wide section-space" data-action="start">Start herstelmoment</button>`;
  } else if(activity.phase==='running'){
    content=`<div class="timer">${instructionsHtml}${id==='breath'?'<div class="breath" id="breath">Adem rustig</div>':''}
      <div id="clock" class="clock" aria-label="Resterende tijd"></div><button class="wide" data-action="stop">Stop nu</button></div>`;
  } else {
    content=`<p>${activity.stopped?'Voortijdig gestopt.':'Het moment is afgerond.'} ${Math.round(activity.seconds/60*10)/10} min</p>
      ${scale('after','Spanning na',activity.after)}
      <details id="after-colors"${activity.expanded?' open':''}><summary>Stoplichtkleuren na afloop (optioneel)</summary>${checkRows(activity.values,'after-color')}</details>
      <div class="row section-space"><button class="primary" data-action="save-activity">Moment opslaan</button><button data-action="save-activity" data-recheck="1">Opslaan en opnieuw checken</button></div>`;
  }
  return head(title,'',category)+`<section class="card">${content}</section>
  ${activity.phase==='running'?'':'<button data-action="close-activity">Terug naar oefeningen</button>'}`;
}
function byRange(){
  const end=new Date();
  const start=new Date(end);
  start.setHours(0,0,0,0);
  if(range==='week')start.setDate(start.getDate()-6);
  if(range==='month')start.setDate(start.getDate()-29);
  return state.entries.filter(entry=>entry.kind!=='preferences'&&dateOf(entry)>=start&&dateOf(entry)<=end);
}
const checks=rows=>rows.filter(r=>r.kind==='check');
const sessions=rows=>rows.filter(r=>r.kind==='exercise');
const mean=values=>values.length?(values.reduce((sum,n)=>sum+n,0)/values.length).toLocaleString('nl-NL',{maximumFractionDigits:1}):'—';
function effects(rows){
  const grouped=new Map();
  for(const entry of sessions(rows)){
    const p=entry.payload;
    const values=grouped.get(p.title)??[];
    values.push(p.after-p.before);
    grouped.set(p.title,values);
  }
  return [...grouped].sort((a,b)=>a[1].reduce((s,n)=>s+n,0)/a[1].length-b[1].reduce((s,n)=>s+n,0)/b[1].length);
}
function contextCounts(rows){
  const groups=new Map();
  for(const {payload} of checks(rows)){
    for(const condition of payload.contexts){
      const counts=groups.get(condition)??[0,0];
      counts[1]++;
      if(Math.max(...payload.values)>0) counts[0]++;
      groups.set(condition,counts);
    }
  }
  return [...groups].sort((a,b)=>b[1][0]-a[1][0]);
}
function table(headers,rows){
  return '<div class="table-wrap"><table><thead><tr>'+headers.map(value=>'<th scope="col">'+esc(value)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function elevatedRatio(rows,index){
  const known=rows.filter(row=>row.payload.values[index]!==null);
  return known.length?known.filter(row=>row.payload.values[index]>0).length+'/'+known.length:'—';
}
function breakdown(title,rows,labels,pick){
  return `<h3>${title}</h3>`+table(['Moment',...domains,'Checks'],labels.map((label,i)=>{
    const matching=rows.filter(r=>pick(r)===i);
    return [label,...domains.map((_,j)=>elevatedRatio(matching,j)),matching.length];
  }));
}
function sizeInsightBars(container){
  for(const bar of container.querySelectorAll('.insight-bar')){
    const count=Number(bar.getAttribute('aria-valuenow'));
    const total=Number(bar.getAttribute('aria-valuemax'));
    bar.firstElementChild.style.width=(100*count/total)+'%';
  }
}
function findings(rows){
  const records=checks(rows);
  const completed=sessions(rows);
  const factors=contextCounts(rows);
  const trends=[...new Set(records.map(r=>fmt(dateOf(r))))].sort().map(date=>{
    const same=records.filter(r=>fmt(dateOf(r))===date);
    return [date,...domains.map((_,i)=>elevatedRatio(same,i))];
  });
  return `<h2>Stoplichten</h2><p class="muted">${records.length} checks. Dagen zonder registratie zijn onbekend.</p>${records.length?domains.map((name,i)=>{
    const total=records.filter(entry=>entry.payload.values[i]!==null).length;
    return `<div><h3>${name}</h3>${colors.map((color,j)=>{
      const count=records.filter(entry=>entry.payload.values[i]===j).length;
      return `<div class="bar-row"><span>${color}</span><div class="insight-bar ${tones[j]}" role="progressbar"
        aria-label="${name} ${color}" aria-valuenow="${count}" aria-valuemax="${Math.max(1,total)}"
        aria-valuetext="${total?count+' van '+total+' checks':'Geen ingevulde checks'}"><span></span></div><span>${count}</span></div>`;
    }).join('')}</div>`;
  }).join('')+
  '<p class="muted section-space">Oranje of rood per groep, als aantal van het totaal.</p>'+
  breakdown('Momenten van de dag',records,['Voor 12:00','12:00–18:00','Vanaf 18:00'],r=>dateOf(r).getHours()<12?0:dateOf(r).getHours()<18?1:2)+
  breakdown('Werk-, vrije en hersteldagen',records,dayTypes,r=>r.payload.day??dayType(dateOf(r)))+
  '<h3 class="section-space">Verloop per geregistreerde dag</h3>'+table(['Dag',...domains],trends):''}
  <h2 class="section-space">Herstelmomenten</h2><p>${completed.length} geregistreerd, waarvan ${completed.filter(r=>r.payload.stopped).length} voortijdig gestopt.</p>
  ${completed.length?table(['Oefening','Aantal','Gem. na − vóór'],effects(rows).map(([title,values])=>[title,values.length,mean(values)])):'<p class="muted">Na een herstelmoment verschijnt hier je meting.</p>'}
  <h2 class="section-space">Mogelijke patronen</h2>
  ${factors.length?table(['Omstandigheid','Bij oranje of rood','Totaal genoemd'],factors.map(([name,counts])=>[name,...counts])):'<p class="muted">Nog geen omstandigheden geregistreerd.</p>'}
  <p class="muted section-space">Metingen verschillen per moment. Een verandering of samenloop zegt op zichzelf weinig over de oorzaak.</p>`;
}
function detailRows(rows){
  return rows.map(({kind,payload:p,created_at})=>kind==='check'?[dateTime.format(new Date(created_at)),'Check',p.values.map((c,i)=>domains[i]+' '+(colors[c]??'open')).join(', '),(p.contexts??[]).join(', '),p.note??'']:
    [dateTime.format(new Date(created_at)),'Herstel',p.title+', '+Math.round(p.seconds/6)/10+' min, '+p.before+' → '+p.after+(p.stopped?', gestopt':'')+(p.startColors?' · Vóór '+p.startColors.map(c=>colors[c]??'—').join('/'):'')+(p.values?.some(c=>c!==null)?' · Na '+p.values.map(c=>colors[c]??'—').join('/') :''),'','']);
}
const detailHeaders=['Datum en tijd','Type','Registratie','Omstandigheden','Notitie'];
function renderInsights(){
  const rows=byRange();
  return head('Inzicht','Bekijk wat je hebt bijgehouden.')+`
  <section class="card"><div class="row" role="group" aria-label="Periode">${[['day','Dag'],['week','Week'],['month','Maand']].map(([value,label])=>`<button class="${range===value?'primary':''}" aria-pressed="${range===value}" data-action="range" data-id="${value}">${label}</button>`).join('')}</div>
  <div class="section-space">${findings(rows)}</div><details><summary>Alle registraties in deze periode</summary>${table(detailHeaders,detailRows(rows))}</details></section>
  <section class="card"><h2>Overzicht delen</h2><p class="muted">Kies zelf de periode en gegevens. Het bestand wordt op dit toestel gemaakt.</p>
  <div class="row"><label class="field">Vanaf<input id="from" type="date" value="${fmt(new Date(Date.now()-6*86400000))}"></label>
  <label class="field">Tot en met<input id="until" type="date" value="${today()}"></label></div>
  <div class="row"><label class="tag"><input id="include-check" type="checkbox" checked> Checks</label><label class="tag"><input id="include-exercise" type="checkbox" checked> Herstel</label><label class="tag"><input id="include-notes" type="checkbox"> Notities</label></div>
  <div class="row section-space"><button data-action="pdf">PDF / afdrukken</button><button data-action="csv">CSV downloaden</button></div></section>`;
}
function notificationSettings(prefs){
  const r={...prefs.reminders,...prefs.reminderDraft};
  const active=prefs.reminders.enabled;
  const supported=Boolean(vapid&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
  const blocked=supported&&Notification.permission==='denied';
  const notice=!supported?'Open de geïnstalleerde app of deze site in Chrome op Android om meldingen aan te zetten.':
    blocked?'Meldingen zijn geblokkeerd. Sta ze toe in de site-instellingen van Chrome en controleer ook de Android-meldingsinstellingen.':
    !session?'Sla hieronder alvast je tijden op. Gebruik je eenmalige activatiecode om meldingen aan te zetten. Je logboek hoeft daarvoor niet te synchroniseren.':
    active?'Dit toestel is aangemeld voor herinneringen. Controleer de aflevering met een testmelding.':
    'Zet meldingen aan en geef Chrome toestemming. De melding kan ook verschijnen wanneer de app gesloten is.';
  return `<section class="card"><h2>Herinneringen</h2>
  <div class="reminder-state"><strong>${active?'Meldingen ingesteld':'Meldingen staan uit'}</strong><p>${notice}</p>${!session?'<button type="button" data-action="activate-reminders">Toegang voor meldingen activeren</button>':''}</div>
  <form id="reminder-form">
  <div class="row"><label class="field">Van<input name="start" type="time" value="${esc(r.start)}" required></label>
  <label class="field">Tot<input name="end" type="time" value="${esc(r.end)}" required></label>
  <label class="field">Interval in minuten<input name="interval" type="number" min="30" max="360" value="${r.interval}" required></label></div>
  <div class="row">${[['work','Werkdagen'],['free','Vrije dagen'],['recovery','Hersteldagen'],['daily','Ook herstelmoment']].map(([key,label])=>`<label class="tag"><input name="${key}" type="checkbox"${checked(r[key])}> ${label}</label>`).join('')}</div>
  <div class="row section-space"><button type="submit" class="primary">${!session||!supported||blocked?'Schema lokaal opslaan':active?'Schema opslaan':'Meldingen inschakelen'}</button>
  ${active?'<button type="button" data-action="push-test">Testmelding</button><button type="button" data-action="snooze">30 min uitstellen</button><button type="button" data-action="pause">Tot morgen pauzeren</button><button type="button" data-action="push-off">Uitschakelen</button>':''}</div></form>
  ${r.pausedUntil>Date.now()?`<p>Gepauzeerd tot ${dateTime.format(new Date(r.pausedUntil))}. <button data-action="resume">Hervatten</button></p>`:''}</section>`;
}
function optionList(items,value,blank='Nog niet ingevuld'){
  return `<option value="">${blank}</option>`+items.map((label,i)=>`<option value="${i}"${selected(i,value)}>${label}</option>`).join('');
}
function workReference(recordedLevels){
  const index=[2,1,0].find(i=>recordedLevels[i]!==null);
  return index===undefined?null:{level:recordedLevels[index],label:phases[index].toLowerCase()};
}
function workComparison({levels:recordedLevels}){
  const reference=workReference(recordedLevels);
  const later=recordedLevels[3];
  if(!reference||later===null)return '';
  const difference=later-reference.level;
  const label=difference===0?'ongeveer dezelfde belasting':difference>0?'meer belasting':'minder belasting';
  return `<p class="work-preview">De volgende ochtend noteerde je <strong>${label}</strong> dan ${reference.label}.</p>`;
}
function renderReflection(work){
  const entry=work.reflections.find(item=>reflectionKey(item)===reflectionKey(reflection));
  const title=dayReflectionTypes[reflection.kind];
  return head(title,'Kies wat je op deze dag hebt gemerkt.')+`
    <form class="card" id="day-reflection">
      <label class="field">Datum<input name="reflection-date" type="date" required max="${today()}" value="${reflection.date}"></label>
      <fieldset><legend>Wat merk je?</legend><div class="row">
      ${daySignals.map((label,i)=>`<label class="tag"><input name="day-signal" type="checkbox" value="${i}"${checked(entry?.signals.includes(i))}> ${label}</label>`).join('')}
      </div></fieldset>
      <label class="field">Hoe verliep het?${reflection.kind==='work'?'<small>Denk aan de uren nadat je stopte met werken.</small>':''}
        <select name="day-trajectory">${optionList(dayTrajectories,entry?.trajectory,'Kies eventueel wat past')}</select></label>
      <label class="field">${reflection.kind==='recovery'?'Wat gaf ruimte of kostte energie?':'Wat merkte je na het werk?'}
        <small>Optioneel. Je aantekening blijft op dit toestel.</small><textarea name="day-note" maxlength="400">${esc(entry?.note)}</textarea></label>
      <div class="row"><button class="primary">Dag opslaan</button>
        <button type="button" data-action="close-reflection">Terug</button>
        ${entry?'<button type="button" class="danger" data-action="delete-reflection">Deze dagregistratie wissen</button>':''}</div>
    </form>`;
}
function dayReflections(work){
  return `<section class="card"><h2>Dagregistraties</h2>
  <div class="row"><button class="primary" data-action="open-reflection" data-kind="work">Na mijn werkdag</button>
    <button data-action="open-reflection" data-kind="recovery">Op mijn hersteldag</button></div>
  ${work.reflections.length?`<details class="section-space"><summary>Eerdere dagregistraties (${work.reflections.length})</summary>
     <ul class="routine">${work.reflections.map(item=>`<li><div><strong>${dayReflectionTypes[item.kind]}</strong><br><small>${item.date}</small>
       ${item.signals.length?`<p>${item.signals.map(i=>daySignals[i]).join(' · ')}</p>`:''}</div>
       <button data-action="open-reflection" data-kind="${item.kind}" data-date="${item.date}">Bekijken</button></li>`).join('')}</ul></details>`:''}</section>`;
}
function renderWork(){
  const work=cleanWork(state.work);
  const {blocks,plan}=work;
  if(reflection)return renderReflection(work);
  const block=blocks.find(b=>b.id===workId);
  const reference=block?workReference(block.levels):null;
  const phaseField=i=>`<label class="field">${phases[i]}<select name="phase-${i}">${optionList(levels,block?.levels[i])}</select></label>`;
  if(workFollowup&&block)return head('De volgende ochtend')+`
    <section class="card"><p class="muted">Werkblok van ${block.date}${block.adjustment===null?'':' · '+adjustments[block.adjustment]}</p>
    ${reference?`<p>Eerder ingevuld (${reference.label}): <strong>${levels[reference.level]}</strong></p>`:''}
    <form id="morning-form"><label class="field">Hoe haalbaar voelt belasting nu?<select name="level" required>${optionList(levels,block.levels[3],'Kies hoe het nu voelt')}</select></label>
    <div class="row"><button class="primary">Ochtendcheck opslaan</button><button type="button" data-action="cancel-work-follow-up">Terug</button></div></form></section>`;
  const helped=adjustments.map((_,i)=>i).filter(i=>blocks.some(b=>b.adjustment===i&&b.outcome===0));
  const preview=helped.filter(i=>sharedAdjustments.includes(i));
  return head('Werkdag en herstel','Kijk wat haalbaar was en welke aanpassing hielp.')+`
  <p class="muted">Je dagregistraties en werkblokken blijven op dit toestel.</p>
  ${dayReflections(work)}
  <section class="card"><div class="row spread"><h2>Werkblokken</h2><button class="primary" data-action="new-block">Werkblok achteraf invullen</button></div>
  ${blocks.length?`<label class="field">Eerder werkblok<select id="work-block"><option value="">Kies een werkblok</option>
    ${blocks.map((b,i)=>`<option value="${b.id}"${selected(b.id,workId)}>Werkblok ${blocks.length-i} · ${b.date}</option>`).join('')}</select></label>`:'<p class="muted">Vul na je werk in hoe het ging, als je daar ruimte voor hebt.</p>'}
  ${block||workId==='new'?`<form id="work-form">
    <label class="field">Hoe ging het na je werkblok?<select name="phase-2">${optionList(levels,block?.levels[2],'Kies hoe het ging')}</select></label>
    <details${block&&(block.adjustment!==null||block.levels[0]!==null||block.levels[1]!==null||block.levels[3]!==null)?' open':''}>
    <summary>Datum, aanpassing of extra meting toevoegen</summary>
    <label class="field">Startdatum<input name="date" type="date" required value="${block?.date??today()}"></label>
    <label class="field">Wat paste je aan?<select name="adjustment">${optionList(adjustments,block?.adjustment,'Geen aanpassing ingevuld')}</select></label>
    <label class="field">Wat was het effect van de aanpassing?<select name="outcome">${optionList(outcomes,block?.outcome)}</select></label>
    <div class="work-moments">${[1,3,0].map(phaseField).join('')}</div>
    </details>
    ${block?workComparison(block):''}
    <button class="primary">Werkblok opslaan</button>
    ${block?'<button type="button" class="danger" data-action="delete-block">Werkblok wissen</button>':''}</form>`:''}</section>
  <section class="card"><h2>Mijn als-dan-plan</h2><form id="work-plan">
  <label class="field">Als ik dit vroege signaal merk<select name="cue" required>${optionList(cues,plan?.cue,'Kies een signaal')}</select></label>
  <label class="field">Dan probeer ik<select name="adjustment" required>${optionList(adjustments,plan?.adjustment,'Kies een aanpassing')}</select></label>
  <button>Plan opslaan</button>${plan?'<button type="button" data-action="delete-plan">Plan wissen</button>':''}</form></section>
  <section class="card"><h2>Werkoverzicht om zelf te delen</h2><p>Vink aan welke praktische aanpassingen je wilt meenemen.</p>
  ${helped.length?`<div class="row">${helped.map(i=>`<label class="tag"><input type="checkbox" data-share-adjustment="${i}"${checked(preview.includes(i))}> ${adjustments[i]}</label>`).join('')}</div>`:'<p class="muted">Zodra je een aanpassing als ‘Hielp’ hebt gemarkeerd, kun je die hier kiezen.</p>'}
  ${preview.length?`<div class="work-preview"><h3>Voorbeeld van het bestand</h3><p>Aanpassingen die mij hielpen bij het werk</p>
  <ul>${preview.map(i=>`<li>${adjustments[i]}</li>`).join('')}</ul></div><button data-action="export-work">Voorbeeld downloaden</button>`:''}</section>`;
}
function saveWork(work,message){
  state.work=cleanWork(work);
  persist();
  render();
  inform(message);
}
function getPassword(creating=false){
  return new Promise(resolve=>{
    const dialog=document.querySelector('#backup-dialog');
    const form=dialog.querySelector('form');
    form.reset();
    dialog.querySelector('h2').textContent=creating?'Back-up versleutelen':'Back-up openen';
    dialog.querySelector('.backup-password-help').textContent=creating?'Kies een wachtwoordzin van minstens 12 tekens en bewaar die apart.':'Voer de wachtwoordzin in waarmee je dit bestand hebt beveiligd.';
    const password=form.elements.password;
    password.minLength=creating?12:0;
    password.autocomplete=creating?'new-password':'current-password';
    const confirmField=form.elements.confirmPassword;
    confirmField.closest('label').hidden=!creating;
    confirmField.disabled=!creating;
    confirmField.required=creating;
    confirmField.setCustomValidity('');
    dialog.returnValue='';
    confirmField.oninput=()=>confirmField.setCustomValidity('');
    password.oninput=()=>confirmField.setCustomValidity('');
    form.onsubmit=event=>{
      if(event.submitter?.value==='confirm'&&creating&&password.value!==confirmField.value){
        event.preventDefault();
        confirmField.setCustomValidity('De wachtwoordzinnen komen niet overeen.');
        confirmField.reportValidity();
      }
    };
    dialog.addEventListener('close',()=>{
      const value=dialog.returnValue==='confirm'?password.value:null;
      form.reset();
      resolve(value);
    },{once:true});
    dialog.showModal();
  });
}
async function activateAccount(){
  if(session)return true;
  const code=prompt('Voer je eenmalige activatiecode in.');
  if(!code?.trim())return false;
  await connect(code.trim());
  return true;
}
function renderSettings(){
  const prefs=settings();
  return head('Instellingen','Stel Mijn Herstel in op jouw dag.')+`
  <section class="card"><h2>Weergave en advies</h2><label class="field">Thema<select id="theme"><option value="auto"${selected(prefs.theme,'auto')}>Volg toestel</option><option value="light"${selected(prefs.theme,'light')}>Licht</option><option value="dark"${selected(prefs.theme,'dark')}>Donker</option></select></label>
  <label class="field">Voorkeur bij gelijke kleuren<select id="rule"><option value="max"${selected(prefs.rule,'max')}>Geen voorkeur</option>${domains.map((name,i)=>`<option value="${i}"${selected(prefs.rule,String(i))}>${name} eerst</option>`).join('')}</select></label>
  <p class="muted">De zwaarste kleur bepaalt het totaalbeeld. Bij gelijke kleuren kun je kiezen welk gebied als eerste ondersteuning krijgt.</p>
  <details><summary>Stoplichtsignalen aanpassen</summary><form id="signals-form">${domains.map((domain,i)=>`<fieldset><legend>${domain}</legend>${colors.map((color,j)=>`<label class="field">${color}<textarea name="sign-${i}-${j}" maxlength="1200">${esc(prefs.signs[i][j])}</textarea></label>`).join('')}</fieldset>`).join('')}<button>Signalen opslaan</button></form></details></section>
  <section class="card"><h2>Weekindeling</h2><div class="row">${[1,2,3,4,5,6,0].map(i=>`<label class="tag"><input type="checkbox" data-work="${i}"${checked(prefs.work.includes(i))}> ${days[i]}</label>`).join('')}</div>
  <label class="tag section-space"><input id="recover" type="checkbox"${checked(prefs.recover)}> Vrije dag direct na werk als hersteldag</label></section>
  ${notificationSettings(prefs)}
  <section class="card"><h2>Gegevens en privacy</h2><p>Checks, metingen en weekinstellingen blijven op dit toestel totdat je synchronisatie inschakelt. Notities, aangepaste signalen en de privéwerkdag blijven lokaal. Deel geen namen of andere herkenbare gegevens.</p>
  <p class="muted">Supabase gebruikt een willekeurige gebruikers-ID en verwerkt technische gegevens zoals IP-adres, verzoeklogboeken en sessietokens. Bij meldingen worden ook een pushadres, tijdzone en schema verwerkt. Deze gegevens zijn gepseudonimiseerd.</p>
  <div class="row"><button data-action="sync">${logbookSyncEnabled()?'Nu synchroniseren':'Synchronisatie inschakelen'}</button>${logbookSyncEnabled()?'<button data-action="pause-sync">Synchronisatie stoppen</button>':''}<button data-action="backup">Versleutelde back-up</button><button data-action="import">Back-up terugzetten</button><input id="backup-file" type="file" accept=".json,application/json" hidden></div>
  <p class="muted section-space">Je versleutelde back-up bevat ook notities, werkblokken en dagregistraties. Bewaar de wachtwoordzin apart. Bestaande JSON-back-ups kun je nog terugzetten.</p>
  <details><summary>Gegevens wissen</summary>
  <p class="muted">Gebruik Registraties wissen om opnieuw te beginnen. Dit wist alle checks, notities, herstelmomenten, werkblokken en dagregistraties. Je instellingen, als-dan-plan en meldingen blijven bewaard.</p>
  <div class="row"><button class="danger" data-action="clear-registrations">Registraties wissen</button>
  <button class="danger" data-action="delete">Mijn gegevens wissen</button></div></details></section>
  <section class="card"><h2>Over Mijn Herstel</h2><p>Een hulpmiddel om signalen te herkennen. Bespreek aanhoudende, verergerende of nieuwe klachten met je huisarts of behandelaar.</p>
  ${installPrompt?'<button data-action="install">App installeren</button>':'<p class="muted">Open de app in Chrome op Android. Kies in het menu ‘App installeren’ of ‘Toevoegen aan startscherm’.</p>'}</section>`;
}
function render(){
  const old=main.querySelectorAll('details[open][data-sign]');
  const openSigns=[...old].map(item=>item.dataset.sign);
  const focused=document.activeElement;
  const focusAction=focused?.dataset.action;
  const focusDomain=focused?.dataset.domain;
  const focusColor=focused?.dataset.color;
  const prefs=settings();
  if(prefs.theme==='auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=prefs.theme;
  const views={vandaag:renderToday,herstel:renderLibrary,inzicht:renderInsights,instellingen:renderSettings,werkdag:renderWork};
  route=Object.hasOwn(views,location.hash.slice(1))?location.hash.slice(1):'vandaag';
  main.innerHTML=views[route]();
  if(route==='inzicht')sizeInsightBars(main);
  for(const link of document.querySelectorAll('nav a')){
    if(link.hash==='#'+route)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  for(const detail of main.querySelectorAll('[data-sign]')) if(openSigns.includes(detail.dataset.sign)) detail.open=true;
  if(focusAction==='check'||focusAction==='after-color') main.querySelector(`[data-action="${focusAction}"][data-domain="${focusDomain}"][data-color="${focusColor}"]`)?.focus({preventScroll:true});
  if(activity?.phase==='running')tick();
  updateStatus();
}
function navigate(page){
  if(location.hash==='#'+page){render();main.scrollTo(0,0);main.focus({preventScroll:true});}
  else location.hash=page;
}
function tick(){
  if(activity?.phase!=='running')return;
  const left=Math.max(0,Math.ceil((activity.ends-Date.now())/1000));
  const clock=document.querySelector('#clock');
  if(clock)clock.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
  const breath=document.querySelector('#breath');
  if(breath){
    const cycle=((Date.now()-activity.starts)%8000)/1000;
    breath.textContent=cycle<3?'In':'Uit';
    breath.style.setProperty('--breath',String(1+(cycle<3?cycle/3:(8-cycle)/5)*.24));
  }
  if(left===0)finish(false);
}
function finish(stopped){
  if(activity?.phase!=='running')return;
  activity.seconds=Math.max(0,Math.round((Math.min(activity.ends,Date.now())-activity.starts)/1000));
  activity.stopped=stopped&&Date.now()<activity.ends;
  activity.after=activity.before;
  activity.phase='after';
  if(route==='herstel')render();
  else inform('Je herstelmoment is afgerond.');
}
setInterval(tick,250);
setInterval(()=>{if(state.pending.length&&!document.hidden)synchronize();},60000);
function download(name,type,content){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const csvCell=value=>'"'+(/^\s*[=+\-@\t\r\n]/.test(String(value))?"'":'')+String(value).replaceAll('"','""')+'"';
function exportReport(format){
  const from=document.querySelector('#from').value;
  const until=document.querySelector('#until').value;
  if(!from||!until||from>until){inform('Kies een geldige periode.');return;}
  const rows=state.entries.filter(entry=>{
    const day=fmt(dateOf(entry));
    return day>=from&&day<=until&&document.querySelector('#include-'+entry.kind)?.checked;
  }).map(entry=>document.querySelector('#include-notes').checked?entry:{...entry,payload:{...entry.payload,note:''}});
  if(format==='csv'){
    const header=['Datum en tijd','Type',...domains,'Omstandigheden','Notitie','Oefening','Seconden','Spanning vóór','Spanning na','Voortijdig gestopt','Soort dag',...domains.map(d=>d+' vóór'),...domains.map(d=>d+' na')];
    const records=rows.map(({kind,payload:p,created_at})=>kind==='check'
      ?[created_at,'Check',...p.values.map(c=>colors[c]),p.contexts.join(' | '),p.note??'','','','','','',dayTypes[p.day]??'']
      :[created_at,'Herstel','','','','','',p.title,p.seconds,p.before,p.after,p.stopped?'Ja':'Nee',dayTypes[p.day]??'',...(p.startColors??[null,null,null]).map(c=>colors[c]??''),...p.values.map(c=>colors[c]??'')]);
    download('mijn-herstel.csv','text/csv;charset=utf-8','\ufeff'+[header,...records].map(row=>header.map((_,i)=>csvCell(row[i]??'')).join(';')).join('\r\n'));
    return;
  }
  main.querySelector('.print-only')?.remove();
  const print=document.createElement('article');
  print.className='print-only';
  print.innerHTML=`<h1>Mijn Herstel</h1><p>${esc(from)} tot en met ${esc(until)}</p>${findings(rows)}<h2>Registraties</h2>${table(detailHeaders,detailRows(rows))}`;
  main.append(print);
  sizeInsightBars(print);
  window.print();
}
function pushKey(){
  return Uint8Array.from(atob(vapid.replaceAll('-','+').replaceAll('_','/')),char=>char.charCodeAt(0));
}
async function setPush(patch,enable=false){
  if(!vapid||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw new Error('Deze browser ondersteunt de meldingen niet.');
  const prefs=settings();
  const next={...prefs.reminders,...patch};
  if(!navigator.onLine)throw new Error('Maak verbinding om het meldingsschema te wijzigen.');
  if(!session)throw new Error('Schakel eerst synchronisatie in bij Gegevens en privacy.');
  if(enable&&await Notification.requestPermission()!=='granted') throw new Error('Meldingen zijn niet toegestaan in je browser.');
  const worker=await navigator.serviceWorker.ready;
  let sub=await worker.pushManager.getSubscription();
  if(next.enabled){
    if(!sub){
      try {sub=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey()});}
      catch {throw new Error('Je browser kon het pushabonnement niet aanmaken. Controleer of meldingen voor deze site zijn toegestaan.');}
    }
    const recent=new Date();
    recent.setDate(recent.getDate()-1);
    const cutoff=fmt(recent);
    const overrides=Object.fromEntries(Object.entries(prefs.overrides).filter(([date])=>date>=cutoff));
    const schedule={...next,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,workdays:prefs.work,recover:prefs.recover,overrides};
    await api('/rest/v1/herstel_push?on_conflict=user_id,endpoint',{
      method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{endpoint:sub.endpoint,subscription:sub.toJSON(),schedule}
    });
  }else if(sub){
    await api('/rest/v1/herstel_push?endpoint=eq.'+encodeURIComponent(sub.endpoint),{method:'DELETE'});
    await sub.unsubscribe();
  }
  state.settings.reminders=next;
  if(Object.hasOwn(patch,'start'))delete state.settings.reminderDraft;
  persist();
  reminderDirty=false;
  localStorage.removeItem(scheduleKey);
  render();
}
function reminderRefresh(){
  if(!settings().reminders.enabled)return;
  reminderDirty=true;
  localStorage.setItem(scheduleKey,'1');
  setPush({}).catch(()=>inform('Meldingsschema nog niet bijgewerkt. Dit wordt opnieuw geprobeerd bij verbinding.'));
}
function validateBackup(data){
  if(data?.version!==1||!Array.isArray(data.entries)||data.entries.length>30000)throw new Error('Dit is geen geldige Mijn Herstel-back-up.');
  const values=(list,partial=false)=>Array.isArray(list)&&list.length===3&&list.every(v=>partial&&v===null||Number.isInteger(v)&&v>=0&&v<=2);
  for(const entry of data.entries){
    const p=entry?.payload;
    const validBase=typeof entry?.id==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(entry.id)&&typeof entry.created_at==='string'&&Number.isFinite(Date.parse(entry.created_at))&&p&&Object.getPrototypeOf(p)===Object.prototype;
    if(!validBase)throw new Error('De back-up bevat een ongeldige registratie.');
    if(entry.kind==='check'&&values(p.values,true)&&p.values.some(v=>v!==null)&&Array.isArray(p.contexts)&&p.contexts.every(c=>contexts.includes(c))&&(p.note===undefined||typeof p.note==='string'&&p.note.length<=400)&&Number.isInteger(p.day)&&dayTypes[p.day])continue;
    if(entry.kind==='exercise'&&exercises.some(e=>e[0]===p.exercise&&e[1]===p.title)&&[p.before,p.after].every(n=>Number.isInteger(n)&&n>=0&&n<=10)&&Number.isInteger(p.seconds)&&p.seconds>=0&&p.seconds<=7200&&typeof p.stopped==='boolean'&&values(p.values,true)&&(!p.startColors||values(p.startColors,true)))continue;
    if(entry.kind==='preferences'&&['max','0','1','2'].includes(p.rule)&&Array.isArray(p.work)&&p.work.every(d=>Number.isInteger(d)&&days[d])&&typeof p.recover==='boolean'&&p.overrides&&Object.entries(p.overrides).every(([d,v])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isInteger(v)&&dayTypes[v]))continue;
    throw new Error('De back-up bevat een ongeldige registratie.');
  }
  return data.entries.map(({id,created_at,kind,payload:p})=>{
    const fields={check:['values','contexts','note','day'],exercise:['exercise','title','seconds','before','after','values','startColors','stopped','day'],preferences:['rule','work','recover','overrides']}[kind];
    return {id,created_at:new Date(created_at).toISOString(),kind,payload:Object.fromEntries(fields.filter(field=>Object.hasOwn(p,field)).map(field=>[field,p[field]]))};
  });
}
const actions={
  'start-check'(){draft.domain=0;updateCheck('questions');},
  'manual-check'(){draft=newDraft();updateCheck('manual');},
  'back-check'(){
    if(draft.stage==='review'){draft.domain=domains.length-1;updateCheck('questions');}
    else if(draft.stage==='questions'&&draft.domain>0){draft.domain--;updateCheck('questions');}
    else updateCheck('home');
  },
  'next-check'(){finishDomain();},
  'skip-domain'(){finishDomain(true);},
  check(button){draft.values[button.dataset.domain]=Number(button.dataset.color);render();},
  'after-color'(button){activity.values[button.dataset.domain]=Number(button.dataset.color);render();},
  'save-check'(){
    if(draft.values.every(value=>value===null))return;
    add('check',{values:[...draft.values],contexts:[...draft.contexts],note:draft.note.trim(),day:dayType()});
    draft=newDraft();
    render();main.scrollTo(0,0);synchronize();inform('Check opgeslagen.');
  },
  exercise(button){
    if(activity){navigate('herstel');inform('Er staat al een herstelmoment open.');return;}
    const exercise=exercises.find(e=>e[0]===button.dataset.id);
    activity={exercise,phase:'ready',minutes:exercise[3],before:5,after:5,values:[null,null,null],startColors:lastCheck()?.payload.values??null,day:dayType()};
    navigate('herstel');
  },
  duration(button){activity.minutes=Number(button.dataset.min);document.querySelector('#duration').value=activity.minutes;},
  start(){
    const input=document.querySelector('#duration');
    if(!input.reportValidity()||!input.value)return;
    activity.minutes=Number(input.value);
    activity.starts=Date.now();
    activity.ends=activity.starts+activity.minutes*60000;
    activity.phase='running';
    render();
  },
  stop(){finish(true);},
  'close-activity'(){activity=null;render();},
  'save-activity'(button){
    const {exercise,seconds,before,after,values,startColors,stopped,day}=activity;
    add('exercise',{exercise:exercise[0],title:exercise[1],seconds,before,after,values,startColors,stopped,day});
    activity=null;
    if(button.dataset.recheck){
      draft=newDraft();
      draft.stage='questions';
      navigate('vandaag');
    }else render();
    synchronize();inform('Herstelmoment opgeslagen.');
  },
  range(button){range=button.dataset.id;render();},
  pdf(){exportReport('pdf');},
  csv(){exportReport('csv');},
  async 'activate-reminders'(){
    if(!await activateAccount())return;
    render();
    inform('Toegang actief. Kies Meldingen inschakelen om het schema te activeren.');
  },
  async sync(){
    if(!logbookSyncEnabled()){
      if(!confirm('Synchronisatie inschakelen? Opgeslagen checks en herstelmetingen worden naar jouw persoonlijke ruimte in Supabase gekopieerd. Notities en werkdag- en herstelgegevens blijven lokaal.'))return;
      if(!await activateAccount())return;
      setLogbookSync(true);
    }
    const result=await synchronize();
    render();
    inform(result?'Gegevens gesynchroniseerd.':'Synchronisatie wordt hervat zodra er verbinding is.');
  },
  'pause-sync'(){
    setLogbookSync(false);
    render();
    inform('Synchronisatie gestopt. Gegevens die al online staan blijven daar bewaard.');
  },
  async backup(){
    const password=await getPassword(true);
    if(password===null)return;
    const data={version:1,entries:state.entries,local:{signs:settings().signs,theme:settings().theme,work:cleanWork(state.work)}};
    const encrypted=await encryptBackup(data,password);
    download('mijn-herstel-backup.versleuteld.json','application/json',JSON.stringify(encrypted));
  },
  'open-work'(){workFollowup=false;reflection=null;navigate('werkdag');},
  'open-reflection'(button){
    workFollowup=false;
    reflection={kind:button.dataset.kind,date:button.dataset.date??today()};
    navigate('werkdag');
  },
  'close-reflection'(){reflection=null;navigate('werkdag');},
  'delete-reflection'(){
    if(!confirm('Deze dagregistratie definitief wissen?'))return;
    const work=cleanWork(state.work);
    work.reflections=work.reflections.filter(entry=>reflectionKey(entry)!==reflectionKey(reflection));
    reflection=null;
    saveWork(work,'Dagregistratie gewist.');
    main.scrollTo(0,0);
  },
  'follow-up-work'(button){
    reflection=null;
    workId=button.dataset.id;
    workFollowup=true;
    navigate('werkdag');
  },
  'cancel-work-follow-up'(){workFollowup=false;navigate('vandaag');},
  'new-block'(){workId='new';render();main.querySelector('#work-form select')?.focus();},
  'delete-block'(){
    if(!confirm('Dit werkblok definitief wissen?'))return;
    const work=cleanWork(state.work);
    work.blocks=work.blocks.filter(b=>b.id!==workId);
    workId=null;
    saveWork(work,'Werkblok gewist.');
  },
  'delete-plan'(){
    const work=cleanWork(state.work);
    work.plan=null;
    saveWork(work,'Als-dan-plan gewist.');
  },
  'export-work'(){
    const helped=new Set(cleanWork(state.work).blocks.filter(b=>b.outcome===0).map(b=>b.adjustment));
    const selected=sharedAdjustments.filter(i=>helped.has(i));
    if(!selected.length)return;
    download('werkoverzicht.txt','text/plain;charset=utf-8','Aanpassingen die mij hielpen bij het werk\n\n'+selected.map(i=>'- '+adjustments[i]).join('\n')+'\n');
  },
  import(){document.querySelector('#backup-file').click();},
  async 'clear-registrations'(){
    if(session&&!navigator.onLine)throw new Error('Maak verbinding om ook eerder gesynchroniseerde registraties te wissen.');
    if(!confirm('Alle checks, notities, herstelmomenten, werkblokken en dagregistraties definitief wissen? Eerder gesynchroniseerde registraties worden ook uit de gekoppelde opslag gewist. Je instellingen en meldingen blijven bewaard.'))return;
    await clearRegistrations();
    draft=newDraft();
    activity=null;
    workId=null;
    workFollowup=false;
    reflection=null;
    sharedAdjustments=[];
    render();
    inform('Registraties gewist. Je instellingen en meldingen zijn bewaard.');
  },
  async delete(){
    if(!confirm('Alle registraties en instellingen definitief wissen op dit toestel en in de gekoppelde cloudopslag?'))return;
    if(session&&!navigator.onLine)throw new Error('Maak eerst verbinding om ook de cloudgegevens te wissen.');
    await clearAll();
    const worker=await navigator.serviceWorker.getRegistration();
    await (await worker?.pushManager.getSubscription())?.unsubscribe().catch(()=>{});
    localStorage.removeItem(scheduleKey);
    reminderDirty=false;
    draft=newDraft();
    workId=null;workFollowup=false;reflection=null;sharedAdjustments=[];
    activity=null;render();inform('Gegevens gewist.');
  },
  async install(){await installPrompt?.prompt();installPrompt=null;render();},
  async 'push-off'(){await setPush({enabled:false,pausedUntil:0});inform('Meldingen uitgeschakeld.');},
  async snooze(){await setPush({pausedUntil:Date.now()+30*60000});inform('30 minuten uitgesteld.');},
  async pause(){const tomorrow=new Date();tomorrow.setHours(24,0,0,0);await setPush({pausedUntil:+tomorrow});inform('Gepauzeerd tot morgen.');},
  async resume(){await setPush({pausedUntil:0});inform('Meldingen hervat.');},
  async 'push-test'(){
    const worker=await navigator.serviceWorker.ready;
    const sub=await worker.pushManager.getSubscription();
    if(!sub)throw new Error('Schakel meldingen opnieuw in.');
    await api('/functions/v1/herstel-push',{method:'POST',body:{endpoint:sub.endpoint}});
    inform('Testmelding verzonden.');
  }
};
main.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-action]');
  if(!button||busy)return;
  busy=true;
  try {await actions[button.dataset.action](button);}
  catch(error){inform(error.message||'Dat is niet gelukt.');}
  finally{busy=false;}
});
main.addEventListener('toggle',event=>{
  if(event.target.id==='context')draft.expanded=event.target.open;
  if(event.target.id==='after-colors'&&activity)activity.expanded=event.target.open;
},true);
main.addEventListener('input',event=>{
  const input=event.target;
  if(input.id==='note')draft.note=input.value;
  if(activity&&['before','after'].includes(input.id)){
    activity[input.id]=Number(input.value);
    document.querySelector('#'+input.id+'-value').textContent=input.value;
  }
});
main.addEventListener('change',async event=>{
  const input=event.target;
  try{
    if(input.dataset.answerDomain!==undefined){
      const index=Number(input.dataset.answerDomain);
      const question=Number(input.dataset.question);
      if(question===3)draft.followUp[index]=Number(input.value);
      else{
        draft.answers[index][question]=Number(input.value);
        draft.followUp[index]=null;
      }
      render();
      main.querySelector(`[name="${input.name}"][value="${input.value}"]`)?.focus({preventScroll:true});
    }
    if(input.dataset.context!==undefined)draft.contexts=contexts.filter((_,i)=>main.querySelector('[data-context="'+i+'"]').checked);
    if(input.id==='theme'){state.settings.theme=input.value;persist();render();}
    if(input.id==='rule')storeSettings({rule:input.value});
    if(input.id==='recover'){storeSettings({recover:input.checked});reminderRefresh();}
    if(input.dataset.work!==undefined){
      storeSettings({work:[...main.querySelectorAll('[data-work]:checked')].map(item=>Number(item.dataset.work))});
      reminderRefresh();
    }
    if(input.id==='day-kind'){
      storeSettings({overrides:{...settings().overrides,[today()]:Number(input.value)}});
      reminderRefresh();
    }
    if(input.id==='work-block'){workId=input.value;render();}
    if(input.name==='reflection-date'&&input.validity.valid&&reflection.date!==input.value){
      reflection.date=input.value;
      render();
      main.querySelector('[name="reflection-date"]')?.focus({preventScroll:true});
    }
    if(input.dataset.shareAdjustment!==undefined){
      sharedAdjustments=[...main.querySelectorAll('[data-share-adjustment]:checked')].map(control=>Number(control.dataset.shareAdjustment));
      render();
      main.querySelector(`[data-share-adjustment="${input.dataset.shareAdjustment}"]`)?.focus({preventScroll:true});
    }
    if(input.id==='backup-file'&&input.files[0]){
      const file=input.files[0];
      if(file.size>15*1024*1024)throw new Error('Dit back-upbestand is te groot.');
      let data=JSON.parse(await file.text());
      if(isEncryptedBackup(data)){
        const password=await getPassword();
        if(password===null){input.value='';return;}
        data=await decryptBackup(data,password);
      }
      const rows=validateBackup(data);
      if(!confirm('Registraties uit de back-up toevoegen op dit toestel? Bestaande registraties blijven behouden.'))return;
      restoreEntries(rows);
      if(data.local?.work){
        const current=cleanWork(state.work);
        const incoming=cleanWork(data.local.work);
        const known=new Set(current.blocks.map(b=>b.id));
        const knownReflections=new Set(current.reflections.map(reflectionKey));
        state.work=cleanWork({blocks:[...current.blocks,...incoming.blocks.filter(b=>!known.has(b.id))],plan:current.plan??incoming.plan,
          reflections:[...current.reflections,...incoming.reflections.filter(item=>!knownReflections.has(reflectionKey(item)))]});
      }
      if(['auto','light','dark'].includes(data.local?.theme))state.settings.theme=data.local.theme;
      if(Array.isArray(data.local?.signs)&&data.local.signs.length===3&&data.local.signs.every(group=>Array.isArray(group)&&group.length===3&&group.every(s=>typeof s==='string'&&s.length<=1200)))state.settings.signs=data.local.signs;
      persist();render();synchronize();inform('Back-up toegevoegd.');
    }
  }catch(error){if(input.id==='backup-file')input.value='';inform(error.message);}
});
main.addEventListener('submit',async event=>{
  event.preventDefault();
  try{
    const form=new FormData(event.target);
    if(event.target.id==='day-reflection'&&reflection){
      const work=cleanWork(state.work);
      const entry={kind:reflection.kind,date:form.get('reflection-date'),signals:form.getAll('day-signal').map(Number),
        trajectory:form.get('day-trajectory')===''?null:Number(form.get('day-trajectory')),note:String(form.get('day-note')).trim()};
      const key=reflectionKey(entry);
      const replacement=work.reflections.findIndex(item=>reflectionKey(item)===key);
      if(replacement<0&&work.reflections.length>=5000)throw new Error('Wis een oudere dagregistratie om verder te gaan.');
      const [valid]=cleanWork({blocks:[],reflections:[entry]}).reflections;
      if(!valid)throw new Error('Kies wat je merkt of voeg een aantekening toe.');
      if(replacement<0)work.reflections.unshift(valid);
      else work.reflections[replacement]=valid;
      reflection=null;
      saveWork(work,'Dag op dit toestel opgeslagen.');
      main.scrollTo(0,0);
    }
    if(event.target.id==='morning-form'){
      const work=cleanWork(state.work);
      const block=work.blocks.find(item=>item.id===workId);
      const value=form.get('level');
      if(!block||!['0','1','2'].includes(value))return;
      block.levels[3]=Number(value);
      workFollowup=false;
      saveWork(work,'Ochtendcheck op dit toestel opgeslagen.');
      main.scrollTo(0,0);
    }
    if(event.target.id==='work-form'){
      const work=cleanWork(state.work);
      const readChoice=name=>form.get(name)===''?null:Number(form.get(name));
      const block={id:workId==='new'?crypto.randomUUID():workId,date:form.get('date'),
        adjustment:readChoice('adjustment'),outcome:readChoice('outcome'),levels:phases.map((_,i)=>readChoice('phase-'+i))};
      if(block.adjustment===null&&block.outcome!==null)throw new Error('Kies ook welke aanpassing je hebt geprobeerd.');
      if(block.adjustment===null&&block.levels.every(level=>level===null))throw new Error('Kies hoe het ging of voeg een aanpassing toe.');
      if(work.blocks.length>=5000&&workId==='new')throw new Error('Wis een ouder werkblok voordat je een nieuw blok toevoegt.');
      workId=block.id;
      const index=work.blocks.findIndex(b=>b.id===block.id);
      if(index===-1)work.blocks.unshift(block);
      else work.blocks[index]=block;
      saveWork(work,'Werkblok op dit toestel opgeslagen.');
    }
    if(event.target.id==='work-plan'){
      const work=cleanWork(state.work);
      work.plan={cue:Number(form.get('cue')),adjustment:Number(form.get('adjustment'))};
      saveWork(work,'Als-dan-plan op dit toestel opgeslagen.');
    }
    if(event.target.id==='signals-form'){
      state.settings.signs=domains.map((_,i)=>colors.map((_,j)=>String(form.get(`sign-${i}-${j}`))));
      persist();render();inform('Signalen opgeslagen.');
    }
    if(event.target.id==='reminder-form'&&!busy){
      busy=true;
      try{
        const start=form.get('start');
        const end=form.get('end');
        if(start>=end)throw new Error('Kies een eindtijd na de begintijd.');
        const patch={start,end,interval:Number(form.get('interval')),work:form.has('work'),free:form.has('free'),recovery:form.has('recovery'),daily:form.has('daily')};
        if(!patch.work&&!patch.free&&!patch.recovery)throw new Error('Kies minstens één soort dag voor je herinneringen.');
        state.settings.reminderDraft=patch;
        persist();
        if(!session||!vapid||!('PushManager' in window)||!('Notification' in window)||Notification.permission==='denied'||!navigator.onLine){
          render();
          inform('Schema op dit toestel opgeslagen. De meldingsstatus is niet gewijzigd.');
          return;
        }
        await setPush({...patch,enabled:true},!settings().reminders.enabled);
        inform('Meldingsschema opgeslagen.');
      }finally{busy=false;}
    }
  }catch(error){inform(error.message);}
});
window.addEventListener('hashchange',()=>{render();main.scrollTo(0,0);main.focus({preventScroll:true});});
window.addEventListener('online',()=>{
  synchronize();
  if(reminderDirty||localStorage.getItem(scheduleKey))reminderRefresh();
});
window.addEventListener('offline',updateStatus);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;if(route==='instellingen')render();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();synchronize();}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>inform('Offline openen kon niet worden ingesteld.'));
render();
synchronize().then(result=>{if(result&&!main.contains(document.activeElement))render();});
