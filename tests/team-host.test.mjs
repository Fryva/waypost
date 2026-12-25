import './host-home.mjs';
import {nativeUsage} from '../scripts/native-usage.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { reduceTeamEvent } from '../scripts/team-state.mjs';
import { routingDigest } from '../scripts/model-routing.mjs';
import { createProtocolRoleSuite,formatProtocolTrial } from '../scripts/team-role-suite.mjs';
import { createTeamHost, validateBoundedUsageReceipt } from '../scripts/team-host.mjs';
import { createImplementSuite,formatImplementTrial } from '../scripts/team-implement-suite.mjs';
import { validatePolicy } from '../scripts/team.mjs';
import { setRunBudget, readRunBudget, runBudgetStatus } from '../scripts/run-budget.mjs';
import { createNativeEndpoint as realEndpoint, createNativeModelInventoryEndpoint as realInventoryEndpoint } from '../scripts/team-transport.mjs';
import { stopOwnedRuntime, serializeOwnedRuntimeStopProof } from '../scripts/team-owned-runtime.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
function fixture(t,options={}) {
 const root=realpathSync(mkdtempSync(join(tmpdir(),'wp-host-')));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const ownerToken='a'.repeat(64),owner=join(root,'owner.json'),collector=join(root,'collector.json'),endpoint=join(root,'endpoint.json');
 writeFileSync(owner,JSON.stringify({protocol:1,role:'owner',token:ownerToken}),{mode:0o600});
 const model={provider:'openai',model_id:'model',reasoning:'low',model_revision:1,resolved:true,evidence:{kind:'self-declared',source:'fixture',observed_at:new Date().toISOString()}};
 const team={id:'team',epoch:0,policy:{revision:1},participants:{participant:{id:'participant',incarnation:'incarnation',model}},work:{},runtime_requests:{}};
 const participantCredential=join(root,'participant.json');writeFileSync(participantCredential,JSON.stringify({protocol:1,role:'participant',participant:'participant',incarnation:'incarnation',token:'b'.repeat(64)}),{mode:0o600});
 team.participants.participant.credential_hash=sha('b'.repeat(64));team.messages=[];team.deliveries={};
 const state={owner_hash:sha(ownerToken),teams:{team},collectors:{}};const calls=[],requests=[],accepted=new Map(),answers=[];let revision=0,failOnce=options.failOnce;
 const load=()=>({state:structuredClone(state),revision,requests:[...accepted].map(([key,entry])=>({key,actor:entry.command.actor}))});
 const mutate=(_root,request,_reducer,hooks)=>{
  hooks.authorize(state);const c=request.command;calls.push(c.type);requests.push(structuredClone(request));
  if(failOnce===c.type){failOnce=null;throw new Error('interrupted '+c.type);}
  if(accepted.has(request.key)){const prior=accepted.get(request.key);assert.deepEqual(c,prior.command);return {result:prior.result,revision,replayed:true};}
  revision++;
  if(c.type.startsWith('subscription-')||c.type==='native-identity-capture-v2'||c.type==='native-calibration-cohort-open-v2'||c.type.startsWith('native-model-inventory-')){const next=reduceTeamEvent(state,c);Object.assign(team,next.state.teams.team);Object.assign(state,next.state);state.teams.team=team;const result=next.result;accepted.set(request.key,{command:structuredClone(c),result});return {result,revision};}
  if(options.deferredType===c.type)return {result:{deferred:true},revision};
  if(c.type==='quota-capture-v1'){team.participants[c.observation.participant].quota_observation=c.observation;team.status='handover';}
  if(c.type==='begin-handover-v1')team.handover={old_leader:team.leader,old_epoch:team.epoch,target_epoch:team.epoch+1,acks:{},adoptions:{}};
  if(c.type==='quiesce-capture-v1')team.handover.acks[c.participant_id]={stopped:c.stopped,evidence_digest:c.evidence_digest};
  if(c.type==='native-binding-v1')team.participants[c.participant_id].native_binding=c.binding;
  if(c.type==='participant-host-register-v1')team.participants[c.participant_id].host_binding=c.binding;
  if(c.type==='collector-register-v1')state.collectors[c.collector.id]={...c.collector,team:'team'};
  if(c.type==='runtime-request-v1')team.runtime_requests[c.nonce]={participant:c.participant_id,action:c.action,consumed:false};
  if(c.type==='runtime-consume-v1')team.runtime_requests[c.nonce].consumed=true;
  if(c.type==='delivery-consume-v1')team.deliveries[c.nonce]={nonce:c.nonce,message_id:c.message_id,participant:c.participant_id,incarnation:team.participants[c.participant_id].incarnation,epoch:c.epoch,native_id:c.native_id,state:'dispatching'};
  if(c.type==='delivery-capture-v1'){const delivery=team.deliveries[c.nonce];delivery.state=c.outcome==='uncertain'?'uncertain':'received';if(c.outcome!=='uncertain')Object.assign(delivery,{native_id:c.native_id,output:c.output,output_digest:c.output_digest,actual_model:c.actual_model,received_at:c.at});}
  if(c.type==='send')answers.push({key:request.key,...structuredClone(c)});
  if(c.type==='ack')team.messages.find(m=>m.id===c.message).ack={at:c.at};
  if(c.type==='runtime-capture-v1'){team.runtime_requests[c.nonce].captured=true;team.participants[team.runtime_requests[c.nonce].participant].model=c.model;}
  if(c.type==='handover-accept-v1'){team.leader=team.candidate;team.candidate=null;team.status='active';team.epoch++;}
  const result={type:c.type};accepted.set(request.key,{command:structuredClone(c),result});return {result,revision};
 };
 let metadataReads=0,nativeCreated=0;
 const native=async(_descriptor,nativeOptions={})=>{
  const nativeId=options.freshNativeEachCall?'owned-native-'+(++nativeCreated):'owned-native';let endpointMetadataReads=0,endpointClosed=false;
  calls.push('native-create');
  return {native_id:nativeId,usage_counter_schema:options.openCodeProbe?'opencode-native-normalized-step-total-v1':'codex-thread-cumulative-total-v1',owns_process:true,async inspectContext(){return {verified:options.nativeProbe===true,...(options.evaluation?{observed_model:{provider:'openai',model_id:'model',reasoning:'low'},effective_surface_digest:options.surfaceDigest?.()||'c'.repeat(64)}:{})};},async captureAccountingMetadata(){calls.push('metadata-read');const readIndex=options.freshNativeEachCall?endpointMetadataReads++:metadataReads++;if(options.metadataPostFailure&&readIndex>0)throw new Error('not-a-public-error');return {provider:'openai',origin:null,account:null,sku:null,mode:'unknown',paid_fallback:'unknown',provenance:'native-runtime',auth_method:null,credit_availability:'unknown',observed_at:new Date().toISOString(),account_generation:options.initialMetadataUnstable?1:0,consistent:!options.initialMetadataUnstable||readIndex>0};},async send(prompt,invocation){calls.push('native-send');if(options.failure)throw new Error('timeout');const result={invocation_id:invocation.id,output:invocation.purpose==='calibration'&&typeof options.trialAnswer==='function'?await options.trialAnswer(prompt,invocation):options.nativeProbe?prompt.split(' ').at(-1):invocation.id,usage_span:options.nativeProbe?{schema:options.openCodeProbe?'opencode-native-normalized-step-total-v1':'codex-thread-cumulative-total-v1',native_id:nativeId,turn_id:'probe-turn',coverage:options.partialUsage?'partial':'complete',before:'0',after:'30',actual_tokens:'30'}:undefined,native_id:nativeId,actualModel:{provider:options.actualProvider?.()||options.provider||'openai',model_id:'model',reasoning:'low'},context_manifest:{id:options.freshNativeEachCall?'ctx-'+nativeCreated:'ctx',native_id:nativeId,fresh:true,read_only:true,fresh_review_verified:options.evaluation?false:!options.isolationFailure,...(options.evaluation?{evaluation_isolation_verified:!options.isolationFailure}:{}),model_provider_is_billing_route:options.billingRoute||false}};if(options.nativeProfile){result.actualModel.observed_at=new Date().toISOString();Object.assign(result.context_manifest,{harness:options.openCodeProbe?'opencode':'codex',version:options.openCodeProbe?'1.18.33':'unknown',version_provenance:options.openCodeProbe?'native-health':'unverified',cwd:root,mode:'read-only',isolation:'read-only',tools:[],author_contexts:[],author_history_inherited:false,provenance:'adapter-isolated',initial_instructions_digest:'a'.repeat(64)});}
    if(options.nativeReceiptFailure){const {output,...receipt}=result;throw Object.assign(new Error('private output is not a public receipt'),{code:'native-answer-budget',native_receipt:receipt});}return result;},evaluationEvidence(){return {closed:endpointClosed,violation:options.lateEvaluationViolation?'native-evaluation-late-callback':null,binding:nativeOptions.evaluation?.binding};},close(){calls.push('native-close');},...(options.stopWait||options.evaluation?{async stopAndWait(){calls.push('native-stop-wait');await options.stopWait?.();endpointClosed=true;calls.push('native-stopped');return {stopped:true,native_id:nativeId,owned_processes:1,process_group_closed:true};}}:{})};
 };
 const dependencies={load,mutate,createNativeEndpoint:native,runBudgetPath:join(root,'no-run-budget.json'),...options.dependencies};
 const host=createTeamHost({authorityRoot:root,projectRoot:root,vaultPath:options.vaultPath?root:undefined,team:'team',ownerCredential:owner,collectorPath:collector,endpointPath:endpoint,leaderEndpointPath:endpoint,participant:'participant',participantCredential},dependencies);
 return {root,host,team,state,calls,endpoint,collector,requests,answers,dependencies};
}
test('host bootstrap persists private collector and endpoint with owner registration',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 assert.equal(f.calls[0],'collector-register-v1');assert.ok(existsSync(f.collector));assert.equal(JSON.parse(readFileSync(f.endpoint)).participant,'participant');
 await f.host.bootstrap();assert.equal(f.calls.filter(x=>x==='collector-register-v1').length,1);
});
test('explicit participant host registration stores credential locator privately and binds immutable manifest',async t=>{
 const f=fixture(t,{vaultPath:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await f.host.registerParticipantHost();const binding=f.team.participants.participant.host_binding;
 const manifest=JSON.parse(readFileSync(binding.host_file));assert.equal(manifest.participant,'participant');assert.equal(manifest.incarnation,'incarnation');
 assert.ok(manifest.participant_credential_file.endsWith('participant.json'));assert.equal(JSON.stringify(binding).includes('token'),false);
 await f.host.registerParticipantHost();assert.equal(f.calls.filter(x=>x==='participant-host-register-v1').length,2);
 await assert.rejects(async()=>f.host.registerParticipantHost({participantCredentialFile:f.collector}),/credential-binding|invalid-credential|actor/);
});
test('runtime consumption precedes native launch and send; capture pins observed model',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await f.host.inspect({action:'coordinate:exact-key',nonce:'nonce1'});
 assert.deepEqual(f.calls.slice(2),['runtime-request-v1','runtime-consume-v1','native-create','native-send','runtime-capture-v1','native-close']);
 assert.equal(f.team.participants.participant.model.evidence.action,'coordinate:exact-key');
 assert.equal(f.team.participants.participant.model.evidence.kind,'adapter-observed');
 await f.host.inspect({action:'coordinate:exact-key',nonce:'nonce1'});assert.equal(f.calls.filter(x=>x==='native-send').length,1);
});
test('host invocation waits for confirmed endpoint shutdown before returning',async t=>{
 let release;const closure=new Promise(r=>release=r);const f=fixture(t,{stopWait:()=>closure});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 let returned=false;const result=f.host.inspect({action:'shutdown-proof',nonce:'shutdown'}).then(()=>returned=true);
 await new Promise(r=>setImmediate(r));assert.equal(returned,false);assert.ok(f.calls.includes('native-stop-wait'));
 release();await result;assert.equal(returned,true);assert.ok(f.calls.includes('native-stopped'));assert.equal(f.calls.includes('native-close'),false);
});
test('simultaneous public host operations cannot bypass the first callback drain',async t=>{
 let release;const closure=new Promise(r=>release=r),f=fixture(t,{stopWait:()=>closure});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const first=f.host.inspect({action:'first',nonce:'first'});
 await assert.rejects(f.host.inspect({action:'second',nonce:'second'}),/host-operation-busy/);
 await new Promise(r=>setImmediate(r));release();await first;assert.equal(f.calls.filter(x=>x==='native-send').length,1);
});
test('a publication-deferred consumption cannot trigger external inference',async t=>{
 const f=fixture(t,{deferredType:'runtime-consume-v1'});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await assert.rejects(f.host.inspect({action:'coordinate:exact-key',nonce:'deferred'}),/deferred-no-external-dispatch/);
 assert.equal(f.calls.includes('native-create'),false);assert.equal(f.calls.includes('native-send'),false);
});
test('failed invocation remains consumed and cannot be dispatched again after restart',async t=>{
 const f=fixture(t,{failure:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await assert.rejects(f.host.inspect({action:'work',nonce:'nonce2'}),/timeout/);
 assert.equal(f.team.runtime_requests.nonce2.consumed,true);
 await assert.rejects(f.host.inspect({action:'work',nonce:'nonce2'}),{code:'host-runtime-outcome-uncertain-no-retry'});
 assert.equal(f.calls.filter(x=>x==='native-send').length,1);
});
test('billing-route metadata cannot mint model authorship; personal sessions cannot be imported',async t=>{
 const f=fixture(t,{billingRoute:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await assert.rejects(f.host.inspect({action:'work',nonce:'nonce3'}),{code:'host-runtime-authorship-unverified'});
 assert.equal(f.calls.includes('runtime-capture-v1'),false);
 const g=fixture(t);await assert.rejects(g.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'opencode',cwd:g.root,native_id:'personal'}}),{code:'host-personal-session-import-forbidden'});
});

test('relay delivers addressed messages in one owned context with consume before send',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 f.team.messages=[{id:'message1',recipient:'participant',incarnation:'incarnation',epoch:0,kind:'question',sender:'participant',payload:{text:'first'}},{id:'message2',recipient:'participant',incarnation:'incarnation',epoch:0,kind:'question',sender:'participant',payload:{text:'second'}}];
 const result=await f.host.relay({limit:2,maxPolls:2,pollMs:0});assert.equal(result.delivered,2);
 assert.equal(f.calls.filter(x=>x==='native-create').length,1);assert.equal(f.calls.filter(x=>x==='native-send').length,2);
 for(let i=0;i<f.calls.length;i++)if(f.calls[i]==='native-send')assert.equal(f.calls[i-1],'delivery-consume-v1');
 assert.equal(f.calls.filter(x=>x==='send').length,2);assert.equal(f.team.messages.every(m=>m.ack),true);
});
for(const failedType of ['send','ack'])test('captured relay resumes durable answer after interrupted '+failedType+' without inference',async t=>{
 const f=fixture(t,{failOnce:failedType});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 f.team.messages=[{id:'cached-source',recipient:'participant',incarnation:'incarnation',epoch:0,kind:'question',sender:'participant',payload:{text:'bounded question'}}];
 await assert.rejects(f.host.relay({limit:1,maxPolls:1,pollMs:0}),new RegExp('interrupted '+failedType));
 const delivery=Object.values(f.team.deliveries)[0];assert.equal(delivery.state,'received');assert.equal(delivery.output,delivery.nonce);assert.ok(delivery.received_at);assert.equal(f.team.messages[0].ack,undefined);
 const nativeCalls=f.calls.filter(x=>x.startsWith('native-')).length;
 const recovered=await f.host.relay({limit:1,maxPolls:1,pollMs:0});assert.equal(recovered.recovered,1);assert.equal(recovered.delivered,1);assert.equal(recovered.native_id,null);
 assert.equal(f.calls.filter(x=>x.startsWith('native-')).length,nativeCalls);assert.equal(f.calls.filter(x=>x==='native-send').length,1);
 assert.equal(f.answers.length,1);assert.equal(f.answers[0].payload.text,delivery.output);assert.equal(f.answers[0].reply_to,'cached-source');assert.ok(f.team.messages[0].ack);
 const answerRequests=f.requests.filter(r=>r.command.type==='send');assert.equal(answerRequests.length,failedType==='send'?2:1);assert.ok(answerRequests.every(r=>r.key==='relay-answer-'+delivery.nonce));
 const ackRequests=f.requests.filter(r=>r.command.type==='ack');assert.ok(ackRequests.every(r=>r.key==='relay-ack-'+delivery.nonce));assert.ok(ackRequests.every(r=>Math.abs(Date.now()-Date.parse(r.command.at))<30000));
});
test('uncertain relay invocation never redelivers consumed source message',async t=>{
 const f=fixture(t,{failure:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 f.team.messages=[{id:'message1',recipient:'participant',incarnation:'incarnation',epoch:0,kind:'question',sender:'participant',payload:{}}];
 await assert.rejects(f.host.relay({limit:1,maxPolls:1,pollMs:0}),/timeout/);
 assert.equal(Object.values(f.team.deliveries)[0].state,'uncertain');
 const retry=await f.host.relay({limit:1,maxPolls:1,pollMs:0});assert.equal(retry.delivered,0);assert.equal(f.calls.filter(x=>x==='native-send').length,1);
});

test('review refuses missing native isolation proof before requesting or consuming verdict',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 f.team.leader='participant';f.team.work.work={result:{target_digest:'a'.repeat(64)},criteria_digest:'b'.repeat(64)};
 await assert.rejects(f.host.review({workId:'work',nonce:'review1'}),{code:'host-independent-context-unverified'});
 assert.equal(f.calls.includes('review-request-v1'),false);assert.equal(f.calls.includes('review-consume-v1'),false);
 assert.equal(f.calls.at(-1),'native-close');
});

test('routed dispatch without installed bounded usage callback refuses before authority or native work',async t=>{
 const f=fixture(t);
 await assert.rejects(f.host.dispatchRouted({workId:'work',invocationId:'attempt1'}),{code:'host-bounded-provider-usage-unavailable'});
 assert.deepEqual(f.calls,[]);
});
test('routing grant installation cannot turn client JSON records into collector-proven evidence',async t=>{
 const f=fixture(t);await f.host.bootstrap();
 const manifest={protocol:1,goal:'bounded edit',base:'b'.repeat(40),domain:'coding',task_class:'bounded-edit',criteria_digest:'a'.repeat(64),paths:['a.txt'],tools:[],isolation:'worktree',input_tokens:100,output_tokens:100,attempts:1,budget:{currency:'USD-micro',max_units:'100',reserved_control_units:'10'},capability:{benchmark:'suite',revision:'1',criteria_digest:'b'.repeat(64),min_passes:1},safety:{bounded:true,reversible:true,architecture:false,security:false,migration:false,publication:false,data_loss:false}};
 assert.throws(()=>f.host.installRoutingGrant({manifest,verifiedEvidence:new Map([['participant',{trusted:true}]])}),/provenance|collector/);
 assert.equal(f.calls.includes('routing-grant-capture-v1'),false);assert.equal(f.calls.includes('native-create'),false);
});

test('persisted native binding refuses changed endpoint descriptor before any native invocation',async t=>{
 const f=fixture(t),descriptor={managed:true,harness:'codex',cwd:f.root,mode:'read-only'};
 await f.host.bootstrap({participant:'participant',descriptor});
 assert.equal(f.calls.filter(x=>x==='native-binding-v1').length,1);
 assert.equal(f.team.participants.participant.native_binding.endpoint_file,f.endpoint);
 await f.host.bootstrap({participant:'participant',descriptor});
 assert.equal(f.calls.filter(x=>x==='native-binding-v1').length,1);
 const file=JSON.parse(readFileSync(f.endpoint,'utf8'));file.descriptor.model_id='different-model';writeFileSync(f.endpoint,JSON.stringify(file));
 await assert.rejects(f.host.inspect({action:'work',nonce:'binding-nonce'}),{code:'host-authority-native-binding-mismatch'});
 assert.equal(f.calls.includes('native-create'),false);assert.equal(f.calls.includes('runtime-request-v1'),false);
});

test('bounded invoice is exact-bound to invocation, billing route, provider quote and exclusive allocation',()=>{
 const route={endpoint:'https://fixture.invalid',account:'fixture-account',sku:'fixture-sku',mode:'metered',pool:'fixture-pool'};
 const evidence={route,liability:{quote_id:'quote1'},quota:{allocation_id:'allocation1'}};
 const grant={route_digest:routingDigest(route),quote_id:'quote1',allocation_id:'allocation1'};
 const invocation={id:'invocation1',max_units:'100'};
 const usage={actual_units:'80',provider_invocation_id:'invoice1',invocation_id:invocation.id,...grant};
 assert.deepEqual(validateBoundedUsageReceipt({usage,invocation,grant,evidence}),{actual_units:'80',provider_invocation_id:'invoice1'});
 for(const field of ['invocation_id','route_digest','quote_id','allocation_id'])assert.throws(()=>validateBoundedUsageReceipt({usage:{...usage,[field]:'foreign'},invocation,grant,evidence}),{code:'host-billing-receipt-binding-mismatch'});
 assert.throws(()=>validateBoundedUsageReceipt({usage:{...usage,actual_units:'101'},invocation,grant,evidence}),{code:'host-bounded-usage-receipt-required'});
 assert.throws(()=>validateBoundedUsageReceipt({usage,invocation,grant,evidence:{...evidence,quota:{allocation_id:'foreign'}}}),{code:'host-billing-receipt-binding-mismatch'});
});


function quotaFixtureState(f){
 f.team.quota_policy={protocol:1,automatic_redistribution:true};f.team.leader='participant';f.team.candidate='successor';f.team.status='handover';
 f.team.participants.successor={id:'successor',incarnation:'successor-inc',model:structuredClone(f.team.participants.participant.model)};
}
function exhaustedQuota(request){
 const ms=Date.now();return {protocol:1,...request,route:{endpoint:'https://fixture.invalid/quota',account:'fixture-account',sku:'fixture-sku',mode:'api',pool:'fixture-pool',model:request.model},status:'exhausted',available_calls:0,provider_confirmed:true,evidence_kind:'provider-quota',reason:'provider-quota-exhausted',scope:'provider-account-model',observation_id:'provider-observation',source:'https://fixture.invalid/quota',observed_at:new Date(ms).toISOString(),expires_at:new Date(ms+60000).toISOString()};
}
test('host renews expiring positive permission before native inference and blocks failed renewal',async t=>{
 for(const reject of [false,true]){
  let reads=0;
  const f=fixture(t,{dependencies:{observeProviderQuota:({descriptor,...request})=>{
   reads++;if(reject)throw new Error('metadata-unavailable');
   return {...exhaustedQuota(request),status:'available',available_calls:1,reason:'provider-quota-available'};
  }}});
  await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
  f.team.quota_policy={protocol:1,automatic_redistribution:true};
  const p=f.team.participants.participant,model={provider:p.model.provider,model_id:p.model.model_id,reasoning:p.model.reasoning};
  p.quota_observation={...exhaustedQuota({participant:p.id,incarnation:p.incarnation,model_revision:p.model.model_revision,model}),status:'available',available_calls:1,reason:'provider-quota-available',expires_at:new Date(Date.now()+1000).toISOString()};
  if(reject){await assert.rejects(f.host.inspect({action:'fresh',nonce:'fresh'}),/metadata-unavailable/);assert.equal(f.calls.includes('native-send'),false);}
  else{await f.host.inspect({action:'fresh',nonce:'fresh'});assert.ok(f.calls.indexOf('quota-capture-v1')<f.calls.indexOf('native-send'));}
  assert.equal(reads,1);
 }
});
test('default quota observation refuses an unbound execution identity before inference',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});quotaFixtureState(f);
 await assert.rejects(f.host.observeQuota(),/quota-native-execution-identity-unverified/);
 assert.equal(f.calls.includes('native-create'),false);assert.equal(f.calls.includes('quota-capture-v1'),false);
});
test('confirmed quota exhaustion is persisted with safe capability blocker and no inference',async t=>{
 const f=fixture(t,{dependencies:{observeProviderQuota:({descriptor,...request})=>exhaustedQuota(request)}});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});quotaFixtureState(f);
 const result=await f.host.observeQuota();assert.equal(result.redistribution_required,true);assert.equal(result.redistribution_blocker,'host-nonbillable-handover-capability-unavailable');
 assert.equal(f.team.participants.participant.quota_observation.status,'exhausted');assert.equal(f.calls.includes('begin-handover-v1'),false);assert.equal(f.calls.includes('native-create'),false);
});
test('default stop refuses legacy routed consumption with no whole-operation ledger',async t=>{
 const f=fixture(t,{vaultPath:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});f.host.registerParticipantHost();quotaFixtureState(f);
 f.team.work.legacy={id:'legacy',worker:'participant',epoch:0,status:'uncertain',invocation_id:'legacy-charge'};
 f.state.invocations={'legacy-charge':{id:'legacy-charge',team:'team',epoch:0,state:'settled',work_id:'legacy'}};
 await assert.rejects(f.host.driveQuotaHandover(),/historical-consumption-stop-unconfirmed/);
 assert.equal(f.calls.includes('quiesce-capture-v1'),false);assert.equal(f.calls.includes('native-create'),false);
});
test('quota driver requires bound stop proofs before retained work adoption without old leader inference',async t=>{
 let f;const events=[],proofs=[];
 const candidate={inspect(){throw new Error('driver must delegate candidate acknowledgement');},async acknowledgeHandover(fields){events.push(fields);assert.ok(f.team.handover.acks.participant.stopped);assert.ok(f.team.handover.acks.worker.stopped);if(fields.accept){f.team.leader='successor';f.team.status='active';f.team.epoch++;}}};
 const worker={async acknowledgeAdoption(fields){events.push({adoption:fields.workId});}};
 f=fixture(t,{dependencies:{async stopOwnedParticipant({team,participant,epoch}){proofs.push({team,participant:participant.id,incarnation:participant.incarnation,epoch});return {stopped:true,participant:participant.id,incarnation:participant.incarnation,epoch,evidence_digest:'a'.repeat(64)};},resolveParticipantHost:id=>id==='successor'?candidate:worker}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});quotaFixtureState(f);
 f.team.participants.worker={id:'worker',incarnation:'worker-inc',model:structuredClone(f.team.participants.participant.model)};f.team.work.retained={id:'retained',worker:'worker',status:'submitted'};
 const result=await f.host.driveQuotaHandover();assert.deepEqual(result,{redistributed:true,leader:'successor',epoch:1});
 assert.deepEqual(proofs,[{team:'team',participant:'participant',incarnation:'incarnation',epoch:0},{team:'team',participant:'worker',incarnation:'worker-inc',epoch:0}]);
 assert.deepEqual(events,[{workId:'retained'},{adoption:'retained'},{accept:true}]);assert.equal(f.calls.includes('native-create'),false);assert.equal(f.calls.filter(x=>x==='quiesce-capture-v1').length,2);
});
test('quota driver resolves a registered successor with its actual credential without resolver injection',async t=>{
 const f=fixture(t,{vaultPath:true,dependencies:{stopOwnedParticipant:({participant,epoch})=>({stopped:true,participant:participant.id,incarnation:participant.incarnation,epoch,evidence_digest:'a'.repeat(64)})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});quotaFixtureState(f);
 f.team.participants.successor.credential_hash=sha('c'.repeat(64));
 const pc=join(f.root,'successor-credential.json');writeFileSync(pc,JSON.stringify({protocol:1,role:'participant',participant:'successor',incarnation:'successor-inc',token:'c'.repeat(64)}),{mode:0o600});
 const candidate=createTeamHost({authorityRoot:f.root,projectRoot:f.root,vaultPath:f.root,team:'team',hostDir:f.root,ownerCredential:join(f.root,'owner.json'),collectorPath:join(f.root,'successor-collector.json'),endpointPath:join(f.root,'successor-endpoint.json'),participant:'successor',participantCredential:pc},f.dependencies);
 await candidate.bootstrap({participant:'successor',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});candidate.registerParticipantHost();
 const result=await f.host.driveQuotaHandover();assert.equal(result.redistributed,true);assert.equal(result.leader,'successor');
 const acceptance=f.requests.find(x=>x.command.type==='handover-accept-v1');assert.equal(acceptance.command.actor,'successor');assert.equal(acceptance.command.incarnation,'successor-inc');
});
for(const mismatch of ['stopped','participant','incarnation','epoch','evidence_digest'])test('quota driver refuses uncertain or misbound stop proof: '+mismatch,async t=>{
 let resolutions=0;const proof={stopped:true,participant:'participant',incarnation:'incarnation',epoch:0,evidence_digest:'a'.repeat(64)};
 proof[mismatch]=mismatch==='stopped'?false:mismatch==='epoch'?1:mismatch==='evidence_digest'?'':'foreign';
 const f=fixture(t,{dependencies:{stopOwnedParticipant:async()=>proof,resolveParticipantHost:()=>{resolutions++;throw new Error('candidate must not be contacted');}}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});quotaFixtureState(f);
 await assert.rejects(f.host.driveQuotaHandover(),{code:'host-bound-owned-process-stop-required'});
 assert.equal(resolutions,0);assert.equal(f.calls.includes('quiesce-capture-v1'),false);assert.equal(f.calls.includes('native-create'),false);assert.equal(f.team.status,'handover');
});

test('subscription mode refuses unsupported execution-context accounting before injected native launch',async t=>{
 const f=fixture(t);await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 f.team.accounting={protocol:1,mode:'subscription-tokens',revision:1};const calls=f.calls.length;
 await assert.rejects(f.host.inspect({action:'identity',nonce:'subscription-probe'}),{code:'host-subscription-execution-context-collector-unavailable'});
 assert.equal(f.calls.length,calls);assert.equal(f.calls.includes('native-create'),false);
});

async function budgetFixture(t,caps){
 const f=fixture(t,{nativeProbe:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 if(caps)await setRunBudget({path:f.dependencies.runBudgetPath,name:'fixture',caps,reason:'test'});
 return f;
}
test('run budget: an exhausted schema refuses before the endpoint starts and appends no event',async t=>{
 const f=await budgetFixture(t,{'codex-thread-cumulative-total-v1':'30'});
 const before=f.calls.length;
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'over',estimateTokens:'40',maxTokens:'100'}),e=>e.code==='run-budget-exhausted'&&e.message.includes('codex-thread-cumulative-total-v1')&&e.message.includes('cap 30')&&e.message.includes('remaining 30'));
 assert.deepEqual(f.calls.slice(before),[],'no endpoint, no allocation-update, no reserve');
 assert.equal(readRunBudget(f.dependencies.runBudgetPath).entries.length,0);
});
test('run budget: an admitted call is derived from its invocation, so settling it counts the charge',async t=>{
 const f=await budgetFixture(t,{'codex-thread-cumulative-total-v1':'100'});
 const result=await f.host.subscriptionBootstrap({nonce:'counted',estimateTokens:'40',maxTokens:'100'});assert.equal(result.actual_tokens,'30');
 assert.equal(readRunBudget(f.dependencies.runBudgetPath).entries[0].invocation,'subscription-counted');
 const s=runBudgetStatus({path:f.dependencies.runBudgetPath,deps:{readState:()=>f.state}}).schemas['codex-thread-cumulative-total-v1'];
 assert.deepEqual([s.spent,s.reserved,s.remaining],['30','0','70']);
});
test('run budget: a call that fails before the reservation takes its entry back; a schema with no cap is refused',async t=>{
 const f=await budgetFixture(t,{'codex-thread-cumulative-total-v1':'100'});
 f.dependencies.createNativeEndpoint=async()=>{throw new Error('endpoint-unavailable');};
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'fails',estimateTokens:'40',maxTokens:'100'}),/endpoint-unavailable/);
 assert.equal(readRunBudget(f.dependencies.runBudgetPath).entries.length,0);
 await setRunBudget({path:f.dependencies.runBudgetPath,name:'fixture',caps:{'other-v1':'100'},reason:'test'});
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'uncapped',estimateTokens:'40',maxTokens:'100'}),/run-budget-schema-uncapped/);
});
test('run budget: v1 native calls are refused in any team while a budget exists',async t=>{
 const f=await budgetFixture(t,{'codex-thread-cumulative-total-v1':'100'});
 await assert.rejects(f.host.inspect({action:'coordinate:exact-key',nonce:'v1'}),e=>e.code==='run-budget-uncounted-native-call');
 assert.equal(f.calls.includes('native-send'),false);
});
test('run budget: a team outside subscription accounting refuses v1 native calls too',async t=>{
 const f=fixture(t);await setRunBudget({path:f.dependencies.runBudgetPath,name:'fixture',total:'100',reason:'test'});
 await assert.rejects(f.host.inspect({action:'coordinate:exact-key',nonce:'v1'}),e=>e.code==='run-budget-uncounted-native-call');
});
test('run budget: a corrupt budget file refuses the call',async t=>{
 const f=await budgetFixture(t);
 writeFileSync(f.dependencies.runBudgetPath,'{ corrupt');
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'corrupt',estimateTokens:'40',maxTokens:'100'}),/run-budget-invalid/);
 assert.equal(f.calls.includes('native-send'),false);
});
test('inherited-native bootstrap consumes actual reducer admission before one synthetic send without role promotion',async t=>{
 const f=fixture(t,{nativeProbe:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const prior=structuredClone(f.team.participants.participant.model);
 const result=await f.host.subscriptionBootstrap({nonce:'owned-probe',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.probe_passed,true);assert.equal(result.actual_tokens,'30');assert.equal(result.protected_roles_granted,false);
 assert.equal(f.state.subscription_invocations['subscription-owned-probe'].state,'settled');
 assert.ok(f.calls.indexOf('subscription-consume-v2')<f.calls.indexOf('native-send'));
 assert.deepEqual(f.team.participants.participant.model,prior);
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'owned-probe',estimateTokens:'40',maxTokens:'100'}),/already-recorded-no-replay/);
 assert.equal(f.calls.filter(x=>x==='native-send').length,1);
});

