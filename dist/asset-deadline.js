// Some browser image loaders cannot be aborted. A late texture must still be
// released once its caller has proceeded with a fallback.
export function withAssetDeadline(pending,timeout,dispose){
 if(!Number.isFinite(timeout))return pending;
 let timer,expired=false;
 const result=pending.then(asset=>{
  if(!expired)return asset;
  dispose?.(asset);
 });
 const limit=new Promise((_,reject)=>{
  timer=setTimeout(()=>{expired=true;reject(new DOMException('资源下载超时','TimeoutError'));},Math.max(0,timeout));
 });
 return Promise.race([result,limit]).finally(()=>clearTimeout(timer));
}
