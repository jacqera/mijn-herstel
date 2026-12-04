const impact = ['Ik kan zo doorgaan', 'Ik moet iets aanpassen', 'Ik heb nu rust nodig'];
const trend = ['Stabiel of minder', 'Loopt langzaam op', 'Loopt snel op'];

export const questions = [
  [
    ['Hoe voel je je lichamelijk op dit moment?', ['Geen extra last', 'Enige extra spanning, pijn of moeheid', 'Veel extra spanning, pijn of moeheid']],
    ['Wat kun je nu lichamelijk aan?', impact],
    ['Hoe verandert dit gevoel op dit moment?', trend]
  ],
  [
    ['Hoe komen prikkels binnen en hoe lukt concentreren?', ['Zoals gewoonlijk', 'Prikkels of concentreren kosten meer moeite', 'Prikkels of concentreren zijn erg belastend']],
    ['Wat kun je nu mentaal aan?', impact],
    ['Hoe verandert de mentale belasting?', trend]
  ],
  [
    ['Hoe voelt je emotionele spanning?', ['Zoals gewoonlijk', 'Ik ben sneller geraakt of geïrriteerd', 'Mijn emoties voelen overweldigend']],
    ['Wat kun je nu emotioneel aan?', impact],
    ['Hoe verandert de emotionele spanning?', trend]
  ]
];
export const clarification = ['Rustiger doorgaan', 'Even pauzeren of aanpassen', 'Nu stoppen en rust nemen'];

const weights = [3,5,2];
const reasons = [
  ['signalen op je gebruikelijke niveau','meer merkbare signalen','sterke signalen'],
  ['doorgaan voelt haalbaar','je hebt een aanpassing nodig','je hebt nu rust nodig'],
  ['de belasting blijft stabiel of zakt','de belasting loopt langzaam op','de belasting loopt snel op']
];

export function needsClarification([signal, effect, direction]) {
  return typeof effect==='number' && (
    effect===0 && (signal===2 || direction===2) ||
    effect===2 && signal===0
  );
}

export function assess(answers, followUp) {
  const [signal, effect, direction] = answers;
  if (typeof effect!=='number' || typeof signal!=='number' && typeof direction!=='number') return null;
  const values = [signal, typeof followUp==='number'?followUp:effect, direction];
  let total=0;
  let completedWeight=0;
  for (const [index,value] of values.entries()) {
    if(typeof value!=='number')continue;
    total+=value*weights[index];
    completedWeight+=weights[index];
  }
  const score=total/completedWeight;
  const color=score>=1.3||followUp===2?2:score>=0.6?1:0;
  return {color,reason:values.flatMap((value,index)=>typeof value==='number'?[reasons[index][value]]:[]).join(' · ')};
}

const recoveryPlans = [
  [
    ['Doseer wat je doet','Kies een klein deel van je activiteit en plan vooraf wanneer je pauzeert.','pace-plan'],
    ['Maak de lichamelijke taak kleiner','Leg materiaal dichterbij, ga zo mogelijk zitten of laat één deel van de taak liggen.','task-dose'],
    ['Stop de inspanning en zoek steun','Ga zo zitten of liggen dat je comfortabel steun hebt. Check daarna opnieuw wat haalbaar voelt.','supported-rest']
  ],[
    ['Kies één taak tegelijk','Rond één klein onderdeel af en bouw een korte pauze in vóór je aandacht afneemt.','pace-plan'],
    ['Verminder één prikkel','Zet bijvoorbeeld achtergrondgeluid uit of sluit de schermen die je nu niet nodig hebt.','mental-reset'],
    ['Leg de mentale taak stil','Bewaar eventueel één trefwoord voor later en geef jezelf een moment zonder taak of gesprek.','mental-stop']
  ],[
    ['Check je ruimte vóór je verdergaat','Kies wat je in een gesprek of activiteit wilt doen en bepaal wanneer je even afstand neemt.','pace-plan'],
    ['Neem afstand voordat de spanning oploopt','Gebruik één korte pauzezin en ga even naar een rustigere plek.','conversation-reset'],
    ['Onderbreek wat je overspoelt','Stel het gesprek of de beslissing uit en zoek zo mogelijk een plek waar je even tot rust kunt komen.','conversation-stop']
  ]
];

export function overall(values, preference='max'){
  const known=values.filter(value=>value!==null);
  const partial=known.length<values.length;
  const highest=known.length?Math.max(...known):null;
  const level=partial&&highest===0?null:highest;
  const priority=level===null?[]:values.flatMap((value,i)=>value===level?[i]:[]);
  const preferred=Number(preference);
  return {level,partial,priority,leading:priority.includes(preferred)?preferred:priority[0]};
}

export function recoveryPlan(domain,level,conditions=[]){
  if(domain===0&&level===1&&conditions.includes('Pijn')){
    return ['Ontlast de pijnlijke houding','Onderbreek de beweging die de pijn versterkt. Kies een andere houding of geef het gebied dat pijn doet steun als dat prettig voelt.','pain-reset'];
  }
  if(domain===1&&level>0&&conditions.includes('Geluid en drukte')){
    return level===2
      ?['Verlaat de drukte als dat kan','Onderbreek wat je doet en ga naar een stillere plek. Geef jezelf een moment zonder gesprek of scherm.','sound-stop']
      :['Schakel één geluidsbron uit','Zet bijvoorbeeld de radio uit of ga wat verder van het gesprek zitten. Check of luisteren daarna weer lukt.','sound-reset'];
  }
  if(domain===2&&level>0&&conditions.includes('Gesprekken')){
    return level===2
      ?['Stel het gesprek uit','Zeg bijvoorbeeld: “Ik kom hier later op terug.” Neem afstand voordat je verder praat.','conversation-stop']
      :['Onderbreek het gesprek kort','Zeg bijvoorbeeld: “Ik neem even pauze.” Check daarna of je het gesprek wilt hervatten.','conversation-reset'];
  }
  return recoveryPlans[domain][level];
}
