const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium, devices } = require('playwright');

(async () => {
  const code=(await fs.readFile(process.argv[2],'utf8')).trim();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  const context=await browser.newContext({...devices['Galaxy S9+'],defaultBrowserType:'chromium',permissions:['notifications']});
  let offline=false;
  if(process.env.HTTPS_PROXY){
    const {backend}=await import('../app/config.js');
    // Chromium does not use the shell's proxy trust store. Relay test requests through Node's TLS client.
    await context.route(backend+'/**',async route=>{
      if(offline){await route.abort('internetdisconnected');return;}
      const request=route.request();
      const headers=await request.allHeaders();
      delete headers.host;
      delete headers['content-length'];
      const response=await fetch(request.url(),{method:request.method(),headers,body:request.postDataBuffer()??undefined});
      const responseHeaders=Object.fromEntries(response.headers);
      delete responseHeaders['content-encoding'];
      delete responseHeaders['content-length'];
      await route.fulfill({status:response.status,headers:responseHeaders,body:Buffer.from(await response.arrayBuffer())});
    });
  }
  const page=await context.newPage();
  const base=process.env.APP_URL||'http://localhost:3000/';
  let activated=false;
  page.on('dialog',dialog=>dialog.type()==='prompt'?dialog.accept(code):dialog.accept());
  try{
    await page.goto(base);
    await page.getByRole('link',{name:'Instellingen'}).click();
    let logbookRequests=0;
    page.on('request',request=>{if(request.url().includes('/rest/v1/herstel_entries'))logbookRequests++;});
    await page.getByRole('button',{name:'Toegang voor meldingen activeren'}).click();
    await page.getByText('Toegang actief.',{exact:false}).waitFor({timeout:18000});
    activated=true;
    await page.getByRole('link',{name:'Vandaag'}).click();
    await page.getByRole('button',{name:'Open werkdag en herstel'}).click();
    await page.getByRole('button',{name:'Na mijn werkdag',exact:true}).click();
    await page.getByLabel('Wat merkte je na het werk?').fill('Synthetische dagnotitie');
    await page.getByRole('button',{name:'Dag opslaan'}).click();
    await page.getByRole('button',{name:'Werkblok achteraf invullen'}).click();
    await page.getByText('Datum, aanpassing of extra meting toevoegen').click();
    await page.getByLabel('Wat paste je aan?').selectOption({label:'Een rustige werkplek'});
    await page.getByRole('button',{name:'Werkblok opslaan'}).click();
    await page.getByRole('link',{name:'Instellingen'}).click();
    assert.equal(logbookRequests,0);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mijn-herstel-v1')).logbookSync),false);
    await page.getByRole('button',{name:'Synchronisatie inschakelen'}).click();
    try {await page.getByText('Gegevens gesynchroniseerd.').waitFor({timeout:18000});}
    catch(error){throw new Error('Activatie: '+await page.locator('#toast').textContent(),{cause:error});}
    activated=true;
    await page.getByRole('link',{name:'Vandaag'}).click();
    offline=true;
    await context.setOffline(true);
    await page.getByRole('button',{name:'Zelf de kleuren kiezen'}).click();
    for(const domain of ['Lichamelijk','Mentaal','Emotioneel']){
      await page.getByRole('group',{name:domain}).getByRole('button',{name:'Oranje'}).click();
    }
    await page.getByText('Omstandigheden en notitie').click();
    await page.getByLabel('Korte notitie').fill('Alleen synthetische gegevens');
    await page.getByRole('button',{name:'Check opslaan'}).click();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mijn-herstel-v1')).pending.length),1);
    offline=false;
    await context.setOffline(false);
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mijn-herstel-v1')).pending.length===0);
    const received=await page.evaluate(async()=>{
      const config=await import('./config.js');
      const session=JSON.parse(localStorage.getItem('mh-session'));
      const response=await fetch(config.backend+'/rest/v1/herstel_entries?select=kind,payload',{
        headers:{apikey:config.key,Authorization:'Bearer '+session.access_token}
      });
      return response.json();
    });
    assert.equal(received.length,1);
    assert.doesNotMatch(JSON.stringify(received),/werkplek|blocks|adjustment|reflections|Synthetische dagnotitie/);
    assert.deepEqual(received[0].payload.values,[1,1,1]);
    assert.equal('note' in received[0].payload,false);
    console.log('Geslaagd: browseractivatie, offline wachtrij, automatische synchronisatie en lokale notitie.');
    await page.getByRole('link',{name:'Instellingen'}).click();
    await page.locator('#toast').evaluate(node=>node.textContent='');
    await page.getByRole('button',{name:'Meldingen inschakelen'}).click();
    await page.waitForFunction(()=>document.querySelector('#toast').textContent.length>0);
    const pushStatus=await page.locator('#toast').textContent();
    if(pushStatus==='Meldingsschema opgeslagen.'){
      await page.getByRole('button',{name:'Testmelding'}).click();
      await page.getByText('Testmelding verzonden.').waitFor({timeout:12000});
      await page.waitForFunction(async()=>{
        const registration=await navigator.serviceWorker.ready;
        return (await registration.getNotifications({tag:'mijn-herstel'})).length>0;
      },{},{timeout:20000});
      console.log('Geslaagd: Web Push via dienst ontvangen door Chromium.');
    }else console.log('Web Push in Chromium: '+pushStatus);
    await page.getByText('Gegevens wissen',{exact:true}).click();
    await page.getByRole('button',{name:'Registraties wissen',exact:true}).click();
    await page.getByText('Registraties gewist.',{exact:false}).waitFor();
    assert.ok(await page.evaluate(()=>localStorage.getItem('mh-session')));
    const remaining=await page.evaluate(async()=>{
      const config=await import('./config.js');
      const session=JSON.parse(localStorage.getItem('mh-session'));
      const response=await fetch(config.backend+'/rest/v1/herstel_entries?select=kind&kind=in.(check,exercise)',{
        headers:{apikey:config.key,Authorization:'Bearer '+session.access_token}
      });
      return response.json();
    });
    assert.deepEqual(remaining,[]);
    await page.getByText('Gegevens wissen',{exact:true}).click();
    await page.getByRole('button',{name:'Mijn gegevens wissen'}).click();
    await page.getByText('Gegevens gewist.').waitFor({timeout:16000});
    activated=false;
  }finally{
    if(activated){
      offline=false;
    await context.setOffline(false);
      await page.evaluate(async()=>{
        const auth=JSON.parse(localStorage.getItem('mh-session'));
        const {backend,key}=await import('./config.js');
        if(auth)await fetch(backend+'/functions/v1/herstel-account',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'delete'})});
      }).catch(()=>{});
    }
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
