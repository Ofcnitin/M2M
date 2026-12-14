import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAPTER_KEY, COVER_KEY, classifyKey, bucketKindForKey, seriesIdFromKey, isRetryableStatus, retryDelaySeconds } from "../src/policy";
import { assertEnv, makeStorage, resolveBucket } from "../src/index";

const SERIES="10000000-0000-0000-0000-000000000001";
const CHAPTER="20000000-0000-0000-0000-000000000001";
const ASSET="30000000-0000-0000-0000-000000000001";
const chapterKey=(restricted=false)=>`${restricted?"restricted/":""}${SERIES}/${CHAPTER}/${ASSET}.png`;
const coverKey=(restricted=false)=>`${restricted?"restricted/":""}${SERIES}/cover/${ASSET}.png`;
const env={
 B2_ENDPOINT:"https://s3.eu-central-003.backblazeb2.com",B2_REGION:"eu-central-003",
 B2_APPLICATION_KEY_ID:"test-key-id",B2_APPLICATION_KEY:"test-application-key",
 B2_PUBLIC_BUCKET:"m2m-media",B2_PRIVATE_BUCKET:"m2m-media-private",
 SUPABASE_URL:"https://db.test",SUPABASE_SERVICE_KEY:"service-test",
};

test("key classification remains compatible with app-issued keys",()=>{
 assert.equal(classifyKey(chapterKey()),"chapter"); assert.equal(classifyKey(chapterKey(true)),"chapter");
 assert.equal(classifyKey(coverKey()),"cover"); assert.equal(classifyKey("not/a/key.png"),"unexpected");
 assert.equal(seriesIdFromKey(chapterKey()),SERIES); assert.equal(seriesIdFromKey(coverKey(true)),SERIES);
 assert.equal(bucketKindForKey(chapterKey()),"public"); assert.equal(bucketKindForKey(chapterKey(true)),"private");
 assert.ok(CHAPTER_KEY.test(chapterKey())); assert.ok(COVER_KEY.test(coverKey()));
});
test("retry classification and bounded backoff",()=>{
 for(const s of [500,503,429,408]) assert.equal(isRetryableStatus(s),true);
 for(const s of [400,404]) assert.equal(isRetryableStatus(s),false);
 assert.equal(retryDelaySeconds(0),5); assert.equal(retryDelaySeconds(1),10); assert.equal(retryDelaySeconds(99),300);
});
test("B2 processor requires complete credentials and separate buckets",()=>{
 assert.doesNotThrow(()=>assertEnv(env));
 assert.throws(()=>assertEnv({...env,B2_PRIVATE_BUCKET:"m2m-media"}),/distinct/);
 assert.throws(()=>assertEnv({...env,B2_ENDPOINT:"http://s3.eu-central-003.backblazeb2.com"}),/HTTPS/);
 assert.throws(()=>assertEnv({...env,B2_ENDPOINT:"not a URL"}),/valid HTTPS/);
 assert.throws(()=>assertEnv({...env,B2_REGION:"us-west-001"}),/do not match/);
 assert.throws(()=>assertEnv({...env,B2_APPLICATION_KEY:""}),/B2_APPLICATION_KEY/);
 assert.throws(()=>assertEnv({...env,SUPABASE_URL:"https://YOUR-PROJECT.supabase.co"}),/placeholder/);
});
test("storage factory creates the B2 S3 client only after validating config",()=>{
 const client=makeStorage(env);
 assert.ok(client);
});

test("storage bucket selection fails closed for unknown ratings",()=>{
 assert.equal(resolveBucket(env,chapterKey(true),"mature"),"m2m-media-private");
 assert.equal(resolveBucket(env,chapterKey(),"everyone"),"m2m-media");
 assert.equal(resolveBucket(env,chapterKey(),"teen"),"m2m-media");
 assert.throws(()=>resolveBucket(env,chapterKey(),"unknown"),/unresolved or invalid/);
 assert.equal(resolveBucket(env,chapterKey(true),null),"m2m-media-private");
});
