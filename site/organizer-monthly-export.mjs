/** Private exports of Jeanne's monthly travel ledger. Client-side only.
 * Browser ExcelJS is already used by the existing event XLSX exports.
 * PDF option intentionally uses the browser print dialog / Save as PDF.
 */
const safeName=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
 .replace(/[^a-zA-Z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60)||'voyageur';
const money=v=>v==null?'Inconnu':(v/100).toFixed(2);
const fmtDate=v=>/^\d{4}-\d\d-\d\d$/.test(v||'')?
 v.slice(8)+'/'+v.slice(5,7)+'/'+v.slice(0,4):String(v||'');
export const fileName=(prefix,month,label='',ext='xlsx')=>
 'TRANSBORA_'+prefix+'_'+month+(label?'_'+safeName(label):'')+'.'+ext;
export const monthColumns=['Date','Événement','Artiste','Sens','Départ','Heure',
 'Arrivée','Heure arrivée','Chx','R','E','Statut','Prix payé (€)','Prix prévu (€)','Dossier'];
export function ledgerValues(row){
 return [fmtDate(row.date),row.event,row.person,row.direction,row.from,row.departure,
  row.to,row.arrival,row.choiceRank?String(row.choiceRank):'',
  row.cart?'X':'',row.paid?'X':'',row.stage,
  row.paid?row.paidCents==null?'?':row.paidCents/100:'',
  row.estimateCents==null?'':row.estimateCents/100,
  row.receiptReference||''];
}
export async function ledgerWorkbook(register,{label='',Excel=globalThis.ExcelJS}={}){
 if(!Excel?.Workbook)throw Error('Export Excel indisponible : rechargez la page avec une connexion Internet.');
 const wb=new Excel.Workbook();
 wb.creator='TRANSBORA';
 wb.calcProperties.fullCalcOnLoad=true;
 const sheet=wb.addWorksheet('Trajets du mois',{pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1}});
 const columns=[14,27,24,11,22,12,22,14,8,7,7,16,17,17,23];
 columns.forEach((w,i)=>{sheet.getColumn(i+1).width=w;});
 for(const index of [13,14])sheet.getColumn(index).numFmt='#,##0.00 "€"';
 sheet.mergeCells(1,1,1,15);
 const t=sheet.getCell('A1');t.value=label?'TRANSBORA — '+label:'TRANSBORA — Déplacements';
 t.font={bold:true,size:18,color:{argb:'FFFFFFFF'}};
 t.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF15394D'}};
 sheet.getRow(1).height=35;
 sheet.mergeCells(2,1,2,15);
 const note=sheet.getCell('A2');
 note.value='Mois : '+register.month+' · Chx = option retenue (1 / 2) · R = panier · E = billet acheté · ? = montant payé inconnu';
 note.font={size:10,color:{argb:'FF15394D'}};
 sheet.getRow(2).height=28;
 sheet.addRow(monthColumns);
 sheet.getRow(3).height=31;
 sheet.getRow(3).eachCell(cell=>{
  cell.font={bold:true,color:{argb:'FFFFFFFF'}};
  cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF087F85'}};
  cell.alignment={wrapText:true,vertical:'middle'};
 });
 for(const row of register.rows){
  const line=sheet.addRow(ledgerValues(row));
  line.height=31;
  line.eachCell(cell=>{
   cell.alignment={wrapText:true,vertical:'middle'};
   cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+
    (row.paid?'E3F6EB':row.pending?'FFF3D6':line.number%2?'FFFFFF':'F3F8FA')}};
  });
  if(row.paid&&row.paidCents==null)
    line.getCell(13).font={color:{argb:'FFAB4D11'},bold:true};
  if(row.choiceRank===1)line.getCell(9).font={bold:true,color:{argb:'FF087F85'}};
 }
 sheet.autoFilter={from:'A3',to:'O'+Math.max(3,sheet.rowCount)};
 sheet.views=[{state:'frozen',xSplit:3,ySplit:3}];
 const total=sheet.addRow([]);
 sheet.mergeCells(total.number,1,total.number,12);
 total.getCell(1).value='Total billets achetés avec montant connu';
 total.getCell(1).font={bold:true};
 total.getCell(13).value={
  formula:'SUM(M4:M'+Math.max(4,total.number-1)+')',
  result:register.summary.paidKnownCents/100
 };
 total.getCell(13).numFmt='#,##0.00 "€"';
 total.getCell(13).font={bold:true};
 sheet.mergeCells(total.number+1,1,total.number+1,15);
 sheet.getCell(total.number+1,1).value=
  'Billets achetés avec prix inconnu : '+register.summary.paidUnknown+
  '. Ce total ne comprend pas les options non achetées ou les alternatives.';
 sheet.getCell(total.number+1,1).font={italic:true,color:{argb:'FF755818'}};
 return wb;
}
export async function ledgerXlsx(register,args={}){
 if(!(args.Excel||globalThis.ExcelJS)?.Workbook)return offlineXlsx(register);
 const wb=await ledgerWorkbook(register,args);
 return wb.xlsx.writeBuffer();
}
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
 })[c]);