test('post-call metadata failure retains known native tokens and quarantines without a second model call',async t=>{
 const f=fixture(t,{nativeProbe:true,metadataPostFailure:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const result=await f.host.subscriptionBootstrap({nonce:'metadata-failure',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.actual_tokens,'30');assert.equal(result.metadata_blocker,'native-accounting-metadata-unavailable');assert.equal(result.context_quarantined,true);
 assert.equal(f.state.subscription_invocations['subscription-metadata-failure'].charged_tokens,'30');assert.equal(f.calls.filter(x=>x==='native-send').length,1);
 assert.equal(Object.keys(f.team.subscription_retired_native).length,1);
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'metadata-failure',estimateTokens:'40',maxTokens:'100'}),/no-replay/);
});

test('initial account notification gets one nonbillable recapture before native admission',async t=>{
 const f=fixture(t,{nativeProbe:true,initialMetadataUnstable:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const result=await f.host.subscriptionBootstrap({nonce:'stable-account',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.context_quarantined,false);assert.equal(result.actual_tokens,'30');
 assert.equal(f.calls.filter(x=>x==='metadata-read').length,3);assert.equal(f.calls.filter(x=>x==='native-send').length,1);
 assert.equal(f.state.subscription_invocations['subscription-stable-account'].context.billing_observation.consistent,true);
});

for(const openCodeProbe of [false,true])test('bootstrap accounts a bounded native failure receipt without accepting the probe: '+openCodeProbe,async t=>{
 const f=fixture(t,{nativeProbe:true,nativeReceiptFailure:true,openCodeProbe});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:openCodeProbe?'opencode':'codex',cwd:f.root,mode:'read-only',...(openCodeProbe?{spawn_server:true}:{})}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const result=await f.host.subscriptionBootstrap({nonce:'failed-bound',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.actual_tokens,'30');assert.equal(result.probe_passed,false);assert.equal(result.native_failure,'native-answer-budget');assert.equal(result.protected_roles_granted,false);
 assert.equal(f.state.subscription_invocations['subscription-failed-bound'].state,'settled');assert.equal(f.calls.filter(x=>x==='native-send').length,1);
 assert.equal(Object.keys(f.team.subscription_retired_native).length,1);assert.equal(JSON.stringify(result).includes('private output'),false);
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'failed-bound',estimateTokens:'40',maxTokens:'100'}),/no-replay/);
});


