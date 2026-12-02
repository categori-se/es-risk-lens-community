const MAX_SOURCE = 2 * 1024 * 1024, MAX_RICH_TEXT = 200000, MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const text = value => typeof value === 'string' ? value : Array.isArray(value) && value.every(line => typeof line === 'string') ? value.join('') : '';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const ansi = value => text(value).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
const htmlTags = new Set('a abbr b blockquote br caption code col colgroup dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr i img kbd li ol p pre s samp small span strong sub summary sup table tbody td th thead tfoot tr u ul var'.split(' '));
const blockedTags = new Set('script style iframe object embed template noscript textarea xmp plaintext title head svg math'.split(' '));
const svgTags = new Map('svg g path rect circle ellipse line polyline polygon text tspan title desc defs linearGradient radialGradient stop clipPath mask use symbol'.split(' ').map(name => [name.toLowerCase(), name]));
const svgAttributes = new Map('id width height viewBox preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry d points transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity font-family font-size font-weight text-anchor dominant-baseline dx dy offset stop-color stop-opacity clip-path clipPathUnits maskUnits gradientUnits gradientTransform spreadMethod href'.split(' ').map(name => [name.toLowerCase(), name]));
const framePolicy = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";

function notebookDocument(source) {
  if (typeof source !== 'string' || new TextEncoder().encode(source).length > MAX_SOURCE) throw new Error('Notebook viewing is limited to 2 MiB of native source.');
  let notebook;try {notebook = JSON.parse(source.replace(/^\uFEFF/, ''));} catch {throw new Error('Choose valid Jupyter notebook JSON.');}
  if (!object(notebook) || notebook.nbformat !== 4 || !object(notebook.metadata) || !Array.isArray(notebook.cells) || notebook.cells.length > 1000) throw new Error('Choose a Jupyter notebook in nbformat 4 with at most 1,000 cells.');
  let outputCount=0;
  for (const cell of notebook.cells) if (!object(cell) || !['markdown','code','raw'].includes(cell.cell_type) || typeof cell.source !== 'string' && !(Array.isArray(cell.source) && cell.source.every(line => typeof line === 'string')) || cell.cell_type === 'code' && (!Array.isArray(cell.outputs) || cell.outputs.length > 200)) throw new Error('The notebook contains an invalid cell or too many saved outputs.');
  for(const cell of notebook.cells)outputCount+=cell.outputs?.length||0;
  if(outputCount>2000)throw new Error('Notebook viewing is limited to 2,000 saved outputs.');
  return notebook;
}

function decodeEntities(value) {
  const named = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',ndash:'–',mdash:'—',hellip:'…',copy:'©',micro:'µ'};
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,10});/gi, (match, name) => {
    if (name[0] !== '#') return named[name.toLowerCase()] ?? match;
    const number = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2),16) : Number(name.slice(1));
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : '';
  });
}

// A small tokenizer reconstructs allowlisted markup. Untrusted markup is never
// assigned to a host element or parsed into a document that can load resources.
function *markupTokens(source) {
  let cursor = 0, count = 0;
  while (cursor < source.length && count++ < 12000) {
    const start = source.indexOf('<',cursor);
    if (start < 0) {yield {text:source.slice(cursor)};return;}
    if (start > cursor) yield {text:source.slice(cursor,start)};
    if (source.startsWith('<!--',start)) {const end = source.indexOf('-->',start+4);cursor = end < 0 ? source.length : end+3;continue;}
    const match = /^<(\/?)\s*([A-Za-z][\w:-]*)(?=[\s/>])/.exec(source.slice(start));
    if (!match) {yield {text:'<'};cursor = start+1;continue;}
    let quote = '', end = start+match[0].length;
    for (;end < source.length;end++) {const character=source[end];if(quote){if(character===quote)quote='';}else if(character==='"'||character==="'")quote=character;else if(character==='>')break;}
    if (end === source.length) {yield {text:source.slice(start)};return;}
    yield {name:match[2].toLowerCase(),closing:Boolean(match[1]),attributes:source.slice(start+match[0].length,end).replace(/\/$/,''),selfClosing:/\/\s*>$/.test(source.slice(start,end+1))};cursor=end+1;
  }
}

