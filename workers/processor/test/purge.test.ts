import test from "node:test";
import assert from "node:assert/strict";
import { deletePrefix, runAccountPurge, type Env } from "../src/index";
import type { B2S3 } from "../src/s3";

const U="00000000-0000-0000-0000-0000000000aa", T="11111111-1111-1111-1111-111111111111";
function storage(objects:string[]) {
 const deleted:string[]=[];
 const s3={
  listObjects:async(_bucket:string,prefix="",token?:string,max=500)=>{
   const matches=objects.filter(k=>k.startsWith(prefix)).sort();
   const start=token?Number(token):0, page=matches.slice(start,start+max);
   return {objects:page.map(key=>({key,size:10,lastModified:new Date().toISOString()})),truncated:start+max<matches.length,nextToken:String(start+max)};
  },
  listObjectVersions:async(_bucket:string,key:string)=>{
   return {versions:[{key,versionId:"v1",isLatest:true,lastModified:new Date().toISOString(),size:10,deleteMarker:false}],truncated:false};
  },
  deleteObjectVersion:async(_bucket:string,key:string,versionId:string)=>{deleted.push(`${key}:${versionId}`);}
 };
 return {s3:s3 as unknown as B2S3,deleted};
}
const env:Env={B2_ENDPOINT:"https://s3.eu-central-003.backblazeb2.com",B2_REGION:"eu-central-003",B2_APPLICATION_KEY_ID:"id",B2_APPLICATION_KEY:"secret",B2_PUBLIC_BUCKET:"public",B2_PRIVATE_BUCKET:"private",SUPABASE_URL:"https://x.supabase.co",SUPABASE_SERVICE_KEY:"svc"};
function installFetch(handler:(url:string,method:string)=>Response) {
 const original=globalThis.fetch;
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>handler(String(input),init?.method??"GET")) as typeof fetch;
 return ()=>{globalThis.fetch=original;};
}
test("deletePrefix permanently removes each matching key version",async()=>{
 const b=storage([`avatars/${U}/a.png`,`avatars/${U}/b.png`,"avatars/other/c.png"]);
 await deletePrefix(b.s3,"public",`avatars/${U}/`);
 assert.deepEqual(b.deleted.sort(),[`avatars/${U}/a.png:v1`,`avatars/${U}/b.png:v1`]);
});
test("account purge erases public and private prefixes before deleting auth user",async()=>{
 const b=storage([`avatars/${U}/a.png`,`banners/${U}/b.png`,"avatars/other/x.png",`restricted/support/${T}/f.png`]);
 const calls:string[]=[];
 const restore=installFetch((url,method)=>{
  calls.push(`${method} ${url}`);
  if(url.includes("rpc/accounts_due_for_deletion")) return new Response(JSON.stringify([{user_id:U,ticket_ids:[T]}]));
  if(url.includes("account_deletion_requests")) return new Response(JSON.stringify([{user_id:U}]));
  if(url.includes(`/auth/v1/admin/users/${U}`)) return new Response("{}",{status:200});
  return new Response("[]");
 });
 try {assert.equal(await runAccountPurge(env,b.s3),1);} finally {restore();}
 assert.ok(b.deleted.includes(`avatars/${U}/a.png:v1`));
 assert.ok(b.deleted.includes(`banners/${U}/b.png:v1`));
 assert.ok(b.deleted.includes(`restricted/support/${T}/f.png:v1`));
 assert.ok(calls.some(x=>x.startsWith("DELETE")&&x.includes(U)));
 assert.ok(!calls.some(x=>x.includes("not-a-uuid")));
});
test("account purge does not delete auth user when deletion request was cancelled",async()=>{
 const b=storage([`avatars/${U}/a.png`]); const calls:string[]=[];
 const restore=installFetch((url,method)=>{
  calls.push(`${method} ${url}`);
  if(url.includes("rpc/accounts_due_for_deletion")) return new Response(JSON.stringify([{user_id:U,ticket_ids:[]}]));
  if(url.includes("account_deletion_requests")) return new Response("[]");
  return new Response("{}",{status:500});
 });
 try {assert.equal(await runAccountPurge(env,b.s3),0);} finally {restore();}
 assert.deepEqual(b.deleted,[]); assert.ok(!calls.some(x=>x.startsWith("DELETE")));
});

test("version cleanup fails closed when a truncated B2 listing omits its next marker",async()=>{
 const fake={
  listObjects:async()=>({objects:[{key:`avatars/${U}/a.png`,size:1,lastModified:new Date().toISOString()}],truncated:false}),
  listObjectVersions:async()=>({versions:[],truncated:true}),
  deleteObjectVersion:async()=>{},
 } as unknown as B2S3;
 await assert.rejects(()=>deletePrefix(fake,"public",`avatars/${U}/`),/truncated version listing without a next key marker/);
});
test("account purge listing fails loudly when B2 omits a continuation token",async()=>{
 const fake={
  listObjects:async()=>({objects:[],truncated:true}),
  listObjectVersions:async()=>({versions:[],truncated:false}),
  deleteObjectVersion:async()=>{},
 } as unknown as B2S3;
 await assert.rejects(()=>deletePrefix(fake,"public",`avatars/${U}/`),/truncated account listing without a continuation token/);
});
