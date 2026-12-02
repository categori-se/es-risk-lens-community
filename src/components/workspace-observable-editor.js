import {parseNotebookCells} from '../lib/workspace-notebook-cells.js';

const assetRoot='/notebook-editor-assets/';
const workerLabels=new Set(['editor.worker','ts.worker','html.worker','json.worker','css.worker']);
const filename=value=>typeof value==='string'&&/^[A-Za-z0-9_.-]+\.(?:js|html)$/.test(value);
let assets;
const workerSources=new Map();
async function editorAssets(view){
  assets??=(async()=>{const response=await view.fetch(assetRoot+'manifest.json',{credentials:'same-origin',cache:'no-cache'});if(!response.ok)throw Error('Notebook editor assets are unavailable.');const manifest=await response.json();if(!filename(manifest.inlineSandbox)||!manifest.inlineWorkers)throw Error('Rebuild the notebook editor assets to open this canvas.');for(const label of workerLabels)if(!filename(manifest.inlineWorkers[label]))throw Error('Notebook language worker assets are incomplete.');return manifest;})().catch(error=>{assets=null;throw error;});
  return assets;
}
function appearance(doc){const view=doc.defaultView,style=view.getComputedStyle(doc.body),palette={};for(const name of ['--bg','--surface','--surface-2','--ink','--muted','--line','--line-strong','--green','--green-soft','--red']){const color=style.getPropertyValue(name).trim();const probe=doc.createElement('span');probe.style.color=color||'inherit';probe.hidden=true;doc.body.append(probe);palette[name]=view.getComputedStyle(probe).color;probe.remove();}const channels=palette['--surface'].match(/[\d.]+/g)?.slice(0,3).map(Number);return {palette,theme:channels&&channels.reduce((sum,value)=>sum+value,0)<384?'dark':'light'};}

/** The complete editor and actual output DOM live together in an opaque frame.
 * The account host receives authored source, never executable output markup. */
export function mountWorkspaceObservableEditor(root,{source,readOnly=false,modelKey='',onChange,onSave}={}){
  parseNotebookCells('observable',source);
  const doc=root.ownerDocument,view=doc.defaultView;
  let currentSource=source,locked=Boolean(readOnly),disposed=false,session,manifest,sequence=0,readyFinish,readyReject;
  const pending=new Map(),workerCounts=new Map();
  root.classList.add('workspace-observable-editor-host');
  root.innerHTML='<p class="wo-editor-status" role="status">Opening notebook editor…</p>';
  const status=root.querySelector('.wo-editor-status');
  const ready=new Promise((resolve,reject)=>{readyFinish=resolve;readyReject=reject;});
  // Avoid unhandled rejection when the user leaves before an optional flush.
  ready.catch(()=>{});
  function announce(text,error=false){if(disposed)return;status.textContent=text;status.setAttribute('role',error?'alert':'status');status.hidden=!text;}
  function sendState(){if(session?.connected)session.port.postMessage({type:'state',source:currentSource,readOnly:locked,revision:++sequence,...appearance(doc)});}
  function acceptSource(value){if(locked||typeof value!=='string'||value.length>2000000)return false;parseNotebookCells('observable',value);if(value!==currentSource){currentSource=value;onChange?.(value);}return true;}
  async function worker(data){
    if(!Number.isSafeInteger(data.request)||!workerLabels.has(data.label))return;
    const count=workerCounts.get(data.label)||0;if(count>=3)return;workerCounts.set(data.label,count+1);
    try{const name=manifest.inlineWorkers[data.label];if(!workerSources.has(name))workerSources.set(name,view.fetch(assetRoot+name,{credentials:'omit'}).then(async response=>{if(!response.ok)throw Error('Notebook language worker could not load.');const text=await response.text();if(text.length>16000000)throw Error('Notebook language worker exceeds its size limit.');return text;}).catch(error=>{workerSources.delete(name);throw error;}));const text=await workerSources.get(name);if(!disposed)session.port.postMessage({type:'worker-response',request:data.request,source:text});}catch(error){if(!disposed)session.port.postMessage({type:'worker-response',request:data.request,error:String(error.message).slice(0,500)});}
  }
  void(async()=>{
    try{
      manifest=await editorAssets(view);if(disposed)return;
      const frame=doc.createElement('iframe');frame.dataset.woEditorFrame='';frame.title='Observable Notebook — Cells and Live Outputs';frame.className='wo-editor-frame';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
      const channel=new view.MessageChannel();session={frame,port:channel.port1,connected:false};
      const timer=view.setTimeout(()=>{const error=Error('Notebook editor did not start. Reopen it to retry.');announce(error.message,true);readyReject(error);},20000);
      session.finish=()=>view.clearTimeout(timer);
      session.port.onmessage=event=>{
        if(disposed)return;const data=event.data;
        if(data==='ready'){session.connected=true;session.finish();announce('');sendState();readyFinish();return;}
        if(data?.type==='height'&&Number.isFinite(data.height)){frame.style.height=Math.max(180,Math.min(80000,Math.ceil(data.height)))+'px';return;}
        if(data?.type==='worker-request'){void worker(data);return;}
        if(data?.type==='source'){try{acceptSource(data.source);}catch(error){announce(error.message,true);}return;}
        if(data?.type==='save'){if(!locked)onSave?.();return;}
        if(data?.type==='flushed'){
          const request=pending.get(data.request);if(!request)return;pending.delete(data.request);view.clearTimeout(request.timer);
          try{if(!locked&&!acceptSource(data.source))throw Error('The notebook editor did not provide valid source.');request.resolve();}catch(error){request.reject(error);}return;
        }
      };
      frame.addEventListener('load',()=>{if(!disposed)frame.contentWindow.postMessage('esia-observable-editor-connect','*',[channel.port2]);},{once:true});
      frame.src=assetRoot+manifest.inlineSandbox;root.append(frame);
    }catch(error){announce(error.message,true);readyReject(error);}
  })();
  const media=view.matchMedia?.('(prefers-color-scheme: dark)');
  function updateAppearance(){if(session?.connected)session.port.postMessage({type:'settings',readOnly:locked,...appearance(doc)});}
  const observer=new view.MutationObserver(updateAppearance);observer.observe(doc.documentElement,{attributes:true,attributeFilter:['data-app-theme','data-theme','class']});media?.addEventListener('change',updateAppearance);
  return {ready,isReady:()=>Boolean(session?.connected),
    update(next={}){if(disposed)return;const changed=typeof next.source==='string'&&next.source!==currentSource;if(changed){parseNotebookCells('observable',next.source);currentSource=next.source;}const access=typeof next.readOnly==='boolean'&&next.readOnly!==locked;if(typeof next.readOnly==='boolean')locked=next.readOnly;if(changed)sendState();else if(access)updateAppearance();},
    async flush(){await ready;if(disposed)throw Error('Notebook editor closed before saving.');const request=++sequence;return new Promise((resolve,reject)=>{const timer=view.setTimeout(()=>{pending.delete(request);reject(Error('Notebook source did not finish synchronizing. Try Save again.'));},10000);pending.set(request,{resolve,reject,timer});session.port.postMessage({type:'flush',request});});},
    dispose(){disposed=true;observer.disconnect();media?.removeEventListener('change',updateAppearance);session?.finish?.();session?.port.close();for(const request of pending.values()){view.clearTimeout(request.timer);request.reject(Error('Notebook closed before saving.'));}pending.clear();readyReject(Error('Notebook editor closed.'));root.replaceChildren();root.classList.remove('workspace-observable-editor-host');}
  };
}
