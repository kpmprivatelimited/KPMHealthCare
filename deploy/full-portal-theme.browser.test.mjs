// Actual isolated demo entrypoint in a local static server. No real login or data.
// Run: node deploy/full-portal-theme.browser.test.mjs (Playwright required).
import {createServer} from 'node:http';
import {readFileSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const repo=resolve(fileURLToPath(new URL('..',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let pathname=new URL(req.url,'http://localhost').pathname,full=resolve(repo,'.'+pathname);if(!full.startsWith(repo+'/'))throw Error();if(statSync(full).isDirectory())full=join(full,'index.html');res.setHeader('Content-Type',types[extname(full)]||'application/octet-stream');res.end(readFileSync(full));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try {
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.goto('http://127.0.0.1:'+server.address().port+'/auth/demo/');
 await page.evaluate(()=>{window.__initialBad=[];window.__watchInitial=true;function frame(){if(!window.__watchInitial)return;const visible=getComputedStyle(document.querySelector('#shell')).display!=='none';if(visible&&!document.documentElement.dataset.hospitalTheme)window.__initialBad.push('visible unthemed first paint');requestAnimationFrame(frame);}requestAnimationFrame(frame);});
 await page.locator('#start').click();
 await page.waitForFunction(()=>document.documentElement.dataset.hospitalTheme&&!document.documentElement.dataset.hospitalThemePending);
 assert.deepEqual(await page.evaluate(()=>{window.__watchInitial=false;return window.__initialBad;}),[]);
 await page.locator('#clinical-nav').getByRole('button',{name:/Account settings/}).click();
 await page.locator('#hospital-theme-preset').selectOption('custom');
 await page.locator('#hospital-theme-hex').fill('#ff00aa');
 await page.locator('#hospital-theme-secondary-hex').fill('#224466');
 await page.evaluate(()=>{window.__saveBad=[];window.__watchSave=true;function frame(){if(!window.__watchSave)return;const visible=getComputedStyle(document.querySelector('#shell')).display!=='none';if(visible&&!document.documentElement.dataset.hospitalTheme)window.__saveBad.push('unthemed save frame');requestAnimationFrame(frame);}requestAnimationFrame(frame);});
 await page.getByRole('button',{name:'Save hospital theme'}).click();
 await page.waitForFunction(()=>document.documentElement.dataset.hospitalTheme==='custom');assert.deepEqual(await page.evaluate(()=>{window.__watchSave=false;return window.__saveBad;}),[]);
 const first=await page.evaluate(()=>{const root=document.documentElement,s=getComputedStyle(root);const rgb=v=>{const x=document.createElement('span');x.style.color=v;document.body.append(x);const c=getComputedStyle(x).color;x.remove();return c;};return {accent:rgb(s.getPropertyValue('--theme-accent')),bg:rgb(s.getPropertyValue('--bg')),sidebar:rgb(s.getPropertyValue('--theme-sidebar')),surface:rgb(s.getPropertyValue('--theme-surface')),shell:getComputedStyle(document.querySelector('#shell')).backgroundColor,nav:getComputedStyle(document.querySelector('.production-sidebar')).backgroundColor,button:getComputedStyle(document.querySelector('#hospital-theme-editor button.primary')).backgroundColor};});
 assert.equal(first.shell,first.bg);assert.equal(first.nav,first.sidebar);assert.equal(first.button,first.accent);
 // Sample each rendered frame during same-tenant navigation; impossible to
 // confuse a hidden neutral loader with a visible default-theme flash.
 await page.evaluate(()=>{window.__themeBadFrames=[];window.__watchTheme=true;function check(){if(!window.__watchTheme)return;const visible=getComputedStyle(document.querySelector('#shell')).display!=='none';if(visible&&document.documentElement.dataset.hospitalTheme!=='custom')window.__themeBadFrames.push('visible non-custom paint');requestAnimationFrame(check);}requestAnimationFrame(check);});
 const routeNames=[/Dashboard/,/Patients/,/Appointments & queue/,/Consultations/,/Laboratory/,/Medical reports/,/Prescriptions/,/Pharmacy/,/Billing & payments/,/Follow-ups/,/Notifications/];assert.equal(await page.locator('#clinical-nav .nav').count(),routeNames.length+1); // Account settings + all 11 route buttons
 for(const name of routeNames){
  const b=page.locator('#clinical-nav').getByRole('button',{name});assert.equal(await b.count(),1,'Expected exact demo route '+name);await b.click();await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.hospitalTheme),'custom');
 }
 await page.locator('#role').selectOption('patient');await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>document.documentElement.dataset.hospitalTheme),'custom');const patientRoute=page.locator('#clinical-nav').getByRole('button',{name:/Patient app/});assert.equal(await patientRoute.count(),1);await patientRoute.click();await page.locator('.care-tabs').waitFor({state:'visible'});const records=page.locator('.care-tabs').getByRole('button',{name:'Records',exact:true});assert.equal(await records.count(),1);await records.click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.hospitalTheme),'custom');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>document.documentElement.dataset.hospitalTheme),'custom');
 const bad=await page.evaluate(()=>{window.__watchTheme=false;return window.__themeBadFrames;});assert.deepEqual(bad,[]);
 await page.locator('#signout').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.hospitalTheme??null),null);assert(await page.locator('#login').isVisible());
 await page.reload();await page.evaluate(()=>{window.__reloadBad=[];window.__watchReload=true;function frame(){if(!window.__watchReload)return;const visible=getComputedStyle(document.querySelector('#shell')).display!=='none';if(visible&&!document.documentElement.dataset.hospitalTheme)window.__reloadBad.push('unthemed reload frame');requestAnimationFrame(frame);}requestAnimationFrame(frame);});await page.locator('#start').click();await page.waitForFunction(()=>document.documentElement.dataset.hospitalTheme&&!document.documentElement.dataset.hospitalThemePending);assert.deepEqual(await page.evaluate(()=>{window.__watchReload=false;return window.__reloadBad;}),[]);console.log('PASS actual isolated demo: first paint, custom save, all eleven routes, patient records, mobile frame sampling, logout and reload gate. Demo fictional settings reset on reload by design; persisted reload tested by controller fixture.');
}finally{if(browser)await browser.close();server.close();}
