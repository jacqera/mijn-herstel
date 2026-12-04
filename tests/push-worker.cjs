const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async()=>{
  const base=process.env.APP_URL||'http://localhost:3000/';
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const context=await browser.newContext({permissions:['notifications']});
    const page=await context.newPage();
    const cdp=await context.newCDPSession(page);
    let resolveRegistration;
    const registered=new Promise(resolve=>{resolveRegistration=resolve;});
    cdp.on('ServiceWorker.workerRegistrationUpdated',message=>{
      for(const row of message.registrations)if(!row.isDeleted&&row.scopeURL===base)resolveRegistration(row);
    });
    await cdp.send('ServiceWorker.enable');
    await page.goto(base);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    const registration=await registered;
    await cdp.send('ServiceWorker.deliverPushMessage',{
      origin:new URL(base).origin,registrationId:registration.registrationId,data:''
    });
    const check=async()=>{
      const worker=await navigator.serviceWorker.ready;
      return (await worker.getNotifications({tag:'mijn-herstel'})).length>0;
    };
    await page.waitForFunction(check,{}, {timeout:8000});
    const title=await page.evaluate(async()=>{
      const worker=await navigator.serviceWorker.ready;
      return (await worker.getNotifications({tag:'mijn-herstel'}))[0].title;
    });
    assert.equal(title,'Herinnering');
    console.log('Geslaagd: service worker toont neutrale systeemmelding bij gesimuleerde push.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
