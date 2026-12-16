const emoji = require("./emoji");
// Existing interface icons, independent of the News Emoji publication pack.
const icons = {
  "🖥": "5942734685976138521",
  "⏱": "5985616167740379273",
  "⏳": "5386367538735104399",
  "🌙": "5769143090103193926",
  "🌐": "5879585266426973039",
  "💬": "5886666250158870040",
  "✨": "5778226250149532337",
  "➡️": "5877468380125990242",
  "📎": "5877495434124988415",
  "🗑": "5879896690210639947",
  "📊": "5877485980901971030",
  "⚙️": "5877260593903177342",
  "📰": "5886506997066502636",
  "✅": "5776375003280838798",
  "⬅️": "5875082500023258804",
  "📝": "5886330010054168711",
  "🔗": "5877465816030515018",
  "🔄": "5839200986022812209",
  "⬇️": "5886451926995833684",
  "❌": "5778527486270770928",
  "🙂": "5942913498349571809",
  "🎛": "5875431869842985304",
  "⚠️": "5881702736843511327",
  "🔎": "5874960879434338403"
};
function lookup(value) {
  const key=Object.keys(icons).find(x=>x.replace(/\uFE0F/g,"")===value.replace(/\uFE0F/g,""));
  return key?{emoji:key,id:icons[key]}:undefined;
}
module.exports={
  premiumHtml:html=>emoji.premiumHtml(html,lookup),
  iconButton:button=>emoji.iconButton(button,lookup),
  sendWithEmoji:(send,text,options)=>emoji.sendWithEmoji(send,text,options,lookup),
  wrapContext:ctx=>emoji.wrapContext(ctx,lookup)
};
