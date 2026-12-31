import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/owner-login.js';

function response() {
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(value){this.value=value;return this;}};
  return res;
}
const request={method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:{password:'example only, not a production password'}};

test('only same-origin JSON POST requests are accepted',async()=>{
  const get=await handler({...request,method:'GET'},response());assert.equal(get.code,405);assert.equal(get.headers['Cache-Control'],'no-store');
  const external=await handler({...request,headers:{...request.headers,'sec-fetch-site':'cross-site'}},response());assert.equal(external.code,400);
});

test('only the configured owner is authenticated and provider secrets are not returned',async(t)=>{
  const env={OWNER_LOGIN_EMAIL:'owner@example.invalid',VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'public-test-key'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  t.after(()=>{for(const [k,v] of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;});
  let status=200;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(String(url),'https://example.invalid/auth/v1/token?grant_type=password');
    assert.deepEqual(JSON.parse(init.body),{email:env.OWNER_LOGIN_EMAIL,password:request.body.password});
    return Response.json({access_token:'access-test',refresh_token:'refresh-test',provider_debug:'not returned'},{status});
  });
  const result=await handler({...request,body:{...request.body,email:'someone-else@example.invalid'}},response());
  assert.deepEqual(result.value,{access_token:'access-test',refresh_token:'refresh-test'});
  status=400;assert.deepEqual((await handler(request,response())).value,{error:'Sign-in failed'});
  status=429;assert.equal((await handler(request,response())).code,429);
});
