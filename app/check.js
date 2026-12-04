const impact = ['Ik kan zo doorgaan', 'Ik moet iets aanpassen', 'Ik heb nu rust nodig'];
const trend = ['Stabiel of minder', 'Loopt langzaam op', 'Loopt snel op'];

export const questions = [
  [
    ['Hoe voelen je rug, spieren of energie?', ['Zoals gewoonlijk', 'Meer spanning, pijn of moeheid', 'Veel meer spanning, pijn of moeheid']],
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

export const support = [
  [
    ['Doseer wat je doet','Plan een korte pauze als je nog ruimte hebt.','motion'],
    ['Geef je spieren even ruimte','Onderbreek je bezigheid en laat je armen en schouders steunen.','shoulders'],
    ['Verminder de lichamelijke belasting','Leg de activiteit stil en kies een houding met voldoende steun.','pillow']
  ],[
    ['Bouw een kleine schermpauze in','Leg je telefoon even weg en laat je ogen rusten.','screen'],
    ['Maak het even stiller','Onderbreek je taak en beperk geluid of schermprikkels waar dat kan.','screen'],
    ['Zoek een plek met minder prikkels','Leg de taak of het gesprek even stil. Geef je aandacht tijd om tot rust te komen.','quiet']
  ],[
    ['Neem een kort moment voor jezelf','Merk rustig op wat je voelt en ga verder als dat passend voelt.','notice'],
    ['Neem even afstand','Pauzeer het gesprek of de activiteit. Richt je aandacht op iets neutraals in de omgeving.','ground'],
    ['Onderbreek wat je overspoelt','Stel een belastend gesprek zo mogelijk uit en neem een paar minuten op een rustige plek.','quiet']
  ]
];
