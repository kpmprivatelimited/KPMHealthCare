import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
test('public health header retains clinical mark and single static company endorsement',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const header=html.match(/<header>.*?<\/header>/s)[0];
 assert.match(header,/<span class="mark" aria-hidden="true">\+<\/span>/);
 assert.match(header,/<span class="brand-name"><span>KPM Health Care<\/span>/);
 const logos=[...header.matchAll(/<img class="brand-endorsement" src="data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)" width="1050" height="370" alt="" aria-hidden="true">/g)];
 assert.equal(logos.length,1);
 const svg=Buffer.from(logos[0][1],'base64').toString('utf8');
 assert.match(svg,/<title id="t">KPM Private Limited<\/title>/);
 assert.doesNotMatch(svg,/<animate|<script|@keyframes/i);
 for(const link of ['/auth/administrator','/auth/staff','/auth/patient','/auth/employee','/auth/demo/'])assert(html.includes('href="'+link+'"'));
 assert.match(header,/href="#sign-in"/);
});
