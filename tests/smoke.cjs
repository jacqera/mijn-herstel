const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium, devices } = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--no-sandbox']});
  const context = await browser.newContext({...devices['Galaxy S9+'],defaultBrowserType:'chromium',acceptDownloads:true});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  try {
    await page.goto(process.env.APP_URL || 'http://localhost:3000/');
    await page.getByRole('heading',{name:/Hoe gaat het/}).waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(resolve => {
      if(navigator.serviceWorker.controller) resolve();
      else navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});
    })));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('link',{name:'Herstel'}).click();
    const backExercise=page.getByRole('button',{name:/Onderrug ontspannen/});
    assert.equal(await backExercise.isVisible(),false);
    await page.getByText('Extra oefeningen bij pijn of spierspanning').click();
    await backExercise.waitFor();
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Start check'}).click();
    await page.getByText('Hoe voel je je lichamelijk op dit moment?').waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(),/rugpijn|je rug/i);
    assert.equal(await page.getByRole('button',{name:'Verder'}).isDisabled(),true);
    assert.equal(await page.locator('main').evaluate(el=>el.scrollWidth===el.clientWidth),true);
    for(const [domain,answers] of [[0,[1,2,0]],[1,[1,1,1]],[2,[0,0,0]]]){
      for(const [question,value] of answers.entries()){
        await page.locator(`[name="answer-${domain}-${question}"][value="${value}"]`).check();
      }
      await page.getByRole('button',{name:domain===2?'Bekijk mijn kleuren':'Verder',exact:true}).click();
    }
    assert.deepEqual(await page.locator('.review-card .result-chip').allTextContents(),['Rood','Oranje','Groen']);
    await page.getByRole('region',{name:'Totaalbeeld'}).getByText('Rood',{exact:true}).waitFor();
    await page.getByText('Omstandigheden en notitie').click();
    await page.getByLabel('Korte notitie').fill('Synthetische test');
    await page.getByRole('checkbox',{name:'Werk',exact:true}).check();
    await page.getByRole('checkbox',{name:'Geluid en drukte',exact:true}).check();
    await page.getByRole('button',{name:'Check opslaan'}).click();
    await page.getByRole('heading',{name:'Stop de inspanning en zoek steun'}).waitFor();
    await page.getByText('Ondersteuning per gebied').click();
    await page.getByText('Schakel één geluidsbron uit').waitFor();
    await page.getByRole('button',{name:'Open oefening',exact:true}).click();
    assert.equal(await page.locator('.exercise-steps li').count(),3);
    await page.getByRole('button',{name:'Start herstelmoment'}).click();
    await page.getByRole('button',{name:'Stop nu'}).click();
    await page.getByRole('button',{name:'Moment opslaan'}).click();
    await page.getByRole('link',{name:'Inzicht'}).click();
    const bars=await page.getByRole('progressbar').evaluateAll(elements=>elements.map(bar=>({
      tone:bar.classList[1],fill:getComputedStyle(bar.firstElementChild).backgroundColor,
      value:Number(bar.getAttribute('aria-valuenow')),fraction:bar.firstElementChild.style.width,label:bar.getAttribute('aria-label')
    })));
    const expected={green:'rgb(0, 118, 50)',amber:'rgb(255, 140, 0)',red:'rgb(197, 22, 45)'};
    assert.equal(bars.length,9);
    for(const bar of bars)assert.equal(bar.fill,expected[bar.tone],bar.label);
    assert.deepEqual(bars.filter(bar=>bar.value>0).map(bar=>bar.tone),['red','amber','green']);
    for(const bar of bars)assert.equal(bar.fraction,bar.value?'100%':'0%',bar.label);
    await page.getByText('1 checks.',{exact:false}).waitFor();
    await page.getByText('1 geregistreerd, waarvan 1 voortijdig gestopt.').waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'CSV downloaden'}).click()]);
    const csv=await fs.readFile(await download.path(),'utf8');
    assert.match(csv,/Lichamelijk/);
    assert.match(csv,/Rust met lichamelijke steun/);
    assert.doesNotMatch(csv,/Synthetische test/);
    await page.getByRole('checkbox',{name:'Notities'}).check();
    await page.evaluate(() => {window.print=()=>{};});
    await page.getByRole('button',{name:'PDF / afdrukken'}).click();
    assert.match(await page.locator('.print-only').textContent(),/Synthetische test/);
    const pdf=await page.pdf();
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('heading',{name:'Inzicht',exact:true}).waitFor();
    await page.getByText('Offline',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Zelf de kleuren kiezen'}).click();
    for(const domain of ['Lichamelijk','Mentaal','Emotioneel']){
      await page.getByRole('group',{name:domain}).getByRole('button',{name:'Groen'}).click();
    }
    await page.getByRole('button',{name:'Check opslaan'}).click();
    await page.getByRole('heading',{name:'Doseer wat je doet'}).waitFor();
    await page.getByRole('link',{name:'Instellingen'}).click();
    await page.getByLabel('Van',{exact:true}).fill('10:15');
    await page.getByRole('button',{name:'Schema lokaal opslaan'}).click();
    await page.reload();
    assert.equal(await page.getByLabel('Van',{exact:true}).inputValue(),'10:15');
    await page.getByLabel('Thema').selectOption('dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Open werkdag en herstel'}).click();
    await page.getByRole('button',{name:'Na mijn werkdag',exact:true}).click();
    await page.getByRole('checkbox',{name:'Gewrichtspijn',exact:true}).check();
    await page.getByRole('checkbox',{name:'Vermoeidheid',exact:true}).check();
    await page.getByLabel('Wat merkte je na het werk?').fill('Synthetische dagnotitie');
    await page.getByRole('button',{name:'Dag opslaan'}).click();
    await page.getByRole('button',{name:'Op mijn hersteldag',exact:true}).click();
    await page.getByRole('checkbox',{name:'Meer rust',exact:true}).check();
    await page.getByLabel('Hoe verliep het?').selectOption({label:'Het ging gaandeweg beter'});
    await page.getByRole('button',{name:'Dag opslaan'}).click();
    await page.getByRole('button',{name:'Werkblok achteraf invullen'}).click();
    const yesterday=await page.evaluate(()=>{
      const date=new Date();
      date.setDate(date.getDate()-1);
      return new Intl.DateTimeFormat('sv-SE').format(date);
    });
    assert.equal(await page.getByLabel('Voor het blok').isVisible(),false);
    await page.getByLabel('Hoe ging het na je werkblok?').selectOption({label:'Goed haalbaar'});
    await page.getByText('Datum, aanpassing of extra meting toevoegen').click();
    await page.getByLabel('Startdatum').fill(yesterday);
    await page.getByLabel('Wat paste je aan?').selectOption({label:'Een rustige werkplek'});
    await page.getByLabel('Tijdens het blok').selectOption({label:'Aanpassing nodig'});
    await page.getByLabel('Wat was het effect van de aanpassing?').selectOption({label:'Hielp'});
    await page.getByRole('button',{name:'Werkblok opslaan'}).click();
    await page.getByLabel('Als ik dit vroege signaal merk').selectOption({label:'Prikkels komen sterker binnen'});
    await page.getByLabel('Dan probeer ik').selectOption({label:'Een rustige werkplek'});
    await page.getByRole('button',{name:'Plan opslaan'}).click();
    await page.getByRole('checkbox',{name:'Een rustige werkplek'}).check();
    const [shared]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Voorbeeld downloaden'}).click()]);
    assert.equal(await fs.readFile(await shared.path(),'utf8'),'Aanpassingen die mij hielpen bij het werk\n\n- Een rustige werkplek\n');
    await page.getByRole('link',{name:'Instellingen'}).click();
    await page.getByRole('button',{name:'Versleutelde back-up'}).click();
    await page.getByLabel('Wachtwoordzin',{exact:true}).fill('test wachtwoordzin 123');
    await page.getByLabel('Wachtwoordzin herhalen').fill('test wachtwoordzin 123');
    const [backup]=await Promise.all([page.waitForEvent('download'),page.getByRole('dialog').getByRole('button',{name:'Verder'}).click()]);
    const backupPath=await backup.path();
    const envelope=await fs.readFile(backupPath,'utf8');
    assert.match(envelope,/mijn-herstel-versleuteld/);
    assert.doesNotMatch(envelope,/Synthetische test|Synthetische dagnotitie|entries|werkplek|outcome/);
    await page.getByText('Gegevens wissen',{exact:true}).click();
    await page.getByRole('button',{name:'Registraties wissen',exact:true}).click();
    await page.getByText('Registraties gewist.',{exact:false}).waitFor();
    assert.equal(await page.getByLabel('Thema').inputValue(),'dark');
    assert.equal(await page.getByLabel('Van',{exact:true}).inputValue(),'10:15');
    const cleared=await page.evaluate(()=>JSON.parse(localStorage.getItem('mijn-herstel-v1')));
    assert.equal(cleared.entries.filter(item=>item.kind==='check'||item.kind==='exercise').length,0);
    assert.deepEqual(cleared.work.blocks,[]);
    assert.deepEqual(cleared.work.reflections,[]);
    assert.ok(cleared.work.plan);
    await page.locator('#backup-file').setInputFiles(backupPath);
    await page.getByLabel('Wachtwoordzin',{exact:true}).fill('verkeerde wachtwoordzin');
    await page.getByRole('dialog').getByRole('button',{name:'Verder'}).click();
    await page.getByText('Openen mislukt.',{exact:false}).waitFor();
    await page.locator('#backup-file').setInputFiles(backupPath);
    await page.getByLabel('Wachtwoordzin',{exact:true}).fill('test wachtwoordzin 123');
    await page.getByRole('dialog').getByRole('button',{name:'Verder'}).click();
    await page.getByText('Back-up toegevoegd.').waitFor();
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Open werkdag en herstel'}).click();
    await page.getByText('Eerdere dagregistraties (2)',{exact:true}).click();
    await page.getByText('Vermoeidheid · Gewrichtspijn',{exact:true}).waitFor();
    await page.getByText('Meer rust',{exact:true}).waitFor();
    await page.locator('#work-block').selectOption({index:1});
    assert.equal(await page.getByLabel('Tijdens het blok').inputValue(),'1');
    assert.equal(await page.getByLabel('De volgende ochtend').inputValue(),'');
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Aanvullen',exact:true}).click();
    await page.getByRole('heading',{name:'De volgende ochtend'}).waitFor();
    await page.getByLabel('Hoe haalbaar voelt belasting nu?').selectOption({label:'Aanpassing nodig'});
    await page.getByRole('button',{name:'Ochtendcheck opslaan'}).click();
    await page.getByText('meer belasting',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Vandaag'}).click();
    assert.equal(await page.getByRole('button',{name:'Aanvullen',exact:true}).count(),0);
    await page.getByRole('button',{name:'Open werkdag en herstel'}).click();
    await page.getByRole('button',{name:'Werkblok achteraf invullen'}).click();
    await page.getByLabel('Hoe ging het na je werkblok?').selectOption({label:'Rust nodig'});
    await page.getByRole('button',{name:'Werkblok opslaan'}).click();
    assert.equal(await page.getByLabel('Hoe ging het na je werkblok?').inputValue(),'2');
    assert.equal(await page.getByLabel('Voor het blok').isVisible(),false);
    await page.getByRole('link',{name:'Inzicht'}).click();
    await page.getByText('2 checks.',{exact:false}).waitFor();
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Start check'}).click();
    for(const [question,value] of [2,0,0].entries()){
      await page.locator(`[name="answer-0-${question}"][value="${value}"]`).check();
    }
    await page.getByText('Wat past nu het beste bij je?').waitFor();
    assert.equal(await page.getByRole('button',{name:'Verder'}).isDisabled(),true);
    await page.getByRole('radio',{name:'Even pauzeren of aanpassen'}).check();
    await page.getByRole('button',{name:'Verder',exact:true}).click();
    await page.getByRole('button',{name:'Dit gebied overslaan'}).click();
    await page.getByRole('button',{name:'Dit gebied overslaan'}).click();
    assert.deepEqual(await page.locator('.review-card .result-chip').allTextContents(),['Oranje','Open','Open']);
    const colors=await page.locator('.review-card .zone-amber').evaluate(card=>({
      surface:getComputedStyle(card).backgroundColor,badge:getComputedStyle(card.querySelector('.result-chip')).backgroundColor
    }));
    assert.equal(colors.surface,await page.locator('.review-card').evaluate(card=>getComputedStyle(card).backgroundColor));
    assert.equal(colors.badge,'rgb(255, 140, 0)');
    await page.getByRole('button',{name:'Check opslaan'}).click();
    assert.deepEqual(await page.locator('.overview-list .result-chip').allTextContents(),['Oranje','Open','Open']);
    assert.deepEqual(errors,[]);
    console.log('Geslaagd: mobiel, advies, timer en effectmeting, PDF/CSV/JSON, offline herladen en registreren, thema, wissen en herstellen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
