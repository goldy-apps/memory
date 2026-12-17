// Shared candidate request parsing and public record shape. No credentials or storage.
export async function readJsonBody(stream, maxBytes=1000000) {
  const chunks=[]; let size=0;
  for await (const chunk of stream) {
    const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
    size+=bytes.length;
    if(size>maxBytes) { const error=new Error('Request too large'); error.status=413; throw error; }
    chunks.push(bytes);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));
}
export function publicRecord(n) {
  return {record_id:n.id,text:n.text,created:n.created,updated:n.updated,reminder:n.reminder||null,document:n.document?{title:n.document.title,plain:n.document.plain}:null,revision:n._driveVersion};
}