function attributes(source) {
  const result = new Map(), pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of source.matchAll(pattern)) if (!result.has(match[1].toLowerCase())) result.set(match[1].toLowerCase(),decodeEntities(match[2]??match[3]??match[4]));
  return result;
}

function rasterData(value, mime, view) {
  const base64=text(value).replace(/\s/g,'');
  if (!['image/png','image/jpeg'].includes(mime) || !base64 || base64.length > Math.ceil(MAX_IMAGE_BYTES/3)*4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length%4) return null;
  let bytes;try {bytes=view.atob(base64);}catch{return null;}
  if(bytes.length>MAX_IMAGE_BYTES)return null;
  if(mime==='image/png') {
    if(bytes.length<24||bytes.slice(0,8)!=='\x89PNG\r\n\x1a\n'||bytes.slice(12,16)!=='IHDR')return null;
    const number=offset=>((bytes.charCodeAt(offset)*0x1000000)+(bytes.charCodeAt(offset+1)<<16)+(bytes.charCodeAt(offset+2)<<8)+bytes.charCodeAt(offset+3));
    const width=number(16),height=number(20);if(!width||!height||width>16384||height>16384||width*height>16777216)return null;
  } else {
    if(bytes.length<4||bytes.charCodeAt(0)!==255||bytes.charCodeAt(1)!==216||bytes.charCodeAt(2)!==255||bytes.charCodeAt(bytes.length-2)!==255||bytes.charCodeAt(bytes.length-1)!==217)return null;
    let cursor=2,dimensions=false;
    while(cursor+3<bytes.length){
      if(bytes.charCodeAt(cursor++)!==255)break;while(bytes.charCodeAt(cursor)===255)cursor++;const marker=bytes.charCodeAt(cursor++);
      if(marker===217||marker===218)break;if(marker>=208&&marker<=215||marker===1)continue;
      const length=(bytes.charCodeAt(cursor)<<8)+bytes.charCodeAt(cursor+1);if(length<2||cursor+length>bytes.length)return null;
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){
        if(length<7)return null;const height=(bytes.charCodeAt(cursor+3)<<8)+bytes.charCodeAt(cursor+4),width=(bytes.charCodeAt(cursor+5)<<8)+bytes.charCodeAt(cursor+6);
        if(!height||!width||width>16384||height>16384||width*height>16777216)return null;dimensions=true;break;
      }
      cursor+=length;
    }
    if(!dimensions)return null;
  }
  return `data:${mime};base64,${base64}`;
}

function embeddedRaster(value,view) {
  const match=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/i.exec(value||'');
  return match?rasterData(match[2],match[1].toLowerCase(),view):null;
}

