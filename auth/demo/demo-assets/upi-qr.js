import qrcode from './qrcode-generator.js?v=1.4.4';
// Pure local rendering. Never sends UPI data to an external QR image service.
export function buildUpiUri(quote){
 const address=String(quote?.upi_id||''),payee=String(quote?.payee_name||''),amount=Number(quote?.amount_minor),reference=String(quote?.reference||'');
 if(!/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$/.test(address)||address.length>128||payee.trim().length<2||payee.length>100||/[\u0000-\u001f\u007f]/.test(payee)||!Number.isSafeInteger(amount)||amount<1||!/^[A-Za-z0-9]{16,64}$/.test(reference))throw Error(' invalid hospital payment quote'.trim());
 const rupees=Math.floor(amount/100)+'.'+String(amount%100).padStart(2,'0');
 const pairs={pa:address,pn:payee,am:rupees,cu:'INR',tr:reference};
 return 'upi://pay?'+Object.entries(pairs).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
}
export function qrMatrix(data){
 const qr=qrcode(0,'M');qr.addData(data,'Byte');qr.make();
 return Array.from({length:qr.getModuleCount()},(_,r)=>Array.from({length:qr.getModuleCount()},(_,c)=>qr.isDark(r,c)));
}
export function upiQrDataUrl(quote){
 const grid=qrMatrix(buildUpiUri(quote)),size=grid.length+8;
 let paths='';for(let y=0;y<grid.length;y++)for(let x=0;x<grid.length;x++)if(grid[y][x])paths+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" width="320" height="320" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h'+size+'v'+size+'H0z"/><path fill="#000" d="'+paths+'"/></svg>';
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
