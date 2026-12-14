// B2-backed media processor. All storage access uses the S3-compatible B2 API.
import { inspect } from "./image";
import { classifyKey, isRetryableStatus, retryDelaySeconds } from "./policy";
import { B2S3 } from "./s3";

export interface Env {
  B2_ENDPOINT: string; B2_REGION: string; B2_APPLICATION_KEY_ID: string; B2_APPLICATION_KEY: string;
  B2_PUBLIC_BUCKET: string; B2_PRIVATE_BUCKET: string;
  SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string;
}
class Retryable extends Error {}
export class ConfigError extends Retryable {}
const CHAPTER_MAX = 15 * 1024 * 1024, COVER_MAX = 8 * 1024 * 1024;
const MAX_PIXELS = 80_000_000, HEAD = 256 * 1024, HEAD_MAX = 4 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertEnv(env: Env) {
  const required: (keyof Env)[] = ["B2_ENDPOINT","B2_REGION","B2_APPLICATION_KEY_ID","B2_APPLICATION_KEY","B2_PUBLIC_BUCKET","B2_PRIVATE_BUCKET","SUPABASE_URL","SUPABASE_SERVICE_KEY"];
  const missing = required.filter(k => !env[k]);
  if (missing.length) throw new ConfigError(`Worker misconfigured, missing: ${missing.join(", ")}`);
  if (/YOUR-PROJECT|example\.supabase/i.test(env.SUPABASE_URL)) throw new ConfigError("SUPABASE_URL is still a placeholder");
  if (env.B2_PUBLIC_BUCKET === env.B2_PRIVATE_BUCKET) throw new ConfigError("Public and private B2 buckets must be distinct");
  let endpoint: URL;
  try { endpoint = new URL(env.B2_ENDPOINT); }
  catch { throw new ConfigError("B2_ENDPOINT must be a valid HTTPS B2 endpoint"); }
  if (endpoint.protocol !== "https:") throw new ConfigError("B2 endpoint must use HTTPS");
  if (endpoint.hostname !== `s3.${env.B2_REGION}.backblazeb2.com` || endpoint.pathname !== "/" || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) {
    throw new ConfigError("B2 endpoint and region do not match");
  }
}
export function makeStorage(env: Env) {
  assertEnv(env);
  return new B2S3({ endpoint: env.B2_ENDPOINT, region: env.B2_REGION, keyId: env.B2_APPLICATION_KEY_ID, applicationKey: env.B2_APPLICATION_KEY });
}
const bucketName = (env: Env, isPrivate: boolean) => isPrivate ? env.B2_PRIVATE_BUCKET : env.B2_PUBLIC_BUCKET;
const privateKey = (key: string) => key.startsWith("restricted/");
const rest = (env: Env, path: string, init: RequestInit = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json", ...init.headers } });
async function db<T = unknown>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try { res = await rest(env,path,init); } catch(e) { throw new Retryable(`Supabase unreachable: ${e}`); }
  if (!res.ok) {
    const body=(await res.text().catch(()=> "")).slice(0,300), msg=`Supabase ${init.method ?? "GET"} ${path.split("?")[0]} -> ${res.status} ${body}`;
    if (isRetryableStatus(res.status)) throw new Retryable(msg);
    throw new Error(msg);
  }
  const body=await res.text(); return (body ? JSON.parse(body) : null) as T;
}
async function ratingForSeries(env: Env, id: string): Promise<string|null> {
  const rows=await db<{content_rating:string}[]>(env,`series?id=eq.${id}&select=content_rating`);
  return rows[0]?.content_rating ?? null;
}
async function ratingForAsset(env: Env, key: string): Promise<string|null> {
  const rows=await db<{chapters:{series:{content_rating:string}|null}|null}[]>(env,`chapter_assets?storage_key=eq.${encodeURIComponent(key)}&select=chapters(series(content_rating))`);
  return rows[0]?.chapters?.series?.content_rating ?? null;
}
export function resolveBucket(env: Env, key: string, rating: string|null): string {
  if (rating === "mature" || privateKey(key)) return env.B2_PRIVATE_BUCKET;
  if (rating === "everyone" || rating === "teen") return env.B2_PUBLIC_BUCKET;
  throw new Retryable(`Content rating unresolved or invalid; refusing to guess storage bucket for ${key}`);
}
async function readHead(s3:B2S3,bucket:string,key:string) {
  const meta=await s3.headObject(bucket,key); if(!meta) return null;
  let len=HEAD;
  while(true) {
    const bytes=await s3.getRange(bucket,key,0,len-1); if(!bytes) return null;
    const info=inspect(bytes);
    if(info.status==="need_more" && len<HEAD_MAX && meta.size>len) { len=Math.min(HEAD_MAX,Math.max(len*2,info.needed)); continue; }
    return {info:info.status==="need_more" ? {status:"invalid" as const} : info,size:meta.size};
  }
}
function acceptable(info:ReturnType<typeof inspect>,size:number,max:number,min:number,maxW:number,maxH:number) {
  if(info.status!=="ok") return null;
  if(size>max || info.w<min || info.h<min || info.w>maxW || info.h>maxH || info.w*info.h>MAX_PIXELS) return null;
  return info;
}
async function processChapter(env:Env,s3:B2S3,key:string) {
  const rows=await db<{id:string;chapter_id:string;mime_type:string;processing_status:string}[]>(env,`chapter_assets?storage_key=eq.${encodeURIComponent(key)}&select=id,chapter_id,mime_type,processing_status`);
  const row=rows[0]; if(!row || ["ready","failed"].includes(row.processing_status)) return;
  const rating=await ratingForAsset(env,key), bucket=await resolveBucket(env,key,rating);
  const head=await readHead(s3,bucket,key); if(!head) return;
  const good=acceptable(head.info,head.size,CHAPTER_MAX,100,8000,30000), ok=!!good && good.mime===row.mime_type;
  const patch=ok ? {processing_status:"ready",original_width:good!.w,original_height:good!.h,file_size:head.size,mime_type:good!.mime} : {processing_status:"failed"};
  const updated=await db<unknown[]>(env,`chapter_assets?storage_key=eq.${encodeURIComponent(key)}&processing_status=in.(pending,processing)`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
  if(!ok && updated.length) await deleteAllVersions(s3,bucket,key);
  const all=await db<{processing_status:string}[]>(env,`chapter_assets?chapter_id=eq.${row.chapter_id}&select=processing_status`);
  const gate=`chapters?id=eq.${row.chapter_id}&publication_status=in.(uploading,processing,failed)`;
  if(all.some(x=>x.processing_status==="failed")) await db(env,gate,{method:"PATCH",body:JSON.stringify({publication_status:"failed"})});
  else if(all.length && all.every(x=>x.processing_status==="ready")) await db(env,gate,{method:"PATCH",body:JSON.stringify({publication_status:"draft"})});
}
async function processCover(env:Env,s3:B2S3,job:{id:string;series_id:string;object_key:string;mime_type:string;expected_size:number;created_at:string}) {
  const {id,series_id:seriesId,object_key:key,mime_type:mimeType,expected_size:expectedSize}=job;
  const rating=await ratingForSeries(env,seriesId), bucket=await resolveBucket(env,key,rating);
  const head=await readHead(s3,bucket,key);
  if(!head) {
    if(Date.now()-Date.parse(job.created_at)>2*3600_000) {
      await db(env,`cover_upload_jobs?id=eq.${id}`,{method:"PATCH",body:JSON.stringify({status:"failed",last_error:"Upload object did not arrive within two hours",updated_at:new Date().toISOString()})});
    } else {
      await db(env,`cover_upload_jobs?id=eq.${id}`,{method:"PATCH",body:JSON.stringify({status:"pending",updated_at:new Date().toISOString()})});
    }
    return;
  }
  const good=acceptable(head.info,head.size,COVER_MAX,200,6000,9000);
  if(!good || good.mime!==mimeType || head.size!==Number(expectedSize)) {
    await deleteAllVersions(s3,bucket,key);
    await db(env,`cover_upload_jobs?id=eq.${id}`,{method:"PATCH",body:JSON.stringify({status:"failed",last_error:"Uploaded cover did not match its authorised type, size, or image limits",updated_at:new Date().toISOString()})});
    console.warn(JSON.stringify({evt:"cover_rejected",key})); return;
  }
  const cur=await db<{cover_url:string|null}[]>(env,`series?id=eq.${seriesId}&select=cover_url`);
  if(!cur.length) {
    await deleteAllVersions(s3,bucket,key);
    await db(env,`cover_upload_jobs?id=eq.${id}`,{method:"PATCH",body:JSON.stringify({status:"failed",last_error:"Series no longer exists"})});
    return;
  }
  if(cur[0].cover_url!==key) await db(env,`series?id=eq.${seriesId}`,{method:"PATCH",body:JSON.stringify({cover_url:key})});
  // The series cleanup trigger durably queues the previous cover for version-aware deletion.
  await db(env,`cover_upload_jobs?id=eq.${id}`,{method:"PATCH",body:JSON.stringify({status:"complete",completed_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:null})});
}
async function processKey(env:Env,s3:B2S3,key:string) {
  const kind=classifyKey(key);
  if(kind==="chapter") return processChapter(env,s3,key);
  if(kind==="cover") throw new Error("Cover objects must be processed through their registered cover_upload_jobs row");
  console.warn(JSON.stringify({evt:"unexpected_key",key}));
}
async function deleteAllVersions(s3:B2S3,bucket:string,key:string) {
  let keyMarker:string|undefined, versionMarker:string|undefined, pages=0;
  while (true) {
    const page=await s3.listObjectVersions(bucket,key,keyMarker,versionMarker,500);
    const matches=page.versions.filter(v=>v.key===key);
    for(const v of matches) await s3.deleteObjectVersion(bucket,key,v.versionId);
    if (!page.truncated) break;
    if (!page.keyMarker) throw new Error(`B2 returned a truncated version listing without a next key marker for ${key}`);
    if (page.keyMarker===keyMarker && page.versionIdMarker===versionMarker) throw new Error(`B2 version listing did not advance for ${key}`);
    keyMarker=page.keyMarker;
    versionMarker=page.versionIdMarker;
    if(++pages>100) throw new Error(`Version deletion pagination limit reached for ${key}`);
  }
}
async function runCleanup(env:Env,s3:B2S3) {
  const jobs=await db<{id:number;object_key:string}[]>(env,"rpc/cleanup_due",{method:"POST",body:JSON.stringify({p_limit:100})});
  for(const job of jobs) {
    try {
      const referenced=await db<boolean>(env,"rpc/cleanup_is_referenced",{method:"POST",body:JSON.stringify({k:job.object_key})});
      if(!referenced) {
        const seriesId=job.object_key.replace(/^restricted\//,"").split("/")[0];
        let rating:string|null=null;
        if(UUID.test(seriesId)) rating=await ratingForSeries(env,seriesId);
        const bucket=await resolveBucket(env,job.object_key,rating ?? (privateKey(job.object_key)?"mature":"everyone"));
        await deleteAllVersions(s3,bucket,job.object_key);
      }
      await db(env,"rpc/cleanup_finish",{method:"POST",body:JSON.stringify({p_id:job.id})});
    } catch(e) {
      console.error(JSON.stringify({evt:"cleanup_failed",key:job.object_key,error:String(e)}));
      await db(env,"rpc/cleanup_finish",{method:"POST",body:JSON.stringify({p_id:job.id,p_error:String(e).slice(0,300)})}).catch(()=>{});
    }
  }
  await db(env,"rpc/cleanup_prune",{method:"POST",body:"{}"});
}
async function scanBucket(env:Env,s3:B2S3,bucket:string) {
  const cutoff=Date.now()-24*3600_000; let token:string|undefined,pages=0,seen=0;
  do {
    const page=await s3.listObjects(bucket,"",token,500);
    const old=page.objects.filter(o=>Date.parse(o.lastModified)<cutoff);
    if(old.length) {
      const orphans=await db<string[]>(env,"rpc/orphan_filter",{method:"POST",body:JSON.stringify({p_keys:old.map(o=>o.key)})});
      const set=new Set(orphans);
      for(const o of old) if(set.has(o.key)) await db(env,"rpc/orphan_record",{method:"POST",body:JSON.stringify({p_key:o.key,p_size:o.size,p_uploaded:o.lastModified})});
      const referenced=old.filter(o=>!set.has(o.key)).map(o=>o.key);
      if(referenced.length) await db(env,"rpc/orphan_resolve",{method:"POST",body:JSON.stringify({p_keys:referenced})});
    }
    seen+=page.objects.length;
    if (page.truncated && !page.nextToken) throw new Error(`B2 returned a truncated object listing without a continuation token for ${bucket}`);
    token=page.truncated?page.nextToken:undefined;
    if(++pages>=40) break;
  } while(token);
  console.log(JSON.stringify({evt:"orphan_scan_bucket_done",bucket,pages,seen}));
}
async function runOrphanScan(env:Env,s3:B2S3) {
  await scanBucket(env,s3,env.B2_PUBLIC_BUCKET); await scanBucket(env,s3,env.B2_PRIVATE_BUCKET);
}
async function processPendingAssets(env:Env,s3:B2S3) {
  const rows=await db<{storage_key:string}[]>(env,"chapter_assets?processing_status=in.(pending,processing)&select=storage_key&limit=200");
  for(const row of rows) {
    try { await processKey(env,s3,row.storage_key); }
    catch(e) { console.error(JSON.stringify({evt:"asset_poll_failed",key:row.storage_key,error:String(e)})); if(e instanceof Retryable) throw e; }
  }
}
async function processPendingCovers(env:Env,s3:B2S3) {
  const jobs=await db<{id:string;series_id:string;object_key:string;mime_type:string;expected_size:number;created_at:string}[]>(
    env,"rpc/claim_cover_upload_jobs",{method:"POST",body:JSON.stringify({p_limit:100})});
  for(const job of jobs) {
    try { await processCover(env,s3,job); }
    catch(e) {
      console.error(JSON.stringify({evt:"cover_poll_failed",key:job.object_key,error:String(e)}));
      await db(env,`cover_upload_jobs?id=eq.${job.id}`,{method:"PATCH",body:JSON.stringify({status:"pending",last_error:String(e).slice(0,300),updated_at:new Date().toISOString()})}).catch(()=>{});
      if(e instanceof Retryable) throw e;
    }
  }
}
export async function deletePrefix(s3:B2S3,bucket:string,prefix:string) {
  let keyMarker:string|undefined, versionMarker:string|undefined, pages=0;
  while (true) {
    // ListObjectVersions is intentional: ListObjects omits keys whose latest entry is a delete marker,
    // but older object versions can still exist and must be erased before account deletion.
    const page=await s3.listObjectVersions(bucket,prefix,keyMarker,versionMarker,500);
    for(const version of page.versions) {
      if(!version.key.startsWith(prefix)) continue;
      await s3.deleteObjectVersion(bucket,version.key,version.versionId);
    }
    if(!page.truncated) break;
    if(!page.keyMarker) throw new Error(`B2 returned a truncated account version listing without a next key marker for ${prefix}`);
    if(page.keyMarker===keyMarker && page.versionIdMarker===versionMarker) throw new Error(`B2 account version listing did not advance for ${prefix}`);
    keyMarker=page.keyMarker;
    versionMarker=page.versionIdMarker;
    if(++pages>100) throw new Error("Account purge version listing exceeded safety limit");
  }
}
async function stillDue(env:Env,id:string) {
  const rows=await db<{user_id:string}[]>(env,`account_deletion_requests?select=user_id&user_id=eq.${id}&scheduled_for=lte.${encodeURIComponent(new Date().toISOString())}`);
  return rows.length===1;
}
export async function runAccountPurge(env:Env,s3:B2S3,limit=20): Promise<number> {
  const due=await db<{user_id:string;ticket_ids:string[]}[]>(env,"rpc/accounts_due_for_deletion",{method:"POST",body:JSON.stringify({p_limit:limit})});
  let done=0;
  for(const a of due) {
    try {
      if(!UUID.test(a.user_id) || !(a.ticket_ids??[]).every(t=>UUID.test(t))) throw new Error("Unexpected account/ticket id format");
      if(!await stillDue(env,a.user_id)) continue;
      await deletePrefix(s3,env.B2_PUBLIC_BUCKET,`avatars/${a.user_id}/`);
      await deletePrefix(s3,env.B2_PUBLIC_BUCKET,`banners/${a.user_id}/`);
      for(const t of a.ticket_ids??[]) await deletePrefix(s3,env.B2_PRIVATE_BUCKET,`restricted/support/${t}/`);
      // Auth deletion happens only after storage erasure has completed and the request remains due.
      if(!await stillDue(env,a.user_id)) continue;
      const res=await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${a.user_id}`,{method:"DELETE",headers:{apikey:env.SUPABASE_SERVICE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_KEY}`}});
      if(!res.ok && res.status!==404) throw new Error(`Auth delete failed: ${res.status}`);
      done++;
    } catch(e) { console.error(JSON.stringify({evt:"account_purge_failed",user:a.user_id,error:String(e).slice(0,300)})); }
  }
  return done;
}
export default {
  async scheduled(event:ScheduledController,env:Env) {
    const s3=makeStorage(env);
    if(event.cron==="0 3 * * *") { await runOrphanScan(env,s3); return; }
    const results=await Promise.allSettled([
      db(env,"rpc/run_scheduled_jobs",{method:"POST",body:"{}"}),
      processPendingAssets(env,s3), processPendingCovers(env,s3),
      runCleanup(env,s3), runAccountPurge(env,s3),
    ]);
    const failed=results.find(r=>r.status==="rejected") as PromiseRejectedResult|undefined;
    if(failed) throw failed.reason;
  },
};
