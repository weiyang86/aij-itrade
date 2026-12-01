// Pure synthetic fixtures only. Reuses the repository's existing PDFKit; no identity or model access.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
assert.deepEqual(process.argv.slice(2),['--execute']);
const require=createRequire(resolve('apps/api/package.json')),PDFDocument=require('pdfkit');
const samples={contract:[
  'B17 SYNTHETIC SALES CONTRACT. Contract ID B17-C. Seller Sample A. Buyer Sample B. Product: sample textile. Quantity: 12 cartons.',
  'B17 SYNTHETIC CONTRACT page 2. Total amount: USD 1200. Payment: 30 days after delivery. Delivery term: FOB Shanghai.'],
invoice:['B17 SYNTHETIC COMMERCIAL INVOICE. Invoice ID B17-I. Product: sample textile. Quantity: 12. Unit price: USD 100. Total amount: USD 1200. Date: 2026-12-01.'],
'packing-list':['B17 SYNTHETIC PACKING LIST. Document ID B17-P. Product: sample textile. Packages: 12 cartons. Net weight: 24 kg. Destination: Sample port.']};
const directory=resolve('.artifacts/itrade-test/B17-pdf-samples');mkdirSync(directory,{recursive:true});
for(const[kind,pages]of Object.entries(samples)){
  const doc=new PDFDocument({size:'A4',margin:54}),chunks=[];
  const complete=new Promise((yes,no)=>{doc.on('data',x=>chunks.push(x));doc.on('end',()=>yes(Buffer.concat(chunks)));doc.on('error',no);});
  pages.forEach((text,index)=>{if(index)doc.addPage();doc.fontSize(18).text('AI-iTrade / Synthetic test fixture');doc.moveDown().fontSize(12).text(text,{lineGap:5});doc.moveDown().fontSize(10).text('Synthetic data only. No legal, customs or customer document.');});
  doc.end();writeFileSync(resolve(directory,kind+'.pdf'),await complete);
}
writeFileSync(resolve(directory,'expected-text.json'),JSON.stringify(samples,null,2)+'\n');
console.log(JSON.stringify({status:'CREATED',directory,files:Object.keys(samples),modelRequests:0}));
