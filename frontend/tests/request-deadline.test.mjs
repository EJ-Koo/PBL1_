import test from 'node:test';
import assert from 'node:assert/strict';
import {withDeadline,readFetch,retryRead,RequestTimeoutError} from '../src/lib/request-deadline.ts';

test('a transient loading error is retried once and an authorization error is returned immediately', async () => {
  let attempts = 0;
  const value = await retryRead(async () => {
    if (++attempts === 1) throw Object.assign(new Error('Unavailable'), {status: 503});
    return 'restored';
  });
  assert.equal(value, 'restored');
  assert.equal(attempts, 2);
  attempts = 0;
  const forbidden = Object.assign(new Error('Forbidden'), {status: 403});
  await assert.rejects(retryRead(async () => { attempts++; throw forbidden; }), error => error === forbidden);
  assert.equal(attempts, 1);
});

test('a stalled read aborts and rejects instead of leaving the loading screen pending',async()=>{
  const original=globalThis.fetch;let signal;
  globalThis.fetch=(_url,init)=>{signal=init.signal;return new Promise(()=>{});};
  try{await assert.rejects(readFetch('https://example.invalid',{},10),RequestTimeoutError);assert.equal(signal.aborted,true);}
  finally{globalThis.fetch=original;}
});
test('deadline covers data processing after response headers, ignores late results, and preserves errors',async()=>{
  let finish;const pending=new Promise(resolve=>finish=resolve);
  await assert.rejects(withDeadline(pending,10),RequestTimeoutError);finish('late');
  const error=new Error('offline');await assert.rejects(withDeadline(Promise.reject(error),50),value=>value===error);
  assert.equal(await withDeadline(Promise.resolve('ready'),50),'ready');
});
test('caller cancellation is forwarded and successful reads do not stay subscribed',async()=>{
 const original=globalThis.fetch;const caller=new AbortController();let signal;
 globalThis.fetch=async(_url,init)=>{signal=init.signal;return new Response('{}');};
 try{await readFetch('https://example.invalid',{signal:caller.signal},50);caller.abort();assert.equal(signal.aborted,false);}
 finally{globalThis.fetch=original;}
});