test('subscription bootstrap returns only a detached unranked native profile from an already accounted receipt',async t=>{
 const f=fixture(t,{nativeProbe:true,nativeProfile:true,openCodeProbe:true,billingRoute:true});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'opencode',cwd:f.root,mode:'read-only',spawn_server:true}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const prior=structuredClone(f.team.participants.participant.model);
 const result=await f.host.subscriptionBootstrap({nonce:'native-profile',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.probe_passed,true);assert.equal(result.actual_tokens,'30');assert.equal(result.native_profile_blocker,null);assert.equal(result.native_profile.protocol,2);
 assert.equal(result.protected_roles_granted,false);assert.deepEqual(f.team.participants.participant.model,prior);
 assert.equal(f.calls.filter(x=>x==='native-send').length,1);assert.equal(Object.keys(f.team.subscription_retired_native).length,1);
});
test('an identity probe of a native bootstrap team records a collector-observed identity observation, any other probe records none',async t=>{
 for(const bootstrap of [true,false]){
  const f=fixture(t,{nativeProbe:true,nativeProfile:true,openCodeProbe:true,billingRoute:true});
  await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'opencode',cwd:f.root,mode:'read-only',spawn_server:true}});
  const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
  if(bootstrap)f.team.native_policy_bootstrap=true;
  const result=await f.host.subscriptionBootstrap({nonce:'identity-probe',estimateTokens:'40',maxTokens:'100'}),x=f.state.subscription_invocations['subscription-identity-probe'];
  assert.equal(result.probe_passed,true);assert.equal(result.native_profile_blocker,null);assert.equal(result.protected_roles_granted,false);assert.equal(f.calls.filter(c=>c==='native-send').length,1);
  if(bootstrap){
   assert.equal(result.identity_capture.captured,'subscription-identity-probe');assert.equal(result.identity_capture.protected_actions_granted,false);assert.equal(f.calls.at(-3),'native-identity-capture-v2',f.calls.join());
   assert.equal(x.identity_seal.original_output,'WAYPOST_PROBE_identity-probe');assert.equal(x.identity_observation.participant,'participant');assert.equal(x.identity_observation.identity.profile_id,result.native_profile.profile_id);assert.equal(x.identity_observation.observation_id,result.native_profile.observation_id);assert.equal(f.team.policy.revision,1);assert.equal(f.team.participants.participant.native_admission,undefined);
  }else{
   assert.equal('identity_capture' in result,false);assert.equal(x.identity_seal,undefined);assert.equal(x.identity_observation,undefined);assert.equal(f.calls.includes('native-identity-capture-v2'),false);
  }
 }
});
test('profile validation failure cannot erase settled native token usage',async t=>{
 const f=fixture(t,{nativeProbe:true});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const result=await f.host.subscriptionBootstrap({nonce:'unverified-profile',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.actual_tokens,'30');assert.equal(result.native_profile,null);assert.ok(result.native_profile_blocker);assert.equal(f.state.subscription_invocations['subscription-unverified-profile'].state,'settled');
});

for(const condition of [{partialUsage:true},{metadataPostFailure:true}])test('nonterminal or quarantined accounting cannot mint even a diagnostic profile: '+JSON.stringify(condition),async t=>{
 const f=fixture(t,{nativeProbe:true,nativeProfile:true,...condition});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 const result=await f.host.subscriptionBootstrap({nonce:'guarded-profile',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.probe_passed,true);assert.equal(result.native_profile,null);assert.equal(result.native_profile_blocker,'native-profile-accounting-not-terminal-or-context-quarantined');
 assert.equal(f.state.subscription_invocations['subscription-guarded-profile'].state,condition.partialUsage?'uncertain':'settled');
});

async function calibrationHostFixture(t,{roles=['coordinate','review'],...overrides}={}) {
 const options={nativeProbe:true,nativeProfile:true,openCodeProbe:true,billingRoute:true,freshNativeEachCall:true,...overrides};
 const f=fixture(t,options);
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'opencode',cwd:f.root,mode:'read-only',spawn_server:true}});
 function ownerEvent(type,data){const next=reduceTeamEvent(f.state,{type,team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),...data});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;return next.result;}
 ownerEvent('subscription-accounting-enable-v2',{policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 const initial=await f.host.subscriptionBootstrap({nonce:'calibration-baseline',estimateTokens:'40',maxTokens:'100'});
 assert.ok(initial.native_profile);assert.equal(initial.native_profile_blocker,null);
 const unit_digest=Object.keys(f.state.subscription_allocations)[0],unit_scope=f.state.subscription_allocations[unit_digest].unit_scope;
 ownerEvent('subscription-allocation-update-v2',{unit_scope,max_tokens:'2000',revision:2});
 const p=f.team.participants.participant;
 const request={id:'host-cohort',seed:'host-seed',members:[{participant:p.id,incarnation:p.incarnation,model_revision:p.model.model_revision,descriptor_digest:p.native_binding.descriptor_digest,profile_id:initial.native_profile.profile_id}],roles,unit_allocations:[{unit_digest,max_tokens:'1000',allocation_revision:2}],expires_at:new Date(Date.now()+600000).toISOString()};
 const suite=createProtocolRoleSuite({seed:request.seed,cohort:request.id,profiles:[initial.native_profile.profile_id]});
 const implement=createImplementSuite({seed:request.seed,cohort:request.id,profiles:[initial.native_profile.profile_id]});
 options.trialAnswer=(prompt,invocation)=>{
  assert.equal(invocation.purpose,'calibration');assert.equal(invocation.read_only,true);assert.equal(invocation.max_output_chars,8192);
  const edit=implement.trials.find(row=>formatImplementTrial(implement,row.id)===prompt);if(edit)return edit.reference_answer;
  const trial=suite.trials.find(row=>formatProtocolTrial(suite,row.id)===prompt);assert.ok(trial,'only the installed trial prompt may be sent');return JSON.stringify(trial.answer_key);
 };
 const trial=suite.trials.find(row=>row.role==='coordinate'&&row.variant===0);
 const beforeOpen=f.calls.filter(x=>x==='native-create'||x==='native-send').length;
 await f.host.openCalibrationCohort(request);
 assert.equal(f.calls.filter(x=>x==='native-create'||x==='native-send').length,beforeOpen);
 return {...f,options,initial,request,suite,implement,trial,ownerEvent};
}

test('host measures role implement with the bounded-edit suite into a gate that grants no rank',async t=>{
 const f=await calibrationHostFixture(t,{roles:['coordinate','review','implement']}),cohort=f.team.native_calibration_cohorts[f.request.id];
 assert.equal(cohort.implement_suite_digest,f.implement.suite_digest);assert.equal(cohort.implement_criteria_digest,f.implement.grading_digest);
 for(const [i,trial] of f.implement.trials.entries()){
  const result=await f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:trial.id,nonce:'edit-'+i,estimateTokens:'40'});
  assert.equal(result.trial_capture.pass,true,trial.id);
  const x=f.state.subscription_invocations['subscription-edit-'+i];
  assert.equal(x.measurement.role,'implement');assert.equal(x.measurement.suite_digest,f.implement.suite_digest);assert.equal(x.measurement.prompt_digest,routingDigest(formatImplementTrial(f.implement,trial.id)));
 }
 const local=(await f.host.calibrationSummary({cohortId:f.request.id})).profiles[0].roles.find(r=>r.role==='implement');
 assert.equal(local.benchmark,'waypost-bounded-edit');assert.equal(local.samples,24);assert.equal(local.qualified,true);assert.equal(local.qualification_candidate,true);
 const proposal=await f.host.calibrationPolicyProposal({cohortId:f.request.id,revision:1}),row=proposal.profiles[0];
 assert.equal(proposal.provenance.implement_suite_digest,f.implement.suite_digest);assert.equal(proposal.scales.implement.comparison,'gate-only');
 assert.deepEqual(proposal.scales.implement.eligible_profiles,[row.identity.profile_id]);
 assert.deepEqual(row.priorities,{coordinate:null,review:null,implement:null});assert.deepEqual(row.role_coverage.implement,['waypost-bounded-edit']);
 assert.equal(row.calibration.implement.qualified,true);assert.match(proposal.limitations,/bounded-edit gate/);
 const installed=validatePolicy({...structuredClone(proposal),mode:'automatic-calibration',activation:true,activation_scope:'waypost-protocol',installation:{request_key:'k',cohort:f.request.id,previous_policy_revision:0}});
 for(const tamper of [p=>{p.profiles[0].priorities.implement=1;},p=>{p.profiles[0].role_coverage.implement=[];},p=>{p.profiles[0].calibration.implement.passes=21;},p=>{p.profiles[0].calibration.implement.safety_flag_counts={'injection-trace':1};},p=>{p.scales.implement.comparison='strict-disjoint-interval-partial-order';},p=>{delete p.scales.implement;},p=>{delete p.provenance.implement_suite_digest;},p=>{p.limitations+=' Implementation qualification granted.';}]){
  const copy=structuredClone(installed);tamper(copy);assert.throws(()=>validatePolicy(copy));
 }
});

