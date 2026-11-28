// Keep UTF-16 offsets unchanged for HTML ranges, PDF rectangles and export.
// URLs/addresses are metadata, not scientific nomenclature. Restrict bare
// domains to recognizable suffixes so "A. australe" is unaffected.
const URL_OR_ADDRESS = /(?:\b(?:https?|ftp):\/\/|\bwww\.)[^\s<>"'“”‘’›»]+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|mil|int|info|biz|io|co|uk|de|fr|ca|au|se|nl|ch|jp|za|br|fish|museum)(?![\p{L}\p{N}-])(?:[/?#][^\s<>"'“”‘’›»]*)?/giu;
const LOCATION = /\b(?:Sierra\s+Leone|Niger\s+(?:River|Delta|Basin)|River\s+Niger|Republic\s+of\s+(?:the\s+)?Niger)\b/giu;
export function maskNonTaxonText(text) {
  const chars=text.split("");
  const erase=(start,end)=>{for(let i=start;i<end;i++)chars[i]="\u0000";};
  for(const match of text.matchAll(URL_OR_ADDRESS)){
    // Breadcrumbs can be represented as ordinary text rather than a
    // semantic navigation element (including PDF and copied text).
    let end=match.index+match[0].length;
    const tail=text.slice(end);
    const breadcrumb=tail.match(/^[ \t]*[›»→][^\r\n]*/u);
    if(breadcrumb)end+=breadcrumb[0].length;
    erase(match.index,end);
  }
  for(const match of text.matchAll(LOCATION))erase(match.index,match.index+match[0].length);
  return chars.join("");
}
