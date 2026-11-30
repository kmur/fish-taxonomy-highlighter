// Side-panel view state is independent of the matching data and the iframe.
// Keep the embedded lookup input alive when switching to Controls/Matches.
const VIEWS=["matches","lookup","controls"];
export function applyPanelView(doc,next,{pdfReader=false,nativePdf=false}={}){
  const view=VIEWS.includes(next)?next:"matches";
  doc.body.dataset.panelView=view;
  doc.body.dataset.pdfReader=String(pdfReader);
  for(const key of VIEWS)doc.getElementById("panel-"+key)?.setAttribute("aria-pressed",String(key===view));
  const label=doc.getElementById("panel-matches");
  if(label)label.textContent=pdfReader?"PDF tools":"Matches";
  doc.getElementById("summary").hidden=view!=="matches"||pdfReader||nativePdf;
  doc.getElementById("panel-actions").hidden=view!=="matches"||pdfReader;
  const tools=doc.getElementById("pdf-panel-tools");
  if(tools)tools.hidden=view!=="matches"||!pdfReader;
  doc.getElementById("panel-control-frame").hidden=view==="matches";
  return view;
}
export function applyEmbeddedPanelView(doc,next){
  const view=next==="controls"?"controls":"lookup";
  doc.body.classList.add("embedded-controls");
  doc.body.dataset.panelView=view;
  return view;
}