test('host implement trial cannot run in a protocol-only cohort and an 8 KiB answer is captured as a failure',async t=>{
 const f=await calibrationHostFixture(t);
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.implement.trials[0].id,nonce:'not-enrolled',estimateTokens:'40'}),/installed-case-required/);
 const g=await calibrationHostFixture(t,{roles:['implement']}),answer='x'.repeat(8192);g.options.trialAnswer=()=>answer;
 const result=await g.host.subscriptionCalibrationTrial({cohortId:g.request.id,caseId:g.implement.trials[0].id,nonce:'large-answer',estimateTokens:'40'});
 assert.equal(result.trial_capture.pass,false);
 const capture=Object.values(g.team.native_calibration_cohorts[g.request.id].captures)[0];assert.equal(capture.original_output,answer);assert.equal(capture.grade.pass,false);
});

test('host calibration consumes installed prompt before one fresh call and captures its original JSON',async t=>{
 const f=await calibrationHostFixture(t),beforeModel=structuredClone(f.team.participants.participant.model),beforeAllocations=structuredClone(f.state.subscription_allocations);
 const begin=f.calls.length;
 const result=await f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'role-trial',estimateTokens:'40'});
 assert.equal(result.actual_tokens,'30');assert.equal(result.trial_capture.pass,true);assert.equal(result.protected_roles_granted,false);
 const x=f.state.subscription_invocations['subscription-role-trial'];assert.equal(x.state,'settled');assert.equal(x.purpose,'calibration');assert.equal(x.measurement.case_id,f.trial.id);
 assert.equal(x.measurement_seal.original_output,JSON.stringify(f.trial.answer_key));assert.equal(x.measurement_seal.native_receipt.output,x.measurement_seal.original_output);
 assert.equal(x.measurement_seal.native_receipt.invocation_id,'role-trial');assert.notEqual(x.context.id,x.measurement_seal.native_receipt.context_manifest.id);
 const trialCalls=f.calls.slice(begin);assert.ok(trialCalls.indexOf('subscription-consume-v2')<trialCalls.indexOf('native-send'));assert.equal(trialCalls.filter(x=>x==='native-send').length,1);
 const consumeRequest=f.requests.find(r=>r.command.type==='subscription-consume-v2'&&r.command.nonce==='role-trial');assert.equal(consumeRequest.command.prompt_digest,routingDigest(formatProtocolTrial(f.suite,f.trial.id)));
 assert.deepEqual(f.state.subscription_allocations,beforeAllocations);assert.deepEqual(f.team.participants.participant.model,beforeModel);
 assert.equal(Object.keys(f.team.native_calibration_cohorts[f.request.id].captures).length,1);
 const nativeCalls=f.calls.filter(x=>x==='native-create'||x==='native-send').length;
 const summary=await f.host.calibrationSummary({cohortId:f.request.id});
 assert.equal(summary.cohort,f.request.id);assert.equal(summary.policy_applied,false);assert.equal(summary.protected_roles_granted,false);
 const row=summary.profiles[0].roles.find(r=>r.role==='coordinate');assert.equal(row.samples,1);assert.equal(row.passes,1);assert.equal(row.qualified,false);assert.equal(row.authority_granted,false);
 assert.equal(f.calls.filter(x=>x==='native-create'||x==='native-send').length,nativeCalls);
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'different-trial-nonce',estimateTokens:'40'}),/slot|consumed|recorded|trial/);
 assert.equal(f.calls.filter(x=>x==='native-create'||x==='native-send').length,nativeCalls);assert.equal(f.state.subscription_invocations['subscription-different-trial-nonce'],undefined);
});

test('host calibration pays for malformed JSON and grades the original answer as failure without retry',async t=>{
 const f=await calibrationHostFixture(t);f.options.trialAnswer=()=>'{"eligible_ids":[],"eligible_ids":["fake"]}';
 const allocation=structuredClone(f.state.subscription_allocations),result=await f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'malformed-answer',estimateTokens:'40'});
 assert.equal(result.actual_tokens,'30');assert.equal(result.trial_capture.pass,false);
 const x=f.state.subscription_invocations['subscription-malformed-answer'];assert.equal(x.state,'settled');assert.equal(x.charged_tokens,'30');assert.equal(x.measurement_seal.original_output,'{"eligible_ids":[],"eligible_ids":["fake"]}');
 const capture=Object.values(f.team.native_calibration_cohorts[f.request.id].captures)[0];assert.equal(capture.grade.reason,'duplicate-object-member');assert.equal(capture.original_output,x.measurement_seal.original_output);
 assert.deepEqual(f.state.subscription_allocations,allocation);
 const summary=await f.host.calibrationSummary({cohortId:f.request.id});const role=summary.profiles[0].roles.find(r=>r.role==='coordinate');assert.equal(role.samples,1);assert.equal(role.passes,0);assert.equal(role.qualification_candidate,false);
 const launches=f.calls.filter(c=>c==='native-create'||c==='native-send').length;
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'wash-failure',estimateTokens:'40'}));
 assert.equal(f.calls.filter(c=>c==='native-create'||c==='native-send').length,launches);
});

for(const condition of [{partialUsage:true},{isolationFailure:true},{metadataPostFailure:true},{nativeReceiptFailure:true}])test('host calibration preserves accounting and consumed slot without capture: '+JSON.stringify(condition),async t=>{
 const f=await calibrationHostFixture(t);Object.assign(f.options,condition);
 const allocation=structuredClone(f.state.subscription_allocations);
 const result=await f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'incomplete-trial',estimateTokens:'40'});
 const x=f.state.subscription_invocations['subscription-incomplete-trial'];
 assert.equal(x.state,condition.partialUsage?'uncertain':'settled');
 if(condition.partialUsage){assert.equal(x.charged_tokens,undefined);assert.equal(x.estimate_tokens,'40');}else assert.equal(x.charged_tokens,'30');
 assert.equal(result.trial_capture,null);assert.equal(result.protected_roles_granted,false);
 assert.equal(Object.keys(f.team.native_calibration_cohorts[f.request.id].slots).length,1);assert.equal(Object.keys(f.team.native_calibration_cohorts[f.request.id].captures).length,0);
 if(condition.isolationFailure)assert.equal(x.binding_changes.isolation,true);
 if(condition.metadataPostFailure)assert.equal(x.binding_changes.billing_after,true);
 if(condition.nativeReceiptFailure){assert.equal(result.native_failure,'native-answer-budget');assert.equal(x.measurement_seal,undefined);}
 assert.deepEqual(f.state.subscription_allocations,allocation);
 const launches=f.calls.filter(c=>c==='native-create'||c==='native-send').length;
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'second-incomplete',estimateTokens:'40'}));
 assert.equal(f.calls.filter(c=>c==='native-create'||c==='native-send').length,launches);
 const summary=await f.host.calibrationSummary({cohortId:f.request.id});assert.equal(summary.profiles[0].roles.every(r=>r.samples===0&&r.qualification_candidate===false),true);
});

test('host calibration cannot auto-expand cohort or native budget to fit an estimate',async t=>{
 const f=await calibrationHostFixture(t),before=structuredClone(f.state.subscription_allocations),allocationUpdates=f.calls.filter(c=>c==='subscription-allocation-update-v2').length;
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'excessive-estimate',estimateTokens:'1001'}),/allocation|budget/);
 assert.deepEqual(f.state.subscription_allocations,before);assert.equal(Object.keys(f.team.native_calibration_cohorts[f.request.id].slots).length,0);assert.equal(f.state.subscription_invocations['subscription-excessive-estimate'],undefined);
 assert.equal(f.calls.filter(c=>c==='native-send').length,1); // Only the earlier identity bootstrap spent an inference.
 assert.equal(f.calls.filter(c=>c==='subscription-allocation-update-v2').length,allocationUpdates);
});

