import { createClient } from '@supabase/supabase-js';
import { today, offsetDay } from './domain.js';
const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:key}=import.meta.env;
export const db=url&&key?createClient(url,key):null;
const demoKey='kadewala-demo-v1';
function seed(){
 const d=today();
 const people=[['Rajesh Kumar','Painter','+919000000001',-5,2],['Amit Verma','Contractor','+919000000002',2,5],['Sharma Contractors','Contractor','+919000000003',-2,1],['Naveen Gupta','Retail','+919000000004',8,0],['Pankaj Singh','Painter','+919000000005',12,7],['Sanjay Electricals','Other','+919000000006',15,0],['Deepak Yadav','Painter','+919000000007',21,0],['Vijay Hardware','Retail','+919000000008',-10,0]];
 const customers=people.map(([name,category,phone,due,interval],i)=>({id:`c${i}`,name,category,phone,notes:'',due_on:offsetDay(d,due),opted_in:!!interval,interval_days:interval||null,next_on:interval?offsetDay(d,i%3):null}));
 const specs=[[0,'credit',18500,0,'Asian Paints Royale · 20 L'],[1,'payment',5000,0,'UPI payment'],[2,'credit',12900,1,'Primer, putty & brushes'],[3,'payment',3200,2,'Cash payment'],[4,'credit',7400,3,'Enamel paint & hardware'],[1,'credit',26000,6,'Paint and fittings'],[3,'credit',11200,8,'Wall primer and tape'],[5,'credit',9400,10,'Switches and wiring'],[6,'credit',17500,13,'Paint supplies'],[5,'payment',4000,14,'Bank transfer'],[7,'credit',6100,17,'Hardware supplies'],[0,'credit',8500,20,'Paint supplies'],[0,'payment',6000,21,'UPI payment'],[2,'credit',8200,23,'Site supplies'],[4,'payment',1200,27,'Cash payment'],[4,'credit',11200,29,'Paint supplies'],[7,'payment',3100,33,'Cash payment'],[6,'credit',8000,34,'Tools & fittings'],[6,'payment',5000,36,'Cash payment'],[7,'credit',3500,39,'Hardware']];
 const entries=specs.map(([i,kind,amount,age,note],idx)=>({id:`e${idx}`,customer_id:`c${i}`,kind,amount_paise:amount*100,note,occurred_on:offsetDay(d,-age)}));
 return {customers,entries,logs:[]};
}
export function readDemo(){try{const raw=localStorage.getItem(demoKey); if(raw)return JSON.parse(raw);}catch{} return seed();}
export function writeDemo(data){localStorage.setItem(demoKey,JSON.stringify(data));}
async function all(table, order){const rows=[]; for(let start=0;;start+=500){let q=db.from(table).select('*'); for(const column of order) q=q.order(column,{ascending:false}); const {data,error}=await q.range(start,start+499); if(error)throw error; rows.push(...data); if(data.length<500)return rows;}}
export async function fetchShop(){const [customers,entries,logs]=await Promise.all([all('kadewala_customers',['created_at','id']),all('kadewala_entries',['occurred_on','created_at','id']),all('kadewala_reminder_log',['created_at','id'])]);return{customers,entries,logs};}