function svgAttribute(name,value) {
  if(name==='id')return /^[A-Za-z_][\w.-]{0,100}$/.test(value)?value:null;
  if(name==='href')return /^#[A-Za-z_][\w.-]{0,100}$/.test(value)?value:null;
  if(['fill','stroke','clip-path','mask'].includes(name)&&/^url\(\s*#[A-Za-z_][\w.-]{0,100}\s*\)$/.test(value))return value;
  if(/(?:url\s*\(|expression|javascript|data:|https?:|[<>"'{};\\])/i.test(value)||value.length>30000)return null;
  if(name==='d')return /^[MmZzLlHhVvCcSsQqTtAaEe0-9.,+\-\s]*$/.test(value)?value:null;
  return /^[A-Za-z0-9_#.,+%()\-\s]*$/.test(value)?value:null;
}

function svgGeometry(attrs) {
  const length=value=>{const match=/^(\d+(?:\.\d*)?|\.\d+)\s*(px|pt|pc|in|cm|mm)?$/i.exec(value||'');if(!match)return null;const number=Number(match[1])*({px:1,pt:96/72,pc:16,in:96,cm:96/2.54,mm:96/25.4}[match[2]?.toLowerCase()||'px']);return Number.isFinite(number)&&number>0&&number<=10000000?number:null;};
  const box=(attrs.get('viewbox')||'').trim().split(/[\s,]+/).map(Number),hasBox=box.length===4&&box.every(Number.isFinite)&&box[2]>0&&box[3]>0;
  const width=length(attrs.get('width')),height=length(attrs.get('height')),percentage=/^(\d+(?:\.\d+)?)%$/.exec(attrs.get('width')||'');
  const ratio=width&&height?height/width:hasBox?box[3]/box[2]:height?height/(width||300):150/(width||300);
  const naturalWidth=width||(height&&hasBox?height/ratio:hasBox?box[2]:300);
  return {width:Number.isFinite(naturalWidth)&&naturalWidth>0&&naturalWidth<=10000000?naturalWidth:300,ratio:Number.isFinite(ratio)&&ratio>0?ratio:.5,percentage:percentage?Math.min(1,Math.max(0,Number(percentage[1])/100)):null};
}

function safeRichMarkup(source,{svg=false,view}={}) {
  source=text(source);if(!source||source.length>MAX_RICH_TEXT)return null;
  let result='',blocked='',blockedDepth=0,sawSvg=false,rows=0,geometry=null;
  for(const token of markupTokens(source)) {
    if(token.text!==undefined){if(!blocked)result+=escapeHtml(decodeEntities(token.text));continue;}
    const name=token.name;
    if(blocked){if(name===blocked){if(token.closing){if(--blockedDepth===0)blocked='';}else if(!token.selfClosing)blockedDepth++;}continue;}
    const denied=svg?new Set(['script','style','foreignobject','iframe','object','embed','image','animate','animatetransform','set']):blockedTags;
    if(denied.has(name)){if(!token.closing&&!token.selfClosing&&!['embed','image'].includes(name)){blocked=name;blockedDepth=1;}continue;}
    const tag=svg?svgTags.get(name):htmlTags.has(name)?name:null;if(!tag)continue;
    if(token.closing){if(!['img','br','hr','col'].includes(tag))result+=`</${tag}>`;continue;}
    const attrs=attributes(token.attributes),kept=[];
    if(svg){
      if(name==='svg'){sawSvg=true;geometry??=svgGeometry(attrs);kept.push('xmlns="http://www.w3.org/2000/svg"');}
      for(const [key,value]of attrs){const canonical=svgAttributes.get(key);if(!canonical)continue;const safe=svgAttribute(key,value);if(safe!==null)kept.push(`${canonical}="${escapeHtml(safe)}"`);}
      // Common plotting exporters use style for paint and typography. Retain
      // only the same safe SVG presentation properties, never arbitrary CSS.
      const styles=[];for(const declaration of (attrs.get('style')||'').split(';')){const index=declaration.indexOf(':');if(index<0)continue;const key=declaration.slice(0,index).trim(),value=declaration.slice(index+1).trim();if(!['fill','stroke','stroke-width','opacity','fill-opacity','stroke-opacity','font-size','font-weight','font-family','text-anchor'].includes(key))continue;const safe=svgAttribute(key,value);if(safe!==null)styles.push(`${key}:${safe}`);}
      if(styles.length)kept.push(`style="${escapeHtml(styles.join(';'))}"`);
    }else{
      if(name==='tr')rows++;
      for(const key of ['colspan','rowspan'])if(/^(?:[1-9]|[1-9]\d|100)$/.test(attrs.get(key)||''))kept.push(`${key}="${attrs.get(key)}"`);
      if(['left','center','right'].includes(attrs.get('align')))kept.push(`align="${attrs.get('align')}"`);
      if(name==='img'){const src=embeddedRaster(attrs.get('src'),view);if(!src)continue;kept.push(`src="${escapeHtml(src)}"`,`alt="${escapeHtml((attrs.get('alt')||'Saved notebook image').slice(0,300))}"`);}
    }
    result+=`<${tag}${kept.length?' '+kept.join(' '):''}${svg&&token.selfClosing?'/':''}>`;
  }
  return svg&&!sawSvg?null:{markup:result,rows,geometry};
}

/** Static GitHub-style document rendering. Source, saved outputs and metadata
 * are read only; no kernel, API, worker, network import or publication runs. */
export function mountWorkspaceJupyterViewer(root,{source,readOnly=true,createCodeEditor}={}) {
  if(!root?.ownerDocument)throw new Error('Choose a notebook viewer host.');
  const doc=root.ownerDocument,view=doc.defaultView,editors=new Set(),frames=new Set();let disposed=false,currentSource='',generation=0,renderedImages=0,renderedFrames=0;
  const node=(tag,className,value)=>{const element=doc.createElement(tag);if(className)element.className=className;if(value!==undefined)element.textContent=value;return element;};
  root.classList.add('workspace-jupyter-viewer');
  const bounded=(value,limit=MAX_RICH_TEXT)=>{const content=ansi(value);return content.length>limit?content.slice(0,limit)+'\n… Saved output truncated for display.':content;};
  const notice=(target,message)=>target.append(node('p','wj-output-note',message));
  const safeLink=value=>{try{const url=new URL(value);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return /^#[A-Za-z][\w.-]*$/.test(value)?value:null;}};
  const selectedTheme=()=>{const explicit=doc.documentElement.dataset.appTheme||doc.documentElement.dataset.theme;return ['light','dark'].includes(explicit)?explicit:'light dark';};
  function resizeSvgFrames(){for(const record of frames)if(record.geometry){const available=record.target.getBoundingClientRect().width||record.target.clientWidth,geometry=record.geometry,width=available?geometry.percentage===null?Math.min(geometry.width,Math.max(1,available-16)):Math.max(1,available-16)*geometry.percentage:geometry.width;record.iframe.style.height=`${Math.round(Math.min(580,Math.max(96,width*geometry.ratio+16)))}px`;}}

  function image(target,data,mime,alt='Saved notebook image') {
    if(renderedImages>=100)return false;const src=rasterData(data,mime,view);if(!src)return false;renderedImages++;
    const img=node('img','wj-image');img.src=src;img.alt=alt;img.loading='lazy';img.decoding='async';target.append(img);return true;
  }

  function frame(target,value,{svg=false,title='Saved HTML Output'}={}) {
    if(renderedFrames>=100)return false;const safe=safeRichMarkup(value,{svg,view});if(!safe)return false;renderedFrames++;
    const iframe=node('iframe','wj-rich-frame');iframe.title=title;iframe.setAttribute('sandbox','');iframe.referrerPolicy='no-referrer';iframe.loading='lazy';
    iframe.style.height=`${svg?116:Math.min(580,Math.max(120,safe.rows*31+45))}px`;
    const theme=selectedTheme();
    const svgWidth=svg&&safe.geometry?`body>svg{width:${safe.geometry.percentage===null?safe.geometry.width+'px':safe.geometry.percentage*100+'%'}}`:'';
    const css=`:root{color-scheme:${theme}}body{margin:0;padding:8px;color:CanvasText;background:Canvas;font:13px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}table{border-collapse:collapse;max-width:100%;font-size:13px}th,td{padding:6px 10px;text-align:left;border:1px solid color-mix(in srgb,CanvasText 22%,Canvas);vertical-align:top}th{font-weight:650;background:color-mix(in srgb,CanvasText 6%,Canvas)}pre{white-space:pre-wrap;overflow:auto}img,svg{display:block;max-width:100%;height:auto}svg{max-height:540px;background:#fff;color:#111}${svgWidth}p{margin:6px 0}`;
    iframe.srcdoc=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${escapeHtml(framePolicy)}"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>${safe.markup}</body></html>`;
    frames.add({iframe,theme,target,geometry:svg?safe.geometry:null});target.append(iframe);if(svg)resizeSvgFrames();return true;
  }

  function inline(target,value,attachments={},depth=0) {
    if(depth>4){target.append(doc.createTextNode(value));return;}
    let cursor=0;
    while(cursor<value.length){
      const rest=value.slice(cursor),imageStart=rest.startsWith('!['),linkStart=rest.startsWith('[');
      if(imageStart||linkStart){
        const labelStart=cursor+(imageStart?2:1),middle=value.indexOf('](',labelStart),end=middle>=0?value.indexOf(')',middle+2):-1;
        if(middle>=0&&middle-labelStart<=500&&end>=0&&end-middle<2000){
          const label=value.slice(labelStart,middle),url=value.slice(middle+2,end).trim().replace(/^<([^>]*)>$/,'$1');
          if(imageStart){
            const attachment=url.startsWith('attachment:')?attachments[url.slice(11)]:null;
            if(attachment?.['image/png']&&image(target,attachment['image/png'],'image/png',label)||attachment?.['image/jpeg']&&image(target,attachment['image/jpeg'],'image/jpeg',label)){}
            else if(attachment?.['image/svg+xml']&&frame(target,attachment['image/svg+xml'],{svg:true,title:label||'Notebook Attachment'})){}
            else {const src=embeddedRaster(url,view);if(src){const img=node('img','wj-image');img.src=src;img.alt=label;img.loading='lazy';target.append(img);}else target.append(node('span','wj-image-placeholder',label?`[Image: ${label}]`:'[Image]'));}
          }else{const href=safeLink(url),link=node(href?'a':'span','',undefined);inline(link,label,attachments,depth+1);if(href){link.href=href;link.rel='noopener noreferrer';link.target='_blank';}target.append(link);}
          cursor=end+1;continue;
        }
      }
      let matched=false;
      for(const [delimiter,tag]of [['`','code'],['**','strong'],['__','strong'],['~~','del'],['*','em'],['_','em']])if(rest.startsWith(delimiter)){
        // CommonMark keeps underscores inside identifiers literal. Treating
        // country/project IDs as emphasis silently changes their displayed ID.
        if(delimiter.includes('_')&&/\w/.test(value[cursor-1]||'')&&/\w/.test(value[cursor+delimiter.length]||''))continue;
        const end=value.indexOf(delimiter,cursor+delimiter.length);if(end>cursor+delimiter.length){const element=node(tag);if(tag==='code')element.textContent=value.slice(cursor+delimiter.length,end);else inline(element,value.slice(cursor+delimiter.length,end),attachments,depth+1);target.append(element);cursor=end+delimiter.length;matched=true;break;}
      }
      if(matched)continue;
      let next=cursor+1;while(next<value.length&&!/[`*_~!\[]/.test(value[next]))next++;target.append(doc.createTextNode(value.slice(cursor,next)));cursor=next;
    }
  }

  function highlight(target,value,language='python') {
    const pre=node('pre','wj-code'),code=node('code');code.dataset.language=language;
    const pattern=/(#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:def|class|return|import|from|as|if|else|elif|for|while|in|with|try|except|finally|raise|lambda|yield|async|await|True|False|None|function|library|require|TRUE|FALSE|NULL|NA|NaN|Inf|repeat|next|break)\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
    let cursor=0;for(const match of value.matchAll(pattern)){code.append(doc.createTextNode(value.slice(cursor,match.index)));code.append(node('span',match[0][0]==='#'?'wj-token-comment':/^['"]/.test(match[0])?'wj-token-string':/^\d/.test(match[0])?'wj-token-number':'wj-token-keyword',match[0]));cursor=match.index+match[0].length;}code.append(doc.createTextNode(value.slice(cursor)));pre.append(code);target.append(pre);
  }

  function markdown(target,value,attachments={},depth=0) {
    if(depth>4){target.append(node('p','',value));return;}
    const lines=value.replace(/\r\n/g,'\n').split('\n'),tableCells=line=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(cell=>cell.trim().replace(/\\\|/g,'|'));
    let index=0;
    const startsBlock=line=>/^\s*$|^\s*(?:#{1,6}\s|```|~~~|[-*+]\s|\d+[.)]\s|>\s?)/.test(line);
    while(index<lines.length){
      const line=lines[index];if(!line.trim()){index++;continue;}
      const fence=/^\s*(`{3,}|~{3,})([\w+-]*)\s*$/.exec(line);
      if(fence){let end=index+1;while(end<lines.length&&!lines[end].trim().startsWith(fence[1]))end++;highlight(target,lines.slice(index+1,end).join('\n'),fence[2]||'text');index=end+1;continue;}
      const heading=/^\s*(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
      if(heading){const element=node('h'+heading[1].length);inline(element,heading[2],attachments);target.append(element);index++;continue;}
      if(/^\s*(?:[-*_]\s*){3,}$/.test(line)){target.append(node('hr'));index++;continue;}
      if(line.includes('|')&&index+1<lines.length&&tableCells(lines[index+1]).every(cell=>/^:?-{3,}:?$/.test(cell))){
        const scroll=node('div','wj-table-scroll'),table=node('table'),head=node('thead'),row=node('tr'),headers=tableCells(line).slice(0,50);for(const label of headers){const th=node('th');inline(th,label,attachments);row.append(th);}head.append(row);table.append(head);const body=node('tbody');index+=2;let count=0;
        while(index<lines.length&&lines[index].includes('|')&&lines[index].trim()&&count++<500){const row=node('tr');for(const label of tableCells(lines[index]).slice(0,headers.length)){const td=node('td');inline(td,label,attachments);row.append(td);}body.append(row);index++;}table.append(body);scroll.append(table);target.append(scroll);continue;
      }
      if(/^\s*>/.test(line)){const quoted=[];while(index<lines.length&&/^\s*>/.test(lines[index]))quoted.push(lines[index++].replace(/^\s*>\s?/,''));const quote=node('blockquote');markdown(quote,quoted.join('\n'),attachments,depth+1);target.append(quote);continue;}
      const list=/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
      if(list){const ordered=Boolean(list[2]),element=node(ordered?'ol':'ul');if(ordered&&Number(list[2])>1)element.start=Number(list[2]);while(index<lines.length){const item=/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(lines[index]);if(!item||Boolean(item[2])!==ordered)break;const li=node('li');inline(li,item[3].replace(/^\[([ xX])\]\s*/,(_match,checked)=>checked===' '?'☐ ':'☑ '),attachments);element.append(li);index++;}target.append(element);continue;}
      const paragraph=[line];index++;while(index<lines.length&&!startsBlock(lines[index])&&!(lines[index].includes('|')&&index+1<lines.length&&tableCells(lines[index+1]).every(cell=>/^:?-{3,}:?$/.test(cell))))paragraph.push(lines[index++]);const p=node('p');inline(p,paragraph.join('\n'),attachments);target.append(p);
    }
  }

  function output(target,value,count,index) {
    if(!object(value)){notice(target,'This saved output is unavailable.');return;}
    const row=node('div','wj-output-row'),prompt=node('span','wj-prompt',value.output_type==='execute_result'?`Out [${count??' '}]:`:''),body=node('div','wj-output-body');row.append(prompt,body);target.append(row);
    if(value.output_type==='stream'){body.append(node('pre',`wj-stream${value.name==='stderr'?' wj-stderr':''}`,bounded(value.text)));return;}
    if(value.output_type==='error'){const traceback=Array.isArray(value.traceback)?value.traceback.join('\n'):`${text(value.ename)||'Error'}: ${text(value.evalue)}`;body.append(node('pre','wj-error',bounded(traceback)));return;}
    const data=object(value.data)?value.data:{};let rendered=false;
    for(const mime of ['image/png','image/jpeg'])if(data[mime]&&image(body,data[mime],mime,`Saved output ${index+1}`)){rendered=true;break;}
    if(!rendered&&data['image/svg+xml'])rendered=frame(body,data['image/svg+xml'],{svg:true,title:`Saved SVG Output ${index+1}`});
    if(!rendered&&data['text/html'])rendered=frame(body,data['text/html'],{title:`Saved HTML Output ${index+1}`});
    if(!rendered&&data['text/markdown']){markdown(body,bounded(data['text/markdown']));rendered=true;}
    if(!rendered&&data['text/plain']!==undefined){body.append(node('pre','wj-plain',bounded(data['text/plain'])));rendered=true;}
    if(!rendered&&data['application/json']!==undefined){body.append(node('pre','wj-plain',bounded(JSON.stringify(data['application/json'],null,2))));rendered=true;}
    if(!rendered)notice(body,Object.keys(data).length?'This saved output format is not rendered.':'No saved output.');
  }

  function releaseEditors(){generation++;for(const editor of editors){try{editor.dispose?.();}catch{}}editors.clear();}
  function render(next) {
    const notebook=notebookDocument(next);releaseEditors();frames.clear();currentSource=next;renderedImages=0;renderedFrames=0;root.replaceChildren();
    const token=generation,language=String(notebook.metadata.language_info?.name||notebook.metadata.kernelspec?.language||'python').toLowerCase(),codeLanguage=language==='r'?'r':language==='python3'?'python':language;
    const stale=notebook.metadata.esia_workspace_outputs_stale===true;
    if(stale){const warning=node('p','wj-stale','Saved outputs predate source edits. Re-run the notebook in its native environment to refresh them.');warning.setAttribute('role','note');root.append(warning);}
    const document=node('div','wj-document');document.setAttribute('aria-label',`${codeLanguage==='r'?'R':'Jupyter'} Notebook Document`);root.append(document);
    for(const [index,cell]of notebook.cells.entries()){
      const section=node('section',`wj-cell wj-${cell.cell_type}-cell`);section.dataset.wjCell=String(index);section.setAttribute('aria-label',`Cell ${index+1}: ${cell.cell_type}`);document.append(section);
      if(cell.cell_type==='markdown'){const content=node('div','wj-markdown');markdown(content,text(cell.source),object(cell.attachments)?cell.attachments:{});section.append(content);continue;}
      if(cell.cell_type==='raw'){section.append(node('pre','wj-raw',text(cell.source)));continue;}
      const input=node('div','wj-input-row'),prompt=node('span','wj-prompt',`In [${Number.isSafeInteger(cell.execution_count)&&cell.execution_count>=0?cell.execution_count:' '}]:`),code=node('div','wj-source');input.append(prompt,code);section.append(input);highlight(code,text(cell.source),codeLanguage);
      if(typeof createCodeEditor==='function'){
        const host=node('div','wj-syntax-editor');code.append(host);host.hidden=true;
        Promise.resolve().then(()=>createCodeEditor(host,{content:text(cell.source),language:codeLanguage,path:codeLanguage==='r'?'cell.r':'cell.py',readOnly:true,compact:true,modelKey:`jupyter-view:${token}:${index}`,ariaLabel:`Read-only source for cell ${index+1}`})).then(editor=>{
          if(disposed||generation!==token){editor?.dispose?.();return;}if(!editor){host.remove();return;}editors.add(editor);host.hidden=false;code.querySelector('.wj-code').hidden=true;
        }).catch(()=>host.remove());
      }
      const outputs=node('div','wj-outputs');cell.outputs.forEach((value,outputIndex)=>output(outputs,value,cell.execution_count,outputIndex));section.append(outputs);
    }
    if(!notebook.cells.length)notice(document,'This notebook has no cells.');
  }
  render(source);
  const themeObserver=new view.MutationObserver(()=>{const theme=selectedTheme();for(const record of frames)if(record.theme!==theme){record.iframe.srcdoc=record.iframe.srcdoc.replace(`color-scheme:${record.theme}`,`color-scheme:${theme}`);record.theme=theme;}});
  themeObserver.observe(doc.documentElement,{attributes:true,attributeFilter:['data-app-theme','data-theme']});
  let measuredWidth=root.getBoundingClientRect().width;
  const resizeObserver=typeof view.ResizeObserver==='function'?new view.ResizeObserver(()=>{const width=root.getBoundingClientRect().width;if(width!==measuredWidth){measuredWidth=width;resizeSvgFrames();}}):null;
  resizeObserver?.observe(root);view.addEventListener('resize',resizeSvgFrames);
  return {update(next={}){if(disposed||next.source===undefined||next.source===currentSource)return;render(next.source);},dispose(){if(disposed)return;disposed=true;themeObserver.disconnect();resizeObserver?.disconnect();view.removeEventListener('resize',resizeSvgFrames);frames.clear();releaseEditors();root.classList.remove('workspace-jupyter-viewer');root.replaceChildren();}};
}
