export const adjustments=[
  'Kortere werkblokken',
  'Een vooraf geplande pauze',
  'Een rustige werkplek',
  'Zittend werken',
  'Eén taak tegelijk',
  'Een taak uitstellen of overdragen'
];
export const cues=[
  'Mijn spierspanning neemt toe',
  'Concentreren kost meer moeite',
  'Ik raak sneller geïrriteerd',
  'Prikkels komen sterker binnen',
  'Mijn energie zakt weg'
];
export const phases=['Voor het blok','Tijdens het blok','Later die dag','De volgende ochtend'];
export const levels=['Goed haalbaar','Aanpassing nodig','Rust nodig'];
export const outcomes=['Hielp','Hielp deels','Hielp niet'];

export const dayReflectionTypes={work:'Na mijn werkdag',recovery:'Op mijn hersteldag'};
export const daySignals=['Vermoeidheid','Hoofdpijn','Gewrichtspijn','Spierpijn','Spierspanning','Onrust','Overprikkeling','Moeite met concentreren','Meer rust','Meer energie','Iets anders','Weinig of geen klachten'];
export const dayTrajectories=['Het ging gaandeweg beter','Het bleef ongeveer gelijk','Het kostte gaandeweg meer moeite','Het wisselde'];
export const reflectionKey=entry=>entry.kind+':'+entry.date;

function cleanReflections(reflections){
  if(!Array.isArray(reflections))return [];
  const unique=new Map();
  for(const entry of reflections.slice(0,5000)){
    if(!entry||!Object.hasOwn(dayReflectionTypes,entry.kind)||typeof entry.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(entry.date))continue;
    const date=new Date(entry.date+'T00:00:00Z');
    if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==entry.date)continue;
    const signalIds=Array.isArray(entry.signals)?daySignals.map((_,i)=>i).filter(i=>entry.signals.includes(i)):[];
    const trajectory=Number.isInteger(entry.trajectory)&&dayTrajectories[entry.trajectory]?entry.trajectory:null;
    const note=typeof entry.note==='string'?entry.note.trim().slice(0,400):'';
    if(signalIds.length||trajectory!==null||note)unique.set(reflectionKey(entry),{kind:entry.kind,date:entry.date,signals:signalIds,trajectory,note});
  }
  return [...unique.values()].sort((a,b)=>b.date.localeCompare(a.date));
}

export function cleanWork(work){
  if(!work||!Array.isArray(work.blocks)||work.blocks.length>5000) return {blocks:[],plan:null,reflections:[]};
  const validIndex=(v,list)=>Number.isInteger(v)&&v>=0&&v<list.length;
  const blocks=work.blocks.filter(b=>typeof b?.id==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(b.id)&&
    typeof b.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(b.date)&&
    (b.adjustment===null?b.outcome===null:validIndex(b.adjustment,adjustments))&&
    [null,0,1,2].includes(b.outcome)&&Array.isArray(b.levels)&&b.levels.length===phases.length&&b.levels.every(v=>v===null||validIndex(v,levels)))
    .map(({id,date,adjustment,outcome,levels})=>({id,date,adjustment,outcome,levels}));
  const plan=validIndex(work.plan?.cue,cues)&&validIndex(work.plan?.adjustment,adjustments)
    ? {cue:work.plan.cue,adjustment:work.plan.adjustment}:null;
  return {blocks,plan,reflections:cleanReflections(work.reflections)};
}