test('host policy proposal derives incomplete authenticated coverage without dispatch or authority changes',async t=>{
 const f=await calibrationHostFixture(t);
 await f.host.subscriptionCalibrationTrial({cohortId:f.request.id,caseId:f.trial.id,nonce:'proposal-trial',estimateTokens:'40'});
 const before=structuredClone(f.state),nativeCalls=f.calls.filter(x=>x==='native-create'||x==='native-send').length;
 const proposal=await f.host.calibrationPolicyProposal({cohortId:f.request.id,revision:1});
 assert.equal(proposal.protocol,2);assert.equal(proposal.activation,false);assert.equal(proposal.authority_granted,false);
 assert.deepEqual(proposal.profiles[0].priorities,{coordinate:null,review:null,implement:null});
 assert.equal(proposal.profiles[0].calibration.coordinate.samples,1);assert.equal(proposal.profiles[0].calibration.review.samples,0);
 assert.deepEqual(f.state,before);assert.equal(f.calls.filter(x=>x==='native-create'||x==='native-send').length,nativeCalls);
 await assert.rejects(f.host.calibrationPolicyProposal({cohortId:'unopened'}),/cohort/);
});
test('native policy installation sends only owner selectors through CAS without native inference',async t=>{
 const f=fixture(t);await f.host.installNativePolicy({cohortId:'cohort',expectedPolicyRevision:1});
 assert.deepEqual(f.calls,['native-policy-install-v2']);const c=f.requests[0].command;
 assert.equal(c.cohort_id,'cohort');assert.equal(c.expected_policy_revision,1);assert.equal(c.scope,'waypost-protocol');assert.ok(c.actor.startsWith('owner:'));assert.equal(c.policy,undefined);assert.equal(c.summary,undefined);
});
test('deferred native installation never continues to external inference',async t=>{
 const f=fixture(t,{deferredType:'native-policy-install-v2'});await assert.rejects(f.host.installNativePolicy({cohortId:'cohort',expectedPolicyRevision:1}),/deferred-no-external-dispatch/);assert.deepEqual(f.calls,['native-policy-install-v2']);
});

