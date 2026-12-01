import test from 'node:test';
import assert from 'node:assert/strict';
import {withDeadline,readFetch,RequestTimeoutError} from '../src/lib/request-deadline.ts';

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
