export const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
export function offsetDay(date, days) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); }
export const money = paise => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:paise%100===0?0:2}).format(Number(paise)/100);
export const dateLabel = (date, options = {day:'numeric',month:'short',year:'numeric'}) => date ? new Intl.DateTimeFormat('en-IN',{timeZone:'UTC',...options}).format(new Date(`${date.slice(0,10)}T12:00:00Z`)) : '—';
export const initials = name => name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
export function parseAmount(text) { if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) return null; const [r,p='']=text.split('.'); const n=Number(r)*100+Number(p.padEnd(2,'0')); return n>0&&n<=10000000000?n:null; }
export function phoneNumber(input) { const n=input.replace(/[\s()-]/g,''); return /^\d{10}$/.test(n)?`+91${n}`:n; }
export function balances(entries) { const result = new Map(); for(const e of entries) result.set(e.customer_id,(result.get(e.customer_id)||0)+(e.kind==='credit'?1:-1)*Number(e.amount_paise)); return result; }
export function summaries(customers, entries, day=today()) {
 const b=balances(entries); const rows=customers.map(c=>({...c,balance:b.get(c.id)||0}));
 return {rows, outstanding:rows.reduce((s,c)=>s+c.balance,0), overdue:rows.filter(c=>c.balance>0&&c.due_on&&c.due_on<day), collected:entries.filter(e=>e.kind==='payment'&&e.occurred_on.slice(0,7)===day.slice(0,7)&&e.occurred_on<=day).reduce((s,e)=>s+Number(e.amount_paise),0)};
}
export function chartSeries(entries,weeks,day=today()) {
 const bins=Array.from({length:weeks},(_,i)=>({date:offsetDay(day,1-7*(weeks-i)),credit:0,payment:0}));
 for(const e of entries){if(e.occurred_on<bins[0].date||e.occurred_on>day)continue; const i=Math.floor((Date.parse(e.occurred_on)-Date.parse(bins[0].date))/604800000); bins[i][e.kind]+=Number(e.amount_paise);}
 return bins;
}
export function csvCell(input){let text=String(input??''); if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text)) text="'"+text; return `"${text.replaceAll('"','""')}"`;}
export function csvEntries(entries,customers){ const names=new Map(customers.map(c=>[c.id,c.name])); return '\uFEFF'+[['Date (IST)','Customer','Type','Amount (INR)','Note'],...entries.map(e=>[e.occurred_on,names.get(e.customer_id),e.kind,(Number(e.amount_paise)/100).toFixed(2),e.note])].map(row=>row.map(csvCell).join(',')).join('\r\n'); }
