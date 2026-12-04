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

export function cleanWork(work){
  if(!work||!Array.isArray(work.blocks)||work.blocks.length>5000) return {blocks:[],plan:null};
  const validIndex=(v,list)=>Number.isInteger(v)&&v>=0&&v<list.length;
  const blocks=work.blocks.filter(b=>typeof b?.id==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(b.id)&&
    typeof b.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(b.date)&&
    (b.adjustment===null?b.outcome===null:validIndex(b.adjustment,adjustments))&&
    [null,0,1,2].includes(b.outcome)&&Array.isArray(b.levels)&&b.levels.length===phases.length&&b.levels.every(v=>v===null||validIndex(v,levels)))
    .map(({id,date,adjustment,outcome,levels})=>({id,date,adjustment,outcome,levels}));
  const plan=validIndex(work.plan?.cue,cues)&&validIndex(work.plan?.adjustment,adjustments)
    ? {cue:work.plan.cue,adjustment:work.plan.adjustment}:null;
  return {blocks,plan};
}
