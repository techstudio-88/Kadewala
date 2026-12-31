import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { chartSeries, csvCell, offsetDay, parseAmount, summaries } from '../src/domain.js';

test('money input is exact and bounded, dates and CSV are safe',()=>{
 assert.equal(parseAmount('19.99'),1999);assert.equal(parseAmount('0.01'),1);
 assert.equal(parseAmount('10.001'),null);assert.equal(parseAmount('1e4'),null);assert.equal(parseAmount('100000000.01'),null);
 assert.equal(offsetDay('2024-03-01',-1),'2024-02-29');assert.equal(csvCell('  =1+1'),'"\'  =1+1"');assert.equal(csvCell('A"B'),'"A""B"');
});
test('balance, overdue, collections and weekly bins agree',()=>{
 const day='2026-12-31';const c=[{id:'1',due_on:'2026-12-29'},{id:'2',due_on:day}];const e=[{customer_id:'1',kind:'credit',amount_paise:600,occurred_on:'2026-12-29'},{customer_id:'1',kind:'payment',amount_paise:200,occurred_on:'2026-12-30'},{customer_id:'2',kind:'credit',amount_paise:100,occurred_on:day}];
 const s=summaries(c,e,day);assert.equal(s.outstanding,500);assert.equal(s.collected,200);assert.deepEqual(s.overdue.map(c=>c.id),['1']);assert.deepEqual(chartSeries(e,1,day),[{date:'2026-12-25',credit:700,payment:200}]);
});
test('database enforces private membership, append-only accounting, and consent-aware claims',async()=>{
 const db=new PGlite();
 const owner='00000000-0000-4000-8000-000000000001',out='00000000-0000-4000-8000-000000000002',credit='00000000-0000-4000-8000-000000000003',payment='00000000-0000-4000-8000-000000000004';
 try{
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; insert into auth.users values ('${owner}'),('${out}');`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261231000100_kadewala.sql',import.meta.url),'utf8'));
 await db.exec(`insert into kadewala_members values ('${owner}'); set role anon;`);
 await assert.rejects(db.query('select * from kadewala_customers'), {code:'42501'});
 await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${out}';`);
 assert.equal((await db.query('select kadewala_member() as allowed')).rows[0].allowed,false);
 await assert.rejects(db.query("insert into kadewala_customers(name) values ('Unauthorized')"), {code:'42501'});
 await assert.rejects(db.query('select * from kadewala_claim_reminder(current_date)'),{code:'42501'});
 await db.exec(`set request.jwt.claim.sub='${owner}';`);
 const id=(await db.query("insert into kadewala_customers (name,phone,opted_in,interval_days,next_on) values ('Test painter','+919876500001',true,1,(now() at time zone 'Asia/Kolkata')::date) returning id")).rows[0].id;
 const post=(key,kind,paise)=>db.query(`select kadewala_post_entry($1,$2,$3,$4,'test',(now() at time zone 'Asia/Kolkata')::date)`,[key,id,kind,paise]);
 await post(credit,'credit',1200);await post(credit,'credit',1200);await assert.rejects(post(payment,'payment',1201),/exceeds/);
 assert.equal((await db.query('select count(*)::int as n from kadewala_entries')).rows[0].n,1);
 await assert.rejects(db.query('delete from kadewala_entries'),{code:'42501'});
 await db.exec(`set request.jwt.claim.sub='${out}';`);
 assert.equal((await db.query('select * from kadewala_customers')).rows.length,0);
 await assert.rejects(post(payment,'payment',1200),{code:'42501'});
 await db.exec('reset role; set role service_role;');
 const claim=()=>db.query("select * from kadewala_claim_reminder((now() at time zone 'Asia/Kolkata')::date)");
 const job=(await claim()).rows[0].job_id;assert.equal((await claim()).rows.length,0);
 const payload=()=>db.query('select * from kadewala_reminder_payload($1)',[job]);
 assert.equal(Number((await payload()).rows[0].balance),1200);
 await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${owner}';`);
 await post(payment,'payment',1200);
 assert.deepEqual((await db.query('select interval_days, next_on from kadewala_customers')).rows,[{interval_days:null,next_on:null}]);
 await db.exec('reset role; set role service_role;');assert.equal((await payload()).rows.length,0);
 }finally{await db.close();}
});
