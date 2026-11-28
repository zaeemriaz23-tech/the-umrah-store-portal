'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'or402-'));
process.env.CRM_TEST_MODE='1';process.env.NODE_ENV='test';process.env.DATA_DIR=dir;
process.env.OPENROUTER_API_KEYS='k1';process.env.OPENROUTER_BASE_URL='https://mock.openrouter/v1';
const AI=require('../lib/assistant'),calls=[];
const json=(s,d)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json'}});
(async()=>{try{
 global.fetch=async(u,o)=>{const b=JSON.parse(o.body);calls.push(b);
  if(b.max_tokens>800)return json(402,{error:{message:'This request requires more credits, or fewer max_tokens. You requested up to '+b.max_tokens+' tokens, but can only afford 800'}});
  return json(200,{choices:[{finish_reason:'stop',message:{role:'assistant',content:'ok'}}]});};
 const st={};const out=await AI.orRequest(AI.orCfg(),{model:'x/y',max_tokens:5000,messages:[{role:'user',content:'hi'}]},st);
 assert.strictEqual(out.choices[0].message.content,'ok');assert.ok(calls[calls.length-1].max_tokens<=800,'retried with affordable max_tokens');
 console.log('PASS openrouter-402-test: credit-limit 402 shrinks max_tokens and succeeds');
}finally{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}})().catch(e=>{console.error(e);process.exitCode=1;});
