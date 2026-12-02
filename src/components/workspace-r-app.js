import {parseNotebookCells,updateNotebookCells} from '../lib/workspace-notebook-cells.js';

const starter=`library(shiny)

ui <- fluidPage(
  titlePanel("Interactive analysis"),
  sidebarLayout(
    sidebarPanel(sliderInput("n", "Number of observations", 10, 100, 50)),
    mainPanel(plotOutput("distribution"))
  )
)

server <- function(input, output, session) {
  output$distribution <- renderPlot({
    hist(seq_len(input$n), main = "Observations", xlab = "Value", col = "#78c997")
  })
}

shinyApp(ui, server)
`;
export function mountWorkspaceRApp(root,{source,readOnly=false,canExport=false,onChange,createRuntime,onDownload}={}){
  const doc=root.ownerDocument,view=doc.defaultView;let value=source,runtime,disposed=false;
  root.classList.add('workspace-r-app');root.innerHTML='<header class="wn-r-toolbar"><strong>R Shiny App</strong><div><button type="button" data-r-action="starter">Insert Shiny Starter</button><button type="button" data-r-action="download">Download app.R</button><button type="button" data-r-action="run">Run Shiny App</button><button type="button" data-r-action="stop" disabled>Stop</button></div></header><p class="wn-r-help">Shiny runs in your browser. The bundled R/Shiny runtime loads only on Run (about 65 MiB on first use). No hosted R process or container stays idle. Download app.R for packages that need local R.</p><p class="wn-r-status" role="status"></p><details><summary>R App Source</summary><pre class="wn-r-source"></pre></details><div class="wn-r-preview"></div>';
  const status=root.querySelector('.wn-r-status'),preview=root.querySelector('.wn-r-preview');
  const guidance=doc.createElement('p');guidance.className='wn-r-help';guidance.textContent='R code cells form app.R. Define a Shiny UI and server, then return shinyApp(ui, server). Edit Cells changes the source; Run starts a fresh browser session.';root.querySelector('.wn-r-help').after(guidance);
  const code=()=>parseNotebookCells('r',value).filter(cell=>cell.type==='code').map(cell=>cell.source).filter(source=>source.trim()).join('\n\n');
  function render(){const text=code();root.querySelector('.wn-r-source').textContent=text||'No R code yet. Insert a Shiny starter or add R code in Edit Cells.';root.querySelector('[data-r-action=starter]').hidden=readOnly||Boolean(text.trim());root.querySelector('[data-r-action=run]').disabled=!text.trim();root.querySelector('[data-r-action=download]').disabled=!canExport;}
  function onStatus(result){if(disposed)return;status.textContent=result.text||({loading:'Loading Browser R…',running:'Shiny App Running',error:'The Shiny app could not run.'})[result.status];status.setAttribute('role',result.status==='error'?'alert':'status');}
  async function run(){root.querySelector('[data-r-action=run]').disabled=true;root.querySelector('[data-r-action=stop]').disabled=false;try{runtime??=createRuntime(preview,{onStatus});await runtime.run(code());}catch(error){onStatus({status:'error',text:error.message});}finally{if(!disposed)render();}}
  function stop(){runtime?.stop();root.querySelector('[data-r-action=stop]').disabled=true;status.textContent='R app stopped. Browser compute is released.';render();}
  const click=event=>{
    const action=event.target.closest('[data-r-action]')?.dataset.rAction;if(!action||disposed)return;
    if(action==='run')void run();else if(action==='stop')stop();
    else if(action==='starter'&&!readOnly&&!code().trim()){
      const cells=parseNotebookCells('r',value),index=cells.findIndex(cell=>cell.type==='code');
      if(index<0)cells.push({id:'shiny-app',type:'code',language:'r',source:starter});else cells[index].source=starter;
      value=updateNotebookCells('r',value,cells);onChange?.(value);render();
    }else if(action==='download'&&canExport){
      const artifact={filename:'app.R',mimeType:'text/plain; charset=utf-8',bytes:new TextEncoder().encode(code())};
      Promise.resolve(onDownload?.(artifact)).catch(error=>onStatus({status:'error',text:error.message}));
    }
  };
  root.addEventListener('click',click);render();
  return {update(next={}){if(typeof next.source==='string')value=next.source;if(typeof next.readOnly==='boolean')readOnly=next.readOnly;if(typeof next.canExport==='boolean')canExport=next.canExport;render();},dispose(){disposed=true;runtime?.dispose();root.removeEventListener('click',click);root.replaceChildren();}};
}
