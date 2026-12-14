const cheerio = require("cheerio");

function paragraphText(value) {
  const text = String(value || "").replace(/\r\n?/g,"\n").trim();
  if (!text) return "";
  if (/\n/.test(text)) return text.replace(/\n[ \t]*\n(?:[ \t]*\n)*/g,"\n\n");
  if (text.length < 280) return text;
  const sentences = [...new Intl.Segmenter("ru",{granularity:"sentence"}).segment(text)].map(s=>s.segment.trim()).filter(Boolean);
  if (sentences.length < 3) return text;
  const groups=[];
  let current=[];
  for(const sentence of sentences) {
    current.push(sentence);
    if(current.length>=2 && (current.join(" ").length>=160 || current.length>=3)) {
      groups.push(current.join(" "));
      current=[];
    }
  }
  if(current.length) groups.push(current.join(" "));
  return groups.join("\n\n");
}
function paragraphHtml(html) {
  const $=cheerio.load(String(html||""),{},false);
  // Preserve deliberate lists, quotations, tables and formatted inline text.
  const blocks=$.root().contents().toArray().filter(n=>n.type!=="comment"&&(n.type!=="text"||n.data.trim()));
  if(blocks.every(n=>n.type==="text")) {
    return paragraphText($.root().text()).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  if(blocks.length===1 && blocks[0].name==="p" && !$(blocks[0]).children().length) {
    $(blocks[0]).text(paragraphText($(blocks[0]).text()));
  }
  // Adjacent paragraph tags have a visible blank line in both plain and rich rendering.
  for(const node of $("p").toArray()) {
    let next=node.next;
    while(next?.type==="text"&&!next.data.trim()) {
      const whitespace=next;
      next=next.next;
      $(whitespace).remove();
    }
    if(next?.name==="p") $(node).after("\n\n");
  }
  return $.html();
}
module.exports={paragraphText,paragraphHtml};
