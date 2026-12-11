import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignupOtp, otpInput, validOtp, secondsLeft, otpClock, SIGNUP_OTP_KEY } from '../src/lib/signup-otp.ts';
import { createSessionManager } from '../src/lib/session-core.ts';

const email='test@example.com';
const tokens={access_token:'access',refresh_token:'refresh',user_id:'owner'};
function fixture(initial) {
  let time=1000000, revision=0;
  const memory=new Map(initial ? [[SIGNUP_OTP_KEY,JSON.stringify(initial)]] : []), calls=[];
  const deps={
    storage:{async getItem(k){return memory.get(k)??null;}, async setItem(k,v){memory.set(k,v);},async removeItem(k){memory.delete(k);}},
    now:()=>time, sessionRevision:()=>revision,
    async verify(...args){calls.push(['verify',...args]);return tokens;},async resend(...args){calls.push(['resend',...args]);},
    async establish(...args){calls.push(['establish',...args]);},
  };
  const c=createSignupOtp(deps);
  return {c,deps,calls,memory,advance(ms){time+=ms;c.tick();},switchAccount(){revision++;}};
}
test('6 ASCII digits, leading zeroes, full paste, and non-numeric input',()=>{
  assert.equal(otpInput('012345'),'012345'); assert.equal(otpInput('12a3-45 6'),'123456');
  assert.equal(otpInput('1234567'),'123456');assert.equal(otpInput('１２３４５６'),'');
  for(const code of ['','12345','1234567','12a456','12345\n'])assert.equal(validOtp(code),false);
  assert.equal(validOtp('012345'),true);assert.equal(otpClock(600),'10:00');assert.equal(secondsLeft(1001,1),1);
});
test('signup starts 10 minute expiry and 60 second resend; persistence contains no code/password',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('123456');
  const s=f.c.getSnapshot();assert.equal(secondsLeft(s.expiresAt,s.now),600);assert.equal(secondsLeft(s.resendAt,s.now),60);
  assert.deepEqual(Object.keys(JSON.parse(f.memory.get(SIGNUP_OTP_KEY))).sort(),['email','expiresAt','resendAt']);
});
test('a signup invitation survives OTP restoration and resend',async()=>{
  const f=fixture();
  await f.c.restore();
  await f.c.sent(email,'ABCD2345');
  f.advance(60000);
  const restored=createSignupOtp(f.deps);
  await restored.restore();
  assert.equal(restored.getSnapshot().inviteCode,'ABCD2345');
  assert.equal(await restored.resend(),true);
  assert.equal(JSON.parse(f.memory.get(SIGNUP_OTP_KEY)).inviteCode,'ABCD2345');
  await restored.changeEmail();
  assert.equal(restored.getSnapshot().inviteCode,undefined);
  assert.equal(f.memory.has(SIGNUP_OTP_KEY),false);
});
test('incomplete OTP and expired OTP never call verification',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('12345');assert.equal(await f.c.verify(),false);
  f.c.setCode('123456');f.advance(600000);assert.equal(await f.c.verify(),false);assert.equal(f.calls.length,0);
});
test('60 second cooldown blocks resend even when handler is invoked directly; reset follows success only',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('123456');
  assert.equal(await f.c.resend(),false);f.advance(59000);assert.equal(await f.c.resend(),false);
  f.advance(1000);assert.equal(await f.c.resend(),true);
  const s=f.c.getSnapshot();assert.equal(s.code,'');assert.equal(secondsLeft(s.expiresAt,s.now),600);assert.equal(secondsLeft(s.resendAt,s.now),60);
  assert.equal(f.calls.filter(x=>x[0]==='resend').length,1);
});
test('reload resumes email and original deadlines without automatically sending email',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.advance(45000);
  const restored=createSignupOtp(f.deps);await restored.restore();const s=restored.getSnapshot();
  assert.equal(s.phase,'code');assert.equal(s.email,email);assert.equal(secondsLeft(s.expiresAt,s.now),555);assert.equal(secondsLeft(s.resendAt,s.now),15);assert.equal(f.calls.length,0);
});
test('expired restored code can be resent; unknown email can resume without password or signup',async()=>{
  const f=fixture({email,expiresAt:500000,resendAt:0});await f.c.restore();assert.equal(await f.c.resend(),true);
  await f.c.changeEmail();assert.equal(f.memory.has(SIGNUP_OTP_KEY),false);f.c.setEmail('wrong');f.c.resume();assert.equal(f.c.getSnapshot().phase,'email');
  f.c.setEmail(email);f.c.resume();f.c.setCode('123456');assert.equal(await f.c.verify(),true);
});
test('double verify and resend during verification are blocked; session established once after verification',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('012345');f.advance(60000);
  let finish;f.deps.verify=()=>new Promise(resolve=>finish=resolve);
  const first=f.c.verify();assert.equal(f.c.getSnapshot().busy,'verify');assert.equal(await f.c.verify(),false);assert.equal(await f.c.resend(),false);
  finish(tokens);assert.equal(await first,true);assert.equal(f.calls.filter(x=>x[0]==='establish').length,1);assert.equal(f.memory.has(SIGNUP_OTP_KEY),false);
});
test('double resend and verify during resend are blocked',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.advance(60000);let finish;
  f.deps.resend=()=>new Promise(resolve=>finish=resolve);const first=f.c.resend();
  assert.equal(await f.c.resend(),false);assert.equal(await f.c.verify(),false);finish();assert.equal(await first,true);
});
test('wrong/expired/network errors show an error and never establish sessions',async()=>{
  for(const message of ['인증번호가 올바르지 않거나 만료됐어요.','네트워크를 확인해주세요.']){
    const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('123456');f.deps.verify=async()=>{throw Error(message);};
    assert.equal(await f.c.verify(),false);assert.equal(f.c.getSnapshot().error,message);assert.equal(f.c.getSnapshot().busy,null);assert.equal(f.calls.length,0);
  }
});
test('resend failure does not reset code/expiry and rate-limit wait is honored',async()=>{
  const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('123456');f.advance(61000);const expiry=f.c.getSnapshot().expiresAt;
  f.deps.resend=async()=>{throw Object.assign(Error('발송 제한'),{retryAfter:60});};
  assert.equal(await f.c.resend(),false);assert.equal(f.c.getSnapshot().expiresAt,expiry);assert.equal(f.c.getSnapshot().code,'123456');assert.equal(secondsLeft(f.c.getSnapshot().resendAt,f.c.getSnapshot().now),60);
});
test('late OTP response cannot replace another account or establish after leaving screen',async()=>{
  for(const change of ['account','unmount']){
    const f=fixture();await f.c.restore();await f.c.sent(email);f.c.setCode('123456');let finish;
    f.deps.verify=()=>new Promise(resolve=>finish=resolve);const first=f.c.verify();
    if(change==='account')f.switchAccount();else f.c.stop();finish(tokens);
    assert.equal(await first,false);assert.equal(f.calls.length,0);
  }
});
test('verified tokens use the existing session manager and survive session restore',async()=>{
  let persisted=null;
  const session=createSessionManager({storage:{getItem:async()=>persisted,setItem:async value=>{persisted=value;},removeItem:async()=>{persisted=null;}},refresh:async()=>tokens,validate:async()=>{}});
  const f=fixture();f.deps.establish=(value,email)=>session.establish({...value,email});
  await f.c.restore();await f.c.sent(email);f.c.setCode('012345');assert.equal(await f.c.verify(),true);
  assert.equal(session.getSnapshot().session.user_id,'owner');assert.equal(JSON.parse(persisted).refresh_token,'refresh');
  const restored=createSessionManager({storage:{getItem:async()=>persisted,setItem:async value=>{persisted=value;},removeItem:async()=>{}},refresh:async()=>tokens,validate:async()=>{}});
  await restored.restore();assert.equal(restored.getSnapshot().session.user_id,'owner');assert.equal(restored.getSnapshot().session.email,email);
});
test('corrupt storage and unavailable storage allow manual resumption',async()=>{
  const f=fixture();f.memory.set(SIGNUP_OTP_KEY,'invalid');await f.c.restore();assert.equal(f.c.getSnapshot().restoring,false);
  f.deps.storage.setItem=async()=>{throw Error('denied');};await f.c.sent(email);assert.equal(f.c.getSnapshot().phase,'code');assert.match(f.c.getSnapshot().notice,/저장하지 못/);
});
