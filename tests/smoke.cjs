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
    await page.getByRole('heading',{name:'Vandaag',exact:true}).waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(resolve => {
      if(navigator.serviceWorker.controller) resolve();
      else navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});
    })));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.getByRole('button',{name:'Check opslaan'}).isDisabled(), true);
    for(const [domain,question,value] of [[0,0,2],[0,1,0],[1,0,0],[1,1,1],[2,0,0],[2,1,0]]){
      await page.locator(`[name="answer-${domain}-${question}"][value="${value}"]`).check();
    }
    assert.deepEqual(await page.locator('.result-chip').allTextContents(),['Rood','Oranje','Groen']);
    await page.getByText('Omstandigheden en notitie').click();
    await page.getByLabel('Korte notitie').fill('Synthetische test');
    await page.getByRole('checkbox',{name:'Werk',exact:true}).check();
    await page.getByRole('button',{name:'Check opslaan'}).click();
    await page.getByRole('heading',{name:'Ga naar een rustige plek'}).waitFor();
    await page.getByRole('button',{name:'Open oefening'}).click();
    await page.getByRole('button',{name:'Start herstelmoment'}).click();
    await page.getByRole('button',{name:'Stop nu'}).click();
    await page.getByRole('button',{name:'Moment opslaan'}).click();
    await page.getByRole('link',{name:'Inzicht'}).click();
    await page.getByText('1 checks.',{exact:false}).waitFor();
    await page.getByText('1 geregistreerd, waarvan 1 voortijdig gestopt.').waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'CSV downloaden'}).click()]);
    const csv=await fs.readFile(await download.path(),'utf8');
    assert.match(csv,/Lichamelijk/);
    assert.match(csv,/Prikkelarme rust/);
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
    await page.getByRole('heading',{name:'Neem alvast een korte pauze'}).waitFor();
    await page.getByRole('link',{name:'Instellingen'}).click();
    await page.getByLabel('Van',{exact:true}).fill('10:15');
    await page.getByRole('button',{name:'Schema lokaal opslaan'}).click();
    await page.reload();
    assert.equal(await page.getByLabel('Van',{exact:true}).inputValue(),'10:15');
    await page.getByLabel('Thema').selectOption('dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    const [backup]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'JSON-back-up'}).click()]);
    await page.getByRole('button',{name:'Mijn gegevens wissen'}).click();
    const backupPath=await backup.path();
    await page.locator('#backup-file').setInputFiles(backupPath);
    await page.getByText('Back-up toegevoegd.').waitFor();
    await page.getByRole('link',{name:'Inzicht'}).click();
    await page.getByText('2 checks.',{exact:false}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Geslaagd: mobiel, advies, timer en effectmeting, PDF/CSV/JSON, offline herladen en registreren, thema, wissen en herstellen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
