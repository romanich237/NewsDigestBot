const emoji = require("./emoji");
// Existing interface icons, independent of the News Emoji publication pack.
const icons = {
  "📊":"5877485980901971030", "⚙️":"5904258298764334001",
  "📰":"5886506997066502636", "✅":"5776375003280838798",
  "⬅️":"5875082500023258804", "📝":"5886330010054168711",
  "🔗":"5877465816030515018"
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
