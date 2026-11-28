// Recognize explicit web PDF URLs, without broadening site access or probing
// arbitrary web pages to guess their content type.
export function webPdfUrl(value) {
  try {
    const url=new URL(value);
    if(!["http:","https:"].includes(url.protocol)||! /\.pdf$/i.test(url.pathname)||url.username||url.password) return "";
    return url.href;
  } catch {return "";}
}
export function pdfOrigin(value) {
  try {
    const url=new URL(value);
    return ["http:","https:"].includes(url.protocol)&&!url.username&&!url.password ? url.protocol+"//"+url.hostname+"/*":"";
  } catch {return "";}
}
export function pdfViewerUrl(base, url) {
  return base+"?"+new URLSearchParams({url});
}