export function ledgerPrintHtml(register,{label='Déplacements'}={}){
 const rows=register.rows.map(row=>'<tr>'+ledgerValues(row)
  .map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>').join('');
 return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
 <title>${escape(label)} — ${escape(register.month)}</title>
 <style>
  @page{size:A4 landscape;margin:11mm}
  body{font:10pt system-ui,Arial,sans-serif;color:#1a3845}
  h1{margin:0;font-size:20pt}
  .muted{color:#576c72;margin:6px 0 14px}
  table{border-collapse:collapse;width:100%;font-size:7.2pt}
  th,td{border-bottom:1px solid #d5e3e6;padding:5px 3px;overflow-wrap:anywhere}
  th{background:#087f85;color:white;text-align:left}
  tr:nth-child(even){background:#f1f8f8}
  thead{display:table-header-group}tr{break-inside:avoid}
  footer{font-size:8pt;margin-top:15px}
 </style></head><body>
 <h1>TRANSBORA · ${escape(label)}</h1>
 <p class="muted">${escape(register.month)} — Chx : 1er / 2e choix · R : panier · E : billet acheté</p>
 <table><thead><tr>${monthColumns.map(x=>'<th>'+escape(x)+'</th>').join('')}</tr></thead>
 <tbody>${rows||'<tr><td colspan="15">Aucun déplacement.</td></tr>'}</tbody></table>
 <footer>Total des achats à montant connu : ${escape(money(register.summary.paidKnownCents))} €.
 Achats sans prix connu : ${register.summary.paidUnknown}.
 Horaires et disponibilités à vérifier avant achat.</footer>
 </body></html>`;
}

export function monthlyHtml(register){
 const groups=new Map();
 for(const r of register.rows){if(!groups.has(r.eventId))groups.set(r.eventId,new Map());const g=groups.get(r.eventId);if(!g.has(r.personId))g.set(r.personId,[]);g.get(r.personId).push(r);}
 const content=[...groups.values()].map(g=>'<details open><summary>'+escape([...g.values()][0][0].event)+'</summary>'+[...g.values()].map(rows=>'<details><summary>'+escape(rows[0].person)+'</summary>'+rows.map(r=>'<article><strong>'+escape(fmtDate(r.date)+' · '+r.direction)+'</strong><p>'+escape(r.from+' → '+r.to)+'</p><p>'+escape([r.departure,r.arrival].filter(Boolean).join(' → '))+' · '+escape(r.stage)+'</p>'+(r.choiceRank?'<p>Choix '+escape(r.choiceRank)+'</p>':'')+(r.legs||[]).map(l=>'<p>'+escape(l.departure+' '+l.from+' → '+l.arrival+' '+l.to)+'</p>').join('')+'<p>'+escape(r.paid?'Payé : '+money(r.paidCents)+' €':r.pending?'':'Estimation : '+money(r.estimateCents)+' €')+'</p></article>').join('')+'</details>').join('')+'</details>').join('');
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TRANSBORA '+escape(register.month)+'</title><style>body{font:16px system-ui;max-width:900px;margin:auto;padding:16px;color:#18383e;background:#f4f8f8}details,article{background:white;border:1px solid #d5e1e4;border-radius:10px;padding:12px;margin:8px 0}summary{cursor:pointer;font-weight:bold}p{margin:6px 0}</style></head><body><h1>TRANSBORA · '+escape(register.month)+'</h1><p>Billets achetés : '+escape(register.summary.paid)+' · Total payé connu : '+escape(money(register.summary.paidKnownCents))+' € · Achats sans prix : '+escape(register.summary.paidUnknown)+'</p>'+(content||'<p>Aucun déplacement</p>')+'</body></html>';
}

function offlineXlsx(register){
 const enc=new TextEncoder(), chunks=[], central=[];let offset=0;
 const bytes=(n,fields)=>{const a=new Uint8Array(n),v=new DataView(a.buffer);for(const [p,x,size] of fields)size===2?v.setUint16(p,x,true):v.setUint32(p,x,true);return a;};
 const crc=a=>{let c=-1;for(const b of a){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^-1)>>>0;};
 const add=(name,body)=>{const k=enc.encode(name),a=enc.encode(body),c=crc(a);
 const h=bytes(30,[[0,0x04034b50,4],[4,20,2],[14,c,4],[18,a.length,4],[22,a.length,4],[26,k.length,2]]);
 const d=bytes(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[16,c,4],[20,a.length,4],[24,a.length,4],[28,k.length,2],[42,offset,4]]);
 chunks.push(h,k,a);central.push(d,k);offset+=h.length+k.length+a.length;};
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 add('_rels/.rels','<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 add('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Trajets du mois" sheetId="1" r:id="rId1"/></sheets></workbook>');
 add('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
 const rows=[monthColumns,...register.rows.map(ledgerValues),['Total payé connu',register.summary.paidKnownCents/100],['Achats sans prix',register.summary.paidUnknown]];
 const xml=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+escape(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')+'</t></is></c>';}).join('')+'</row>').join('');
 add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+ns+'"><sheetData>'+xml+'</sheetData><autoFilter ref="A1:O'+Math.max(1,register.rows.length+1)+'"/></worksheet>');
 const size=central.reduce((n,a)=>n+a.length,0),count=central.length/2;
 const end=bytes(22,[[0,0x06054b50,4],[8,count,2],[10,count,2],[12,size,4],[16,offset,4]]);
 const out=new Uint8Array(offset+size+22);let p=0;for(const a of [...chunks,...central,end]){out.set(a,p);p+=a.length;}return out;
}
