const icons = {
  "📊":"5877485980901971030", "⚙️":"5904258298764334001",
  "📰":"5886506997066502636", "✅":"5776375003280838798",
  "⬅️":"5875082500023258804", "📝":"5886330010054168711",
  "🔗":"5877465816030515018"
};
function premiumHtml(text) {
  return String(text).replace(/📊|⚙️|📰|✅|⬅️|📝|🔗/gu, emoji => '<tg-emoji emoji-id="'+icons[emoji]+'">'+emoji+'</tg-emoji>');
}
function iconButton(button) {
  const emoji=Object.keys(icons).find(e=>button.text.startsWith(e+" "));
  if (!emoji) return button;
  return {...button,text:button.text.slice(emoji.length).trimStart(),icon_custom_emoji_id:icons[emoji]};
}
module.exports={premiumHtml,iconButton};