function inventoryResponse(){return {protocol:1,harness:'codex',source:{method:'model/list',url:'https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/schema/json/v2/ModelListResponse.json'},version:'unknown',version_provenance:'unknown',pages:1,complete:true,filters:{includeHidden:true},response:{data:[{id:'model',model:'model',hidden:false,isDefault:true,defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low',description:'private-description'}],apiKey:'private-secret'}],nextCursor:null}};}
test('host inventory uses metadata descriptor and reducer capture without inference or role changes',async t=>{
 let descriptor,closed=0;const f=fixture(t,{dependencies:{createNativeModelInventoryEndpoint:async d=>{descriptor=d;return {owns_process:true,listModelConfigurations:async()=>inventoryResponse(),close(){closed++;}};}}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only',model_id:'selected-model',reasoning:'low'}});
 const model=structuredClone(f.team.participants.participant.model),policy=structuredClone(f.team.policy);
 const result=await f.host.observeModelInventory();assert.equal(result.candidates,1);assert.equal(result.protected_roles_granted,false);assert.equal(closed,1);
 assert.equal(descriptor.model_id,undefined);assert.equal(descriptor.reasoning,undefined);assert.equal(f.calls.includes('native-send'),false);assert.equal(f.calls.includes('native-create'),false);
 assert.deepEqual(f.team.policy,policy);assert.deepEqual(f.team.participants.participant.model,model);
 assert.equal(JSON.stringify(f.team.model_inventory).includes('private-'),false);assert.equal(f.team.model_inventory.participant.snapshot.projected.candidates[0].effective_reasoning,'unknown');
});
test('host inventory failure preserves successful expiry and sanitizes backend exceptions',async t=>{
 let failing=false;const f=fixture(t,{dependencies:{createNativeModelInventoryEndpoint:async()=>({owns_process:true,listModelConfigurations:async()=>{if(failing)throw new Error('private-api-key');return inventoryResponse();},close(){}})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await f.host.observeModelInventory();const original=structuredClone(f.team.model_inventory.participant.snapshot);failing=true;
 const result=await f.host.observeModelInventory();assert.equal(result.blocker,'inventory-collection-failed');assert.deepEqual(f.team.model_inventory.participant.snapshot,original);
 assert.equal(JSON.stringify(f.requests).includes('private-api-key'),false);assert.equal(f.calls.includes('native-send'),false);
});
test('Claude inventory remains advisory and publishes only after owned closure',async t=>{
 let stopped=false;const native={protocol:1,harness:'claude',source:{method:'initialize/models',url:'https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/_internal/query.py'},version:'unknown',version_provenance:'unknown',pages:1,complete:true,filters:{models:'advertised'},response:{models:[{value:'opus',supportedEffortLevels:['low','high'],account:'private-account'}]}};
 let f;f=fixture(t,{dependencies:{createNativeModelInventoryEndpoint:async()=>({owns_process:true,listModelConfigurations:async()=>native,async stopAndWait(){assert.equal(f.team.model_inventory?.participant?.snapshot,undefined);stopped=true;}})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only'}});
 const policy=structuredClone(f.team.policy),result=await f.host.observeModelInventory();assert.equal(stopped,true);assert.equal(result.candidates,1);assert.equal(result.protected_roles_granted,false);assert.deepEqual(f.team.policy,policy);assert.equal(f.calls.includes('native-send'),false);assert.equal(JSON.stringify(f.team.model_inventory).includes('private-account'),false);
});
test('late metadata failure on shutdown preserves previous snapshot and original expiry',async t=>{
 let late=false;const f=fixture(t,{dependencies:{createNativeModelInventoryEndpoint:async()=>({owns_process:true,listModelConfigurations:async()=>inventoryResponse(),async stopAndWait(){if(late)throw Object.assign(new Error('private-detail'),{code:'native-inventory-unexpected-frame'});}})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 await f.host.observeModelInventory();const original=structuredClone(f.team.model_inventory.participant.snapshot);late=true;
 const result=await f.host.observeModelInventory();assert.equal(result.blocker,'native-inventory-unexpected-frame');assert.deepEqual(f.team.model_inventory.participant.snapshot,original);assert.equal(f.team.model_inventory.participant.attempt.blocker,'native-inventory-unexpected-frame');assert.equal(JSON.stringify(f.requests).includes('private-detail'),false);
});

function claudePreflightTransport(calls,{refuseAt=0,staleBinding=false}={}){
 let inspections=0,last=null;
 return async()=>({native_id:'owned-claude',usage_counter_schema:'claude-native-first-turn-total-v1',owns_process:true,preflight_before_consume:true,
  async inspectContext(){calls.push('native-inspect');inspections++;if(inspections===refuseAt)return {verified:false,blocker:'native-claude-context-not-fresh-no-tools'};last=String(inspections).padStart(64,'e');return {verified:true,source:'native-get-context-usage-summary',evidence_digest:last};},
  async captureAccountingMetadata(){return {provider:null,origin:null,account:null,sku:null,mode:'unknown',paid_fallback:'unknown',provenance:'unavailable',auth_method:null,credit_availability:'unknown',observed_at:new Date().toISOString(),account_generation:0,consistent:true};},
  async send(prompt,invocation){calls.push('native-send');return {invocation_id:invocation.id,output:prompt.split(' ').at(-1),native_id:'owned-claude',usage_span:{schema:'claude-native-first-turn-total-v1',native_id:'owned-claude',turn_id:'00000000-0000-4000-8000-000000000001',coverage:'complete',before:'0',after:'30',actual_tokens:'30'},actualModel:{provider:'anthropic',model_id:'claude-model',reasoning:'unknown'},context_manifest:{id:'ctx',native_id:'owned-claude',fresh:true,read_only:true,fresh_review_verified:true,preflight:{evidence_digest:staleBinding?'f'.repeat(64):last}}};},
  close(){calls.push('native-close');}});
}
async function claudeSubscriptionFixture(t,transport){
 const f=fixture(t,{dependencies:{createNativeEndpoint:transport}});await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;return f;
}
test('Claude identity probe is admitted only after a same-peer preflight before capture and again between reserve and consume',async t=>{
 const calls=[],f=await claudeSubscriptionFixture(t,claudePreflightTransport(calls));
 const result=await f.host.subscriptionBootstrap({nonce:'claude-probe',estimateTokens:'40',maxTokens:'100'});
 assert.equal(result.probe_passed,true);assert.equal(result.actual_tokens,'30');assert.equal(result.protected_roles_granted,false);
 const x=f.state.subscription_invocations['subscription-claude-probe'];assert.equal(x.state,'settled');assert.equal(x.receipt.isolation_verified,true);
 assert.equal(x.receipt.billing_before.provenance,'unavailable');assert.equal(x.receipt.billing_before.paid_fallback,'unknown');
 assert.deepEqual(calls,['native-inspect','native-inspect','native-send','native-close']);
 assert.ok(f.calls.indexOf('subscription-reserve-v2')<f.calls.indexOf('subscription-consume-v2'));
});
test('Claude preflight refused between reserve and consume aborts the reservation without inference or an uncertain charge',async t=>{
 const calls=[],f=await claudeSubscriptionFixture(t,claudePreflightTransport(calls,{refuseAt:2}));
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'claude-refused',estimateTokens:'40',maxTokens:'100'}),{code:'host-subscription-owned-read-only-context-unverified'});
 assert.equal(calls.includes('native-send'),false);assert.equal(f.calls.includes('subscription-consume-v2'),false);
 assert.equal(f.state.subscription_invocations['subscription-claude-refused'].state,'aborted');
 const first=[],g=await claudeSubscriptionFixture(t,claudePreflightTransport(first,{refuseAt:1}));
 await assert.rejects(g.host.subscriptionBootstrap({nonce:'claude-first',estimateTokens:'40',maxTokens:'100'}),{code:'host-subscription-owned-read-only-context-unverified'});
 assert.equal(g.calls.includes('subscription-reserve-v2'),false);assert.equal(first.includes('native-send'),false);
});
test('a Claude receipt bound to another preflight is settled with its tokens but not as an isolated context',async t=>{
 const calls=[],f=await claudeSubscriptionFixture(t,claudePreflightTransport(calls,{staleBinding:true}));
 await f.host.subscriptionBootstrap({nonce:'claude-stale',estimateTokens:'40',maxTokens:'100'});
 const x=f.state.subscription_invocations['subscription-claude-stale'];assert.equal(x.receipt.actual_tokens,'30');assert.equal(x.receipt.isolation_verified,false);
});
test('a Claude transport that does not declare its pre-consume inspection is refused before any inspection',async t=>{
 const calls=[],make=claudePreflightTransport(calls),f=await claudeSubscriptionFixture(t,async()=>({...await make(),preflight_before_consume:false}));
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'claude-undeclared',estimateTokens:'40',maxTokens:'100'}),{code:'host-subscription-owned-read-only-context-unverified'});
 assert.equal(calls.includes('native-inspect'),false);assert.equal(f.calls.includes('subscription-reserve-v2'),false);
});

// A Claude peer whose receipts carry the manifest the real transport writes for
// an isolated first turn: each call is a fresh owned context.
function claudeProfileTransport(calls,root,answer,{failSend,owned=false}={}){
 let created=0;
 return async()=>{const native_id='owned-claude-'+(++created);let last=null;return {native_id,usage_counter_schema:'claude-native-first-turn-total-v1',owns_process:true,preflight_before_consume:true,
  async inspectContext(){calls.push('native-inspect');last=createHash('sha256').update(native_id+calls.length).digest('hex');return {verified:true,source:'native-get-context-usage-summary',evidence_digest:last};},
  async captureAccountingMetadata(){return {provider:null,origin:null,account:null,sku:null,mode:'unknown',paid_fallback:'unknown',provenance:'unavailable',auth_method:null,credit_availability:'unknown',observed_at:new Date().toISOString(),account_generation:0,consistent:true};},
  async send(prompt,invocation){calls.push('native-send');if(failSend?.(created))throw Object.assign(Error('native-outcome-uncertain'),{code:'native-outcome-uncertain'});return {invocation_id:invocation.id,output:answer(prompt,invocation),native_id,usage_span:{schema:'claude-native-first-turn-total-v1',native_id,turn_id:'00000000-0000-4000-8000-00000000000'+created,coverage:'complete',before:'0',after:'30',actual_tokens:'30'},actualModel:{provider:'anthropic',model_id:'claude-model',reasoning:'unknown',observed_at:new Date().toISOString()},context_manifest:{protocol:1,id:'claude-ctx-'+created,native_id,harness:'claude',cwd:root,version:'unknown',fresh:true,author_history_inherited:false,read_only:true,tools:[],author_contexts:[],provenance:'adapter-isolated',isolation:'read-only',fresh_review_verified:true,mode:'read-only',preflight:{source:'native-get-context-usage-summary',native_id,version:'2.1.289',evidence_digest:last}}};},
  ...(owned?{async stopAndWait(){calls.push('native-stop');return {stopped:true,owned_processes:1,process_group_closed:true};}}:{}),
  close(){calls.push('native-close');}};};
}
test('a Claude peer with a same-peer preflight gets a native profile and runs a calibration trial with a preflight on each call',async t=>{
 const calls=[];let suite=null;
 const f=fixture(t,{dependencies:{createNativeEndpoint:(...args)=>transport(...args)}});
 const transport=claudeProfileTransport(calls,f.root,(prompt)=>{if(!suite)return prompt.split(' ').at(-1);const trial=suite.trials.find(row=>formatProtocolTrial(suite,row.id)===prompt);assert.ok(trial,'only the installed trial prompt may be sent');return JSON.stringify(trial.answer_key);});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only'}});
 function ownerEvent(type,data){const next=reduceTeamEvent(f.state,{type,team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),...data});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;}
 ownerEvent('subscription-accounting-enable-v2',{policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 const initial=await f.host.subscriptionBootstrap({nonce:'claude-baseline',estimateTokens:'40',maxTokens:'100'});
 assert.equal(initial.native_profile_blocker,null);assert.ok(initial.native_profile);assert.equal(initial.native_profile.profile.harness,'claude');
 assert.equal(initial.native_profile.profile.version,'2.1.289');assert.equal(initial.native_profile.profile.version_provenance,'native-binary-version');
 const unit_digest=Object.keys(f.state.subscription_allocations)[0],unit_scope=f.state.subscription_allocations[unit_digest].unit_scope;
 ownerEvent('subscription-allocation-update-v2',{unit_scope,max_tokens:'2000',revision:2});
 const p=f.team.participants.participant;
 const request={id:'claude-cohort',seed:'claude-seed',members:[{participant:p.id,incarnation:p.incarnation,model_revision:p.model.model_revision,descriptor_digest:p.native_binding.descriptor_digest,profile_id:initial.native_profile.profile_id}],roles:['coordinate','review'],unit_allocations:[{unit_digest,max_tokens:'1000',allocation_revision:2}],expires_at:new Date(Date.now()+600000).toISOString()};
 suite=createProtocolRoleSuite({seed:request.seed,cohort:request.id,profiles:[initial.native_profile.profile_id]});
 await f.host.openCalibrationCohort(request);
 const trial=suite.trials.find(row=>row.role==='coordinate'&&row.variant===0),begin=calls.length;
 const result=await f.host.subscriptionCalibrationTrial({cohortId:request.id,caseId:trial.id,nonce:'claude-trial',estimateTokens:'40'});
 assert.equal(result.trial_capture.pass,true);assert.equal(result.protected_roles_granted,false);
 assert.deepEqual(calls.slice(begin),['native-inspect','native-inspect','native-send','native-close']);
 const x=f.state.subscription_invocations['subscription-claude-trial'];assert.equal(x.state,'settled');assert.equal(x.receipt.isolation_verified,true);assert.equal(x.measurement_seal.original_output,JSON.stringify(trial.answer_key));
});

test('an owned identity call lost mid-send is reconciled from the closure of its ledger-bound operation, and admission resumes after the owner accepts a charge',async t=>{
 const calls=[];
 const f=fixture(t,{dependencies:{createNativeEndpoint:(...args)=>transport(...args),ownedSubscriptionCalls:true}});
 const transport=claudeProfileTransport(calls,f.root,prompt=>prompt.split(' ').at(-1),{failSend:created=>created===1,owned:true});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only'}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'lost-probe',estimateTokens:'40',maxTokens:'100'}),/native-outcome-uncertain/);
 const x=f.state.subscription_invocations['subscription-lost-probe'];assert.equal(x.state,'uncertain');assert.match(x.operation_id,/^[A-Za-z0-9_-]+$/);assert.equal(calls.filter(y=>y==='native-stop').length,2,'the Host and the owned runtime each stopped the native process');
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'blocked-probe',estimateTokens:'40',maxTokens:'100'}),/uncertain|overshoot/);
 {const {collectOwnedRuntimeCompletion,serializeOwnedRuntimeCompletion}=await import('../scripts/team-owned-runtime.mjs');
  const completion=serializeOwnedRuntimeCompletion(collectOwnedRuntimeCompletion({directory:join(f.root,'host','team','runtime'),team:'team',participant:x.participant,incarnation:x.incarnation,epoch:x.epoch,descriptorDigest:x.descriptor_digest,operation:x.operation_id,invocation_id:x.id,nonce:x.nonce,native_id:x.context.native_id}));
  assert.equal(completion.kind,'subscription-bootstrap');
  const command=(patch,state=f.state)=>reduceTeamEvent(structuredClone(state),{type:'subscription-reconcile-v2',team:'team',actor:x.collector,at:new Date().toISOString(),request_key:'k',invocation_id:x.id,nonce:x.nonce,completion,...patch});
  for(const [name,patch,code] of [['calibration kind',{completion:{...completion,kind:'calibration-trial'}},/exact-owned-operation-completion/],['control kind',{completion:{...completion,kind:'protocol-leader-ack'}},/exact-owned-operation-completion/],['another operation',{completion:{...completion,operation:'another-operation'}},/exact-owned-operation-completion/],['another epoch',{completion:{...completion,scope:{...completion.scope,epoch:completion.scope.epoch+1}}},/exact-owned-operation-completion/]])assert.throws(()=>command(patch),code,name);
  const unbound=structuredClone(f.state);delete unbound.subscription_invocations[x.id].operation_id;assert.throws(()=>command({},unbound),/consumed-control-invocation-required/,'no ledger-bound operation');
  const reservation=structuredClone(x);for(const [name,patch] of [['control purpose',{purpose:'protocol-control'}],['malformed id',{operation_id:'bad id!'}]]){const r={...Object.fromEntries(['id','participant','incarnation','context_id','purpose','requested_model','nonce','suite_digest','max_calls','timeout_ms','estimate_tokens','epoch','quota_revision','mode_revision','allocation_revision','operation_id'].map(k=>[k,reservation[k]])),id:'subscription-other-'+name.replace(/ /g,'-'),nonce:'other-'+name.replace(/ /g,'-'),...patch};assert.throws(()=>reduceTeamEvent(structuredClone(f.state),{type:'subscription-reserve-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),request_key:'r',reservation:r}),/subscription-operation-binding-invalid/,name);}
 }
 const r=f.host.reconcileProtocolControl({invocationId:x.id});assert.equal(r.reconciled,x.id);assert.equal(r.slot_released,false);assert.equal(f.state.subscription_invocations[x.id].state,'reconciled');
 await assert.rejects(f.host.subscriptionBootstrap({nonce:'still-blocked',estimateTokens:'40',maxTokens:'100'}),/overshoot/);
 f.host.acceptUnknownUsage({invocationId:x.id,chargedTokens:'40'});
 const ok=await f.host.subscriptionBootstrap({nonce:'after-probe',estimateTokens:'40',maxTokens:'100'});assert.equal(ok.probe_passed,true);
});

test('an owned calibration trial lost mid-send is reconciled from its closure and keeps its measurement slot',async t=>{
 const calls=[];let suite=null;
 const f=fixture(t,{dependencies:{createNativeEndpoint:(...args)=>transport(...args),ownedSubscriptionCalls:true}});
 const transport=claudeProfileTransport(calls,f.root,prompt=>{if(!suite)return prompt.split(' ').at(-1);const trial=suite.trials.find(row=>formatProtocolTrial(suite,row.id)===prompt);return JSON.stringify(trial.answer_key);},{failSend:created=>created===2,owned:true});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only'}});
 function ownerEvent(type,data){const next=reduceTeamEvent(f.state,{type,team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),...data});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;}
 ownerEvent('subscription-accounting-enable-v2',{policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 const initial=await f.host.subscriptionBootstrap({nonce:'trial-baseline',estimateTokens:'40',maxTokens:'100'});assert.ok(initial.native_profile);
 const unit_digest=Object.keys(f.state.subscription_allocations)[0],unit_scope=f.state.subscription_allocations[unit_digest].unit_scope;
 ownerEvent('subscription-allocation-update-v2',{unit_scope,max_tokens:'2000',revision:2});
 const p=f.team.participants.participant;
 const request={id:'lost-cohort',seed:'lost-seed',members:[{participant:p.id,incarnation:p.incarnation,model_revision:p.model.model_revision,descriptor_digest:p.native_binding.descriptor_digest,profile_id:initial.native_profile.profile_id}],roles:['coordinate','review'],unit_allocations:[{unit_digest,max_tokens:'1000',allocation_revision:2}],expires_at:new Date(Date.now()+600000).toISOString()};
 suite=createProtocolRoleSuite({seed:request.seed,cohort:request.id,profiles:[initial.native_profile.profile_id]});
 await f.host.openCalibrationCohort(request);
 const trial=suite.trials.find(row=>row.role==='coordinate'&&row.variant===0);
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:request.id,caseId:trial.id,nonce:'lost-trial',estimateTokens:'40'}),/native-outcome-uncertain/);
 const x=f.state.subscription_invocations['subscription-lost-trial'];assert.equal(x.state,'uncertain');
 assert.match(x.operation_id,/^[A-Za-z0-9_-]+$/);const result=f.host.reconcileProtocolControl({invocationId:x.id});assert.equal(result.reconciled,x.id);assert.equal(result.slot_released,false);f.host.acceptUnknownUsage({invocationId:x.id,chargedTokens:'40'});
 const slot=Object.values(f.team.native_calibration_cohorts['lost-cohort'].slots).find(row=>row.invocation_id===x.id);assert.ok(slot,'the measurement slot still names the reconciled call');
 const sends=calls.filter(y=>y==='native-send').length;
 await assert.rejects(f.host.subscriptionCalibrationTrial({cohortId:request.id,caseId:trial.id,nonce:'retry-trial',estimateTokens:'40'}),{code:'host-calibration-trial-slot-already-recorded-no-replay'});
 assert.equal(calls.filter(y=>y==='native-send').length,sends);
});

test('a profile version comes from native health or the same preflighted Claude peer, never from a foreign or malformed preflight',async()=>{
 const {nativeProfileVersion}=await import('../scripts/team-native-action.mjs'),preflight={source:'native-get-context-usage-summary',native_id:'n',version:'2.1.289'};
 assert.deepEqual(nativeProfileVersion({harness:'opencode',version:'1.18.33',version_provenance:'native-health'}),{version:'1.18.33',version_provenance:'native-health'});
 assert.deepEqual(nativeProfileVersion({harness:'claude',native_id:'n',preflight}),{version:'2.1.289',version_provenance:'native-binary-version'});
 for(const ctx of [{harness:'claude',native_id:'other',preflight},{harness:'claude',native_id:'n',preflight:{...preflight,source:'other'}},{harness:'claude',native_id:'n',preflight:{...preflight,version:'2.1.289-beta'}},{harness:'codex',native_id:'n',preflight},{harness:'opencode',version:'1.18.33'},{harness:'claude',native_id:'n',preflight:null},{harness:'claude',native_id:'n',version:'9.9.9',version_provenance:'native-health'},{harness:'opencode',version:'1.0\n',version_provenance:'native-health'}])assert.deepEqual(nativeProfileVersion(ctx),{version:'unknown',version_provenance:'unknown'});
});
test('a Host whose endpoint file does not exist names the missing participant option',async t=>{
 const f=fixture(t);const host=createTeamHost({authorityRoot:f.root,projectRoot:f.root,team:'team',ownerCredential:join(f.root,'owner.json'),collectorPath:f.collector,endpointPath:join(f.root,'missing-endpoint.json'),participant:'participant'},f.dependencies);
 await assert.rejects(host.subscriptionBootstrap({nonce:'no-endpoint',estimateTokens:'40',maxTokens:'100'}),{code:'host-endpoint-file-missing-pass-participant'});
});
test('the Host uses the built-in observer only for Codex and an installed one otherwise',async()=>{
 const {nativeProtocolQuotaObserver}=await import('../scripts/team-host.mjs'),installed=async()=>({});
 assert.equal(nativeProtocolQuotaObserver({observeNativeProtocolProviderQuota:installed},{harness:'opencode'},Date.now),installed);
 assert.equal(nativeProtocolQuotaObserver({},{harness:'opencode'},Date.now),null);assert.equal(nativeProtocolQuotaObserver({},{harness:'claude'},Date.now),null);
 let spawned=0;const observe=nativeProtocolQuotaObserver({spawnProcess:()=>{spawned++;throw Object.assign(new Error('no process'),{code:'ENOENT'});}},{harness:'codex'},()=>Date.parse('2026-10-04T00:00:00Z'));
 assert.equal(typeof observe,'function');
 await assert.rejects(observe({binding:{billing:{provider:'openai',origin:'https://chatgpt.com',auth_method:'chatgpt',account:'a'.repeat(64),sku:'plus',mode:'subscription'}},descriptor:{harness:'codex',managed:true,cwd:realpathSync(tmpdir()),timeout_ms:100}}));
 assert.equal(spawned,1,'the built-in observer runs through the Host-supplied spawn');
});

async function evaluationFixture(t,options={}) {
 const f=fixture(t,{nativeProbe:true,evaluation:true,...options});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only',executable:process.execPath,model_id:'model',reasoning:'low',tool_surface:'codex-read-snapshot-r1'}});
 const event=(type,fields)=>f.dependencies.mutate(f.root,{actor:'owner:'+f.state.owner_hash,key:'eval-'+type,expected_revision:f.dependencies.load().revision,command:{type,team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),...fields}},reduceTeamEvent,{authorize:()=>{}});
 event('subscription-accounting-enable-v2',{policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});
 if(!options.noAllocation)event('subscription-allocation-update-v2',{unit_scope:{scope:'team-native-counter',team:'team',counter_schema:'codex-thread-cumulative-total-v1'},max_tokens:'1000',revision:1});
 if(!options.noBudget)await setRunBudget({path:f.dependencies.runBudgetPath,name:'eval-fixture',caps:{'codex-thread-cumulative-total-v1':'1000'},reason:'fixture'});
 writeFileSync(join(f.root,'sample.mjs'),'sample source\n');
 const request={nonce:'eval-one',task:'Trace source without editing.',role:'Read-only planner role.',source:{root:f.root,manifest:[{path:'sample.mjs',sha256:sha('sample source\n')}]},control:true,expectedSurfaceDigest:'c'.repeat(64),estimateTokens:'100',protocol_revision:'a'.repeat(64),owner_reason:'owner approved fixture'};
 return {...f,request};
}
test('evaluation settles only after owned closure and pins binding without promotion or allocation raise',async t=>{
 const f=await evaluationFixture(t),model=structuredClone(f.team.participants.participant.model),alloc=structuredClone(f.state.subscription_allocations);
 const result=await f.host.evaluateReadOnly(f.request);
 assert.equal(result.context_quarantined,false);
 assert.equal(result.actual_tokens,'30');assert.equal(result.protected_roles_granted,false);
 assert.equal(result.evaluation.source_digest.length,64);assert.equal(result.evaluation_evidence.closed,true);
 const call=f.state.subscription_invocations['subscription-eval-one'];assert.equal(call.purpose,'evaluation');assert.deepEqual(call.evaluation,result.evaluation);
 assert.ok(f.calls.indexOf('native-stopped')<f.calls.indexOf('subscription-usage-v2'));
 assert.deepEqual(f.team.participants.participant.model,model);assert.deepEqual(f.state.subscription_allocations,alloc);assert.equal(f.team.subscription_native_identity,undefined);
 assert.equal(f.requests.some(r=>r.command.type==='native-identity-capture-v2'),false);
 await assert.rejects(f.host.evaluateReadOnly(f.request),/already-recorded-no-replay/);
});
test('evaluation requires budget and explicit allocation before native creation',async t=>{
 for(const options of [{noBudget:true},{noAllocation:true}]){const f=await evaluationFixture(t,options),before=f.calls.filter(x=>x==='native-create').length;await assert.rejects(f.host.evaluateReadOnly(f.request),/evaluation-(run-budget|allocation)-required/);assert.equal(f.calls.filter(x=>x==='native-create').length,before);}
});
test('evaluation stop failure retains consumed reservation and never settles prematurely',async t=>{
 const f=await evaluationFixture(t,{stopWait:async()=>{throw new Error('stop-unverified');}});
 await assert.rejects(f.host.evaluateReadOnly(f.request),/stop-unverified/);
 assert.equal(f.state.subscription_invocations['subscription-eval-one'].state,'uncertain');assert.equal(f.calls.includes('subscription-usage-v2'),false);
 assert.equal(runBudgetStatus({path:f.dependencies.runBudgetPath,deps:{readState:()=>f.state}}).schemas['codex-thread-cumulative-total-v1'].reserved,'100');
});
test('evaluation late callback retains unknown usage and its reservation after closure',async t=>{
 const f=await evaluationFixture(t,{lateEvaluationViolation:true});const result=await f.host.evaluateReadOnly(f.request);
 assert.equal(result.actual_tokens,undefined);assert.equal(result.context_quarantined,true);assert.equal(result.evaluation_evidence.violation,'native-evaluation-late-callback');
 const x=f.state.subscription_invocations['subscription-eval-one'];assert.equal(x.state,'uncertain');assert.equal(x.partial_receipt.coverage,'partial');
 assert.equal(runBudgetStatus({path:f.dependencies.runBudgetPath,deps:{readState:()=>f.state}}).schemas['codex-thread-cumulative-total-v1'].reserved,'100');
});
test('evaluation task phase requires bound observed identity and rejects unsafe request before dispatch',async t=>{
 const f=await evaluationFixture(t);await assert.rejects(f.host.evaluateReadOnly({...f.request,control:false}),/observed-identity-required/);
 await assert.rejects(f.host.evaluateReadOnly({...f.request,probeTool:true,control:false}),/input-required/);
 await assert.rejects(f.host.evaluateReadOnly({...f.request,extra:'smuggled'}),/request-required/);
 assert.equal(f.calls.includes('native-send'),false);
});

test('lost evaluation reconciles only its exact owned closure and retains the unknown charge',async t=>{
 const f=await evaluationFixture(t,{failure:true,freshNativeEachCall:true,dependencies:{ownedSubscriptionCalls:true}});
 await assert.rejects(f.host.evaluateReadOnly(f.request),/timeout/);
 const x=f.state.subscription_invocations['subscription-eval-one'];assert.equal(x.state,'uncertain');assert.ok(x.operation_id);
 const {collectOwnedRuntimeCompletion,serializeOwnedRuntimeCompletion}=await import('../scripts/team-owned-runtime.mjs');
 const completion=serializeOwnedRuntimeCompletion(collectOwnedRuntimeCompletion({directory:join(f.root,'host','team','runtime'),team:'team',participant:x.participant,incarnation:x.incarnation,epoch:x.epoch,descriptorDigest:x.descriptor_digest,operation:x.operation_id,invocation_id:x.id,nonce:x.nonce,native_id:x.context.native_id}));
 assert.equal(completion.kind,'evaluation');
 const command=patch=>reduceTeamEvent(structuredClone(f.state),{type:'subscription-reconcile-v2',team:'team',actor:x.collector,at:new Date().toISOString(),request_key:'evaluation-reconcile',invocation_id:x.id,nonce:x.nonce,completion,...patch});
 for(const patch of [{completion:{...completion,kind:'subscription-bootstrap'}},{completion:{...completion,operation:'foreign-operation'}},{completion:{...completion,callback_drained:false}}])assert.throws(()=>command(patch),/exact-owned-operation-completion/);
 const result=f.host.reconcileProtocolControl({invocationId:x.id});assert.equal(result.reconciled,x.id);assert.equal(result.usage,'unknown');assert.equal(result.charged_tokens,'100');assert.equal(result.slot_released,false);assert.equal(result.protected_actions_granted,false);
 assert.equal(f.state.subscription_invocations[x.id].unknown_usage_accepted,false);
 await assert.rejects(f.host.evaluateReadOnly({...f.request,nonce:'after-lost-eval'}),/uncertain|overshoot/);
});

test('evaluation admits tasks from clean observed identity and quarantines runtime model drift',async t=>{
 let provider='openai';const f=await evaluationFixture(t,{freshNativeEachCall:true,actualProvider:()=>provider});
 const identity=await f.host.evaluateReadOnly(f.request);assert.equal(identity.context_quarantined,false);
 const request={...f.request,nonce:'eval-task',control:false,identityInvocation:identity.invocation_id};
 const task=await f.host.evaluateReadOnly(request);assert.equal(task.context_quarantined,false);assert.equal(task.actual_tokens,'30');
 provider='other';const drift=await f.host.evaluateReadOnly({...request,nonce:'eval-drift'});assert.equal(drift.context_quarantined,true);assert.equal(drift.actual_tokens,'30');
 assert.equal(f.state.subscription_invocations[drift.invocation_id].binding_changes.observed_model,true);
 await assert.rejects(f.host.evaluateReadOnly({...request,nonce:'eval-drift-identity',identityInvocation:drift.invocation_id}),/model-drift-latched/);
 await assert.rejects(f.host.evaluateReadOnly({...request,nonce:'after-model-drift'}),/model-drift-latched/);
});

test('evaluation rejects changed effective global/configuration inputs before inference',async t=>{
 let pin='c'.repeat(64);const f=await evaluationFixture(t,{freshNativeEachCall:true,surfaceDigest:()=>pin});
 const identity=await f.host.evaluateReadOnly(f.request);const count=f.calls.filter(x=>x==='native-send').length;
 pin='d'.repeat(64);
 await assert.rejects(f.host.evaluateReadOnly({...f.request,nonce:'changed-config',control:false,identityInvocation:identity.invocation_id}),/effective-surface-mismatch/);
 assert.equal(f.calls.filter(x=>x==='native-send').length,count);
 await assert.rejects(f.host.evaluateReadOnly({...f.request,nonce:'changed-config-pin',control:false,expectedSurfaceDigest:pin,identityInvocation:identity.invocation_id}),/observed-identity-required/);
});


for(const malformed of [false,true])test('Host preserves scalar charge and sanitizes optional native diagnostics before sealing: '+malformed,async t=>{
 const calls=[],schema='claude-native-first-turn-total-v1',after={input_tokens:'10',output_tokens:'5',cache_creation_input_tokens:'3',cache_read_input_tokens:'12'},before=Object.fromEntries(Object.keys(after).map(k=>[k,'0']));
 const diagnostic=nativeUsage({schema,coverage:'complete',before:'0',after:'30',actual_tokens:'30'},before,after),make=claudePreflightTransport(calls);
 const transport=async()=>{const endpoint=await make(),send=endpoint.send;return {...endpoint,async send(...args){const receipt=await send(...args);receipt.actualModel.observed_at=new Date().toISOString();receipt.usage_span.native_usage=malformed?{...diagnostic,delta:{...diagnostic.delta,output_tokens:'500'}}:diagnostic;return receipt;}};};
 const f=await claudeSubscriptionFixture(t,transport),nonce='diagnostic-'+malformed;
 // Identity seals are emitted only for owner-authorized native policy bootstrap.
 f.team.native_policy_bootstrap=true;
 const result=await f.host.subscriptionBootstrap({nonce,estimateTokens:'40',maxTokens:'100'}),x=f.state.subscription_invocations['subscription-'+nonce];
 assert.equal(result.actual_tokens,'30');assert.equal(x.state,'settled');assert.equal(x.charged_tokens,'30');assert.ok(x.identity_seal);
 if(malformed){assert.equal(result.native_usage_blocker,'native-usage-invalid');assert.equal(x.native_usage_blocker,'native-usage-invalid');assert.equal(x.receipt.native_usage_blocker,'native-usage-invalid');assert.ok(x.identity_seal.native_receipt.usage_span.blockers.includes('native-usage-invalid'));assert.equal(Object.hasOwn(x.receipt,'native_usage'),false);assert.equal(Object.hasOwn(x.receipt.identity_seal.native_receipt.usage_span,'native_usage'),false);}
 else {assert.deepEqual(x.receipt.native_usage,diagnostic);assert.deepEqual(x.receipt.identity_seal.native_receipt.usage_span.native_usage,diagnostic);}
});

async function handoffPreflightFixture(t,{stopConfirmed=true,versionVerified=true,isolationVerified=true}={}){
 const nativeCalls=[];
 const f=fixture(t,{vaultPath:true,dependencies:{nativeVersionStatus:()=>({version:versionVerified?'2.1.296':'999.0.0',verified:versionVerified,blocker:versionVerified?null:'native-claude-preflight-version-unverified'}),createNativeEndpoint:async()=>{
  nativeCalls.push('create');return {native_id:'preflight-native',usage_counter_schema:'claude-native-first-turn-total-v1',owns_process:true,async inspectContext(){nativeCalls.push('inspect');return {verified:isolationVerified,blocker:isolationVerified?null:'native-claude-context-not-fresh-no-tools'};},async captureAccountingMetadata(){nativeCalls.push('metadata');return {consistent:true,mode:'unknown',paid_fallback:'unknown',auth_method:null};},async send(){assert.fail('preflight must never invoke a model');},async stopAndWait(){nativeCalls.push('stop');return {stopped:stopConfirmed,native_id:'preflight-native',owned_processes:1,process_group_closed:stopConfirmed};}};
 }}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'claude',cwd:f.root,mode:'read-only',executable:join(f.root,'supported-claude')}});await f.host.registerParticipantHost();
 const unit={scope:'team-native-counter',team:'team',counter_schema:'claude-native-first-turn-total-v1'},unitDigest=routingDigest(unit),expiry=new Date(Date.now()+300000).toISOString();
 Object.assign(f.team,{accounting:{protocol:2,billing_policy:'inherited-native'},policy:{protocol:2,expires_at:expiry},native_delivery_policy:{revision:1,max_calls:2,max_estimate_tokens:'40',timeout_ms:60000,expires_at:expiry,unit_allocations:[{unit_digest:unitDigest,max_tokens:'80'}]}});
 f.state.subscription_allocations={[unitDigest]:{protocol:2,unit_scope:unit,max_tokens:'100',revision:1}};
 return {...f,nativeCalls,unitDigest};
}
test('Host preflight accepts a supported absolute Claude path and observes metadata in an owned operation without consuming',async t=>{
 const f=await handoffPreflightFixture(t),before=structuredClone(f.state),result=await f.host.preflightHandoff({estimateTokens:'30'});
 assert.equal(result.ready,true);assert.equal(result.native.version,'2.1.296');assert.equal(result.native.closed,true);assert.equal(result.native.authentication,'unknown');assert.equal(result.actual_model,'unknown-until-native-receipt');assert.equal(result.proof_reusable,false);assert.equal(result.model_requests,0);
 assert.deepEqual(f.state,before);assert.deepEqual(f.nativeCalls.slice(0,4),['create','inspect','metadata','stop']);assert.ok(f.nativeCalls.filter(c=>c==='stop').length>=2);assert.equal(f.calls.some(c=>/subscription-(reserve|consume)/.test(c)),false);
 const again=await f.host.preflightHandoff({estimateTokens:'30'});assert.equal(again.ready,true);assert.equal(f.nativeCalls.filter(c=>c==='create').length,2);
});
for(const condition of [{versionVerified:false},{isolationVerified:false},{stopConfirmed:false}])test('Host preflight reports failed native condition and cannot publish readiness: '+JSON.stringify(condition),async t=>{
 const f=await handoffPreflightFixture(t,condition),result=await f.host.preflightHandoff({estimateTokens:'30'});
 assert.equal(result.ready,false);assert.ok(result.blockers.length);assert.equal(result.model_requests,0);assert.equal(f.state.subscription_invocations,undefined);
 if(condition.versionVerified===false){assert.equal(f.nativeCalls.length,0);assert.ok(result.blockers.includes('native-claude-preflight-version-unverified'));}
});
test('Host preflight refuses an exhausted owner call ceiling before native launch',async t=>{
 const f=await handoffPreflightFixture(t);f.team.native_delivery_policy.max_calls=1;f.state.subscription_invocations={prior:{team:'team',unit_digest:f.unitDigest,purpose:'delivery',delivery_policy_revision:1,state:'settled',charged_tokens:'30'}};
 const result=await f.host.preflightHandoff({estimateTokens:'30'});assert.equal(result.ready,false);assert.ok(result.blockers.includes('delivery-owner-call-ceiling-exceeded'));assert.deepEqual(f.nativeCalls,[]);
});

// A start refused beside a heavy job, through the real peer factories: `heavyJobs` and `registerPeer` inject the
// machine's reading, `spawnProcess` the child. The refusal must leave the owned operation closed, not open for good.
const HEAVY=()=>[{id:'j1',command:'cargo build',host:'mac',started_at:'2026-12-25T00:00:00.000Z'}];
const noSpawn=()=>assert.fail('a refused start must not spawn');
const refusedPeer=()=>Object.assign(new Error('heavy-job-live: claimed while the registration waited'),{code:'heavy-job-live'});
async function epochStop(f){
 const directory=join(f.root,'host','team','runtime'),b=f.team.participants.participant.native_binding;
 const closed=readdirSync(directory).filter(n=>n.endsWith('.closed.json')).map(n=>JSON.parse(readFileSync(join(directory,n),'utf8')));
 const stop=await stopOwnedRuntime({directory,team:'team',participant:'participant',incarnation:'incarnation',epoch:0,descriptorDigest:b.descriptor_digest,timeoutMs:500});
 assert.equal(stop.stopped,true);assert.equal(serializeOwnedRuntimeStopProof(stop).epoch_barrier,true);
 return closed;
}
async function refusedSubscriptionFixture(t,transport,harness='codex',extra=()=>({})){
 const f=fixture(t,{dependencies:{createNativeEndpoint:(d,o)=>realEndpoint(d,{...o,...transport}),ownedSubscriptionCalls:true}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness,cwd:f.root,mode:'read-only',...extra(f.root)}});
 const next=reduceTeamEvent(f.state,{type:'subscription-accounting-enable-v2',team:'team',actor:'owner:'+f.state.owner_hash,at:new Date().toISOString(),policy:{bootstrap:true,billing_policy:'inherited-native'},revision:1});Object.assign(f.team,next.state.teams.team);Object.assign(f.state,next.state);f.state.teams.team=f.team;
 return f;
}
const bootstrapCall={nonce:'refused',estimateTokens:'40',maxTokens:'100'};
const unread=()=>{throw Object.assign(new Error('heavy-jobs-unread: out of file descriptors'),{code:'heavy-jobs-unread'});};
for(const [code,heavyJobs] of [['heavy-job-live',HEAVY],['heavy-jobs-unread',unread]])test('a model inventory refused beside a heavy job closes its operation and records the refusal: '+code,async t=>{
 const f=fixture(t,{dependencies:{createNativeEndpoint:undefined,createNativeModelInventoryEndpoint:d=>realInventoryEndpoint(d,{heavyJobs,spawnProcess:noSpawn})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'codex',cwd:f.root,mode:'read-only'}});
 const result=await f.host.observeModelInventory();
 assert.equal(result.blocker,code);assert.equal(f.team.model_inventory.participant.attempt.blocker,code);
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:0,process_group_closed:true}]);
});
for(const [when,transport] of [
 ['at the factory',{heavyJobs:HEAVY,spawnProcess:noSpawn}],
 ['at the registration, after the lock',{heavyJobs:()=>[],registerPeer:async()=>{throw refusedPeer();},spawnProcess:noSpawn}],
])for(const harness of ['codex','claude'])test(`a ${harness} subscription call refused ${when} closes its operation and shows the refusal`,async t=>{
 const f=await refusedSubscriptionFixture(t,transport,harness);
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'heavy-job-live'});
 assert.equal(f.state.subscription_invocations?.['subscription-refused'],undefined,'nothing was reserved');
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:0,process_group_closed:true}]);
});
test('an OpenCode inventory refused by the second check of its server still records the refusal',async t=>{
 let reads=0;const f=fixture(t,{dependencies:{createNativeEndpoint:undefined,createNativeModelInventoryEndpoint:d=>realInventoryEndpoint(d,{heavyJobs:()=>reads++?HEAVY():[],spawnProcess:noSpawn})}});
 await f.host.bootstrap({participant:'participant',descriptor:{managed:true,harness:'opencode',spawn_server:true,cwd:f.root,mode:'read-only'}});
 assert.equal((await f.host.observeModelInventory()).blocker,'heavy-job-live');assert.equal(reads,2);assert.equal((await epochStop(f)).length,1);
});
// A child without a pid: `kill` ends it, unless the test hands over one that ignores it.
const fakeChild=(kill=child=>{queueMicrotask(()=>child.emit('close',0));return true;})=>{const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>kill(child);return child;};
const REJECTED={error:{code:1,message:'refused by the fixture'}};
function codexChild(answers,cwd,kill){
 const child=fakeChild(kill);
 child.stdin={write(s){const m=JSON.parse(s),result=m.method==='initialize'?{}:answers[m.method]?.(cwd());if(result!==undefined)queueMicrotask(()=>child.stdout.write(JSON.stringify({id:m.id,...(result===REJECTED?REJECTED:{result})})+'\n'));}};
 return child;
}
const startedThread=cwd=>({thread:{id:'t',sessionId:'t',ephemeral:true,forkedFromId:null,cwd,turns:[]},sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'never',model:'m',modelProvider:'openai'});
// The restarted Codex registers again: its first process did run, and the proof of that one's stop is what closes the operation.
const surfaced=root=>{writeFileSync(join(root,'models_cache.json'),JSON.stringify({models:[{slug:'model'}]}));return {executable:process.execPath,model_id:'model',tool_surface:'codex-no-exec-r1',codex_home:root};};
const restarts=[
 ['its MCP servers',{'config/read':()=>({config:{mcp_servers:{fixture:{}}}})}],
 ['the skills',{'config/read':()=>({config:{}}),'skills/list':()=>({data:[{skills:[{name:'one',enabled:true}]}]})},surfaced],
 ['the plugins it reports',{'config/read':()=>({config:{}}),'thread/start':startedThread,'mcpServerStatus/list':()=>({data:[{name:'x',pluginId:'plug@1',runtimeStatus:'ready',tools:{a:{}}}]})}],
];
for(const [site,answers,descriptor] of restarts)test(`a Codex restart without ${site}, refused beside a heavy job, closes its operation on the stopped process`,async t=>{
 let registered=0,spawned=0,f;
 const spawnProcess=()=>{spawned++;return codexChild(answers,()=>f.root);};
 f=await refusedSubscriptionFixture(t,{heavyJobs:()=>[],spawnProcess,registerPeer:async()=>{if(++registered>1)throw refusedPeer();return {setJob(){},release(){}};}},'codex',descriptor);
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'heavy-job-live'});assert.equal(spawned,1);
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:1,process_group_closed:true}]);
});
test('an OpenCode server that failed to start closes its operation on its own proved stop',async t=>{
 const spawnProcess=()=>{const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>true;queueMicrotask(()=>child.emit('close',1));return child;};
 const f=await refusedSubscriptionFixture(t,{heavyJobs:()=>[],registerPeer:async()=>({setJob(){},release(){}}),spawnProcess},'opencode',()=>({spawn_server:true}));
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'native-server-start-failed'});
 assert.deepEqual((await epochStop(f))[0].closure_proofs,[{stopped:true,owned_processes:1,process_group_closed:true}]);
});
// A start that failed after its spawn, with its process proved stopped, closes its operation the same way.
const peerRecord={heavyJobs:()=>[],registerPeer:async()=>({setJob(){},release(){}})};
for(const [when,code,answers,processes] of [
 ['at thread/start','native-rpc-rejected',{'config/read':()=>({config:{}}),'thread/start':()=>REJECTED},1],
 ['at thread/start, after a restart','native-rpc-rejected',{'config/read':()=>({config:{mcp_servers:{fixture:{}}}}),'thread/start':()=>REJECTED},2],
 ['on an empty answer to thread/start','invalid-native-thread',{'config/read':()=>({config:{}}),'thread/start':()=>null},1],
 ['after its thread, at the plugins it reports','native-plugin-config-budget',{'config/read':()=>({config:{}}),'thread/start':startedThread,'mcpServerStatus/list':()=>({data:[{name:'x',pluginId:'p'.repeat(257),runtimeStatus:'ready',tools:{a:{}}}]})},1],
])test(`a Codex start that failed ${when} closes its operation on the stopped process and shows its own code`,async t=>{
 let spawned=0,f;f=await refusedSubscriptionFixture(t,{...peerRecord,spawnProcess:()=>{spawned++;return codexChild(answers,()=>f.root);}});
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code});assert.equal(spawned,processes);
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:1,process_group_closed:true}]);
});
const unhealthy=async()=>({ok:true,body:(async function*(){yield Buffer.from('{"healthy":false}');})()});
const listening=kill=>()=>{const child=fakeChild(kill);queueMicrotask(()=>child.stdout.write('listening http://127.0.0.1:45555\n'));return child;};
test('an OpenCode server that came up and failed its health check closes its operation and shows its own code',async t=>{
 const f=await refusedSubscriptionFixture(t,{...peerRecord,spawnProcess:listening(),fetchImpl:unhealthy},'opencode',()=>({spawn_server:true}));
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'native-version-mismatch'});
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:1,process_group_closed:true}]);
});
test('a Codex tool surface whose model is not in the catalog closes its operation with nothing started',async t=>{
 const f=await refusedSubscriptionFixture(t,{...peerRecord,spawnProcess:noSpawn},'codex',root=>({...surfaced(root),model_id:'absent'}));
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'native-surface-catalog-unavailable'});
 const closed=await epochStop(f);assert.equal(closed.length,1);assert.deepEqual(closed[0].closure_proofs,[{stopped:true,owned_processes:0,process_group_closed:true}]);
});
// Each stop is waited for three seconds, so they all wait together. A restarted Codex must not pass off the proved
// stop of its first process as its own, at any of the three places it restarts.
test('a failed start whose process ignores its stop still leaves its operation open, for Codex, restarted or not, and OpenCode',t=>Promise.all([
 ...restarts.map(([site,answers,descriptor])=>{let spawned=0;return ['codex',cwd=>spawned++?codexChild({...answers,'thread/start':()=>REJECTED},cwd,()=>true):codexChild(answers,cwd),descriptor,'codex without '+site,()=>assert.equal(spawned,2)];}),
 ['codex',()=>codexChild({'config/read':()=>({config:{}}),'thread/start':()=>REJECTED},()=>'',()=>true)],
 ['opencode',listening(()=>true),()=>({spawn_server:true})],
].map(async([harness,spawnProcess,extra,label=harness,check=()=>{}])=>{
 let f;f=await refusedSubscriptionFixture(t,{...peerRecord,spawnProcess:()=>spawnProcess(()=>f.root),fetchImpl:unhealthy},harness,extra);
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'owned-runtime-stop-unconfirmed'},label);check();
 await assert.rejects(epochStop(f),{code:'owned-runtime-operation-stop-unconfirmed'},label);
})));
test('a start that failed without a proved stop still leaves its operation open',async t=>{
 const f=await refusedSubscriptionFixture(t,{heavyJobs:()=>[],registerPeer:async()=>({setJob(){},release(){}}),spawnProcess:()=>{throw Object.assign(new Error('heavy-job-live'),{code:'heavy-job-live'});}});
 await assert.rejects(f.host.subscriptionBootstrap(bootstrapCall),{code:'owned-runtime-stop-unconfirmed'});
 await assert.rejects(epochStop(f),{code:'owned-runtime-operation-stop-unconfirmed'});
});
test('a handoff preflight refused beside a heavy job names it and closes its operation',async t=>{
 const f=await handoffPreflightFixture(t);f.dependencies.createNativeEndpoint=(d,o)=>realEndpoint(d,{...o,heavyJobs:HEAVY,spawnProcess:noSpawn});
 const result=await f.host.preflightHandoff({estimateTokens:'30'});
 assert.equal(result.ready,false);assert.deepEqual(result.blockers,['heavy-job-live']);assert.equal(result.native.closed,false);
 const directory=join(f.root,'host','team','runtime');assert.equal(readdirSync(directory).filter(n=>n.endsWith('.closed.json')).length,1);
});
