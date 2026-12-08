export class RequestTimeoutError extends Error {
  constructor() { super('서버 응답이 늦어지고 있어요. 잠시 후 다시 시도해주세요.'); this.name='RequestTimeoutError'; }
}

export function withDeadline<T>(task: Promise<T>, milliseconds: number, onTimeout?:()=>void): Promise<T> {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ reject(new RequestTimeoutError()); onTimeout?.(); },milliseconds);
    task.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });
}

export async function retryRead<T>(read: () => Promise<T>): Promise<T> {
  try { return await read(); }
  catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
    if (typeof status === 'number' && status < 500 && status !== 408 && status !== 429) throw error;
    await new Promise(resolve => setTimeout(resolve, 400));
    return read();
  }
}

// Bound reads only. A slow diary write must never be reported as failed while it may still save.
export async function readFetch(url:string, init:RequestInit={}, milliseconds=30_000):Promise<Response> {
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(init.signal?.aborted)abort();
  else init.signal?.addEventListener('abort',abort,{once:true});
  try { return await withDeadline(fetch(url,{...init,signal:controller.signal}),milliseconds,abort); }
  finally { init.signal?.removeEventListener('abort',abort); }
}
