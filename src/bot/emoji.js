"use strict";

// News Emoji — https://t.me/addemoji/NewsEmoji
// All variants are retained; the first matching variant is used automatically.
const pack = [
  {
    "emoji": "👀",
    "id": "5210956306952758910"
  },
  {
    "emoji": "🙂",
    "id": "5461117441612462242"
  },
  {
    "emoji": "⚡️",
    "id": "5456140674028019486"
  },
  {
    "emoji": "☄️",
    "id": "5224607267797606837"
  },
  {
    "emoji": "🛍",
    "id": "5229064374403998351"
  },
  {
    "emoji": "⛔️",
    "id": "5260293700088511294"
  },
  {
    "emoji": "🚫",
    "id": "5240241223632954241"
  },
  {
    "emoji": "❗️",
    "id": "5274099962655816924"
  },
  {
    "emoji": "‼️",
    "id": "5440660757194744323"
  },
  {
    "emoji": "⁉️",
    "id": "5314504236132747481"
  },
  {
    "emoji": "❓",
    "id": "5436113877181941026"
  },
  {
    "emoji": "⚠️",
    "id": "5447644880824181073"
  },
  {
    "emoji": "⚠️",
    "id": "5420323339723881652"
  },
  {
    "emoji": "🌐",
    "id": "5447410659077661506"
  },
  {
    "emoji": "💬",
    "id": "5443038326535759644"
  },
  {
    "emoji": "💭",
    "id": "5467538555158943525"
  },
  {
    "emoji": "❓",
    "id": "5452069934089641166"
  },
  {
    "emoji": "📊",
    "id": "5231200819986047254"
  },
  {
    "emoji": "🔼",
    "id": "5449683594425410231"
  },
  {
    "emoji": "🔽",
    "id": "5447183459602669338"
  },
  {
    "emoji": "🕯",
    "id": "5451882707875276247"
  },
  {
    "emoji": "📈",
    "id": "5244837092042750681"
  },
  {
    "emoji": "📉",
    "id": "5246762912428603768"
  },
  {
    "emoji": "✔️",
    "id": "5206607081334906820"
  },
  {
    "emoji": "❌",
    "id": "5210952531676504517"
  },
  {
    "emoji": "🆒",
    "id": "5222079954421818267"
  },
  {
    "emoji": "🔔",
    "id": "5458603043203327669"
  },
  {
    "emoji": "🥸",
    "id": "5391112412445288650"
  },
  {
    "emoji": "🤡",
    "id": "5269531045165816230"
  },
  {
    "emoji": "🫦",
    "id": "5395444514028529554"
  },
  {
    "emoji": "📌",
    "id": "5397782960512444700"
  },
  {
    "emoji": "💵",
    "id": "5409048419211682843"
  },
  {
    "emoji": "💸",
    "id": "5233326571099534068"
  },
  {
    "emoji": "💸",
    "id": "5231449120635370684"
  },
  {
    "emoji": "💸",
    "id": "5278751923338490157"
  },
  {
    "emoji": "💸",
    "id": "5290017777174722330"
  },
  {
    "emoji": "💸",
    "id": "5231005931550030290"
  },
  {
    "emoji": "💱",
    "id": "5402186569006210455"
  },
  {
    "emoji": "▶️",
    "id": "5264919878082509254"
  },
  {
    "emoji": "🔴",
    "id": "5411225014148014586"
  },
  {
    "emoji": "🟢",
    "id": "5416081784641168838"
  },
  {
    "emoji": "➡️",
    "id": "5416117059207572332"
  },
  {
    "emoji": "🔥",
    "id": "5424972470023104089"
  },
  {
    "emoji": "💥",
    "id": "5276032951342088188"
  },
  {
    "emoji": "🎙",
    "id": "5294339927318739359"
  },
  {
    "emoji": "🎤",
    "id": "5224736245665511429"
  },
  {
    "emoji": "📣",
    "id": "5424818078833715060"
  },
  {
    "emoji": "🤫",
    "id": "5431609822288033666"
  },
  {
    "emoji": "👎",
    "id": "5449875686837726134"
  },
  {
    "emoji": "🗣️",
    "id": "5460795800101594035"
  },
  {
    "emoji": "🔍",
    "id": "5231012545799666522"
  },
  {
    "emoji": "🛡",
    "id": "5251203410396458957"
  },
  {
    "emoji": "🔗",
    "id": "5271604874419647061"
  },
  {
    "emoji": "🖥",
    "id": "5282843764451195532"
  },
  {
    "emoji": "©",
    "id": "5323442290708985472"
  },
  {
    "emoji": "ℹ️",
    "id": "5334544901428229844"
  },
  {
    "emoji": "👍",
    "id": "5337080053119336309"
  },
  {
    "emoji": "▶️",
    "id": "5348125953090403204"
  },
  {
    "emoji": "⏸",
    "id": "5359543311897998264"
  },
  {
    "emoji": "💯",
    "id": "5341498088408234504"
  },
  {
    "emoji": "🔄",
    "id": "5375338737028841420"
  },
  {
    "emoji": "🔝",
    "id": "5415655814079723871"
  },
  {
    "emoji": "🆕",
    "id": "5382357040008021292"
  },
  {
    "emoji": "🔜",
    "id": "5440621591387980068"
  },
  {
    "emoji": "📍",
    "id": "5391032818111363540"
  },
  {
    "emoji": "➕",
    "id": "5397916757333654639"
  },
  {
    "emoji": "💎",
    "id": "5427168083074628963"
  },
  {
    "emoji": "⭐️",
    "id": "5438496463044752972"
  },
  {
    "emoji": "✨",
    "id": "5325547803936572038"
  },
  {
    "emoji": "👑",
    "id": "5217822164362739968"
  },
  {
    "emoji": "🗑",
    "id": "5445267414562389170"
  },
  {
    "emoji": "🔖",
    "id": "5222444124698853913"
  },
  {
    "emoji": "✉️",
    "id": "5253742260054409879"
  },
  {
    "emoji": "🔒",
    "id": "5296369303661067030"
  },
  {
    "emoji": "😮",
    "id": "5303479226882603449"
  },
  {
    "emoji": "📎",
    "id": "5305265301917549162"
  },
  {
    "emoji": "⚙️",
    "id": "5341715473882955310"
  },
  {
    "emoji": "🎮",
    "id": "5361741454685256344"
  },
  {
    "emoji": "🔈",
    "id": "5388632425314140043"
  },
  {
    "emoji": "⌛",
    "id": "5386367538735104399"
  },
  {
    "emoji": "⬇️",
    "id": "5406745015365943482"
  },
  {
    "emoji": "☀️",
    "id": "5402477260982731644"
  },
  {
    "emoji": "🌧",
    "id": "5399913388845322366"
  },
  {
    "emoji": "🌛",
    "id": "5449569374065152798"
  },
  {
    "emoji": "❄️",
    "id": "5449449325434266744"
  },
  {
    "emoji": "🌈",
    "id": "5409109841538994759"
  },
  {
    "emoji": "💧",
    "id": "5393512611968995988"
  },
  {
    "emoji": "🗓",
    "id": "5413879192267805083"
  },
  {
    "emoji": "💡",
    "id": "5422439311196834318"
  },
  {
    "emoji": "🥇",
    "id": "5440539497383087970"
  },
  {
    "emoji": "🥈",
    "id": "5447203607294265305"
  },
  {
    "emoji": "🥉",
    "id": "5453902265922376865"
  },
  {
    "emoji": "🎵",
    "id": "5463107823946717464"
  },
  {
    "emoji": "🆓",
    "id": "5406756500108501710"
  },
  {
    "emoji": "✏️",
    "id": "5395444784611480792"
  },
  {
    "emoji": "🚨",
    "id": "5395695537687123235"
  },
  {
    "emoji": "🛍",
    "id": "5406683434124859552"
  },
  {
    "emoji": "🏠",
    "id": "5416041192905265756"
  },
  {
    "emoji": "🚩",
    "id": "5460755126761312667"
  },
  {
    "emoji": "🎉",
    "id": "5461151367559141950"
  }
];

const normalize = emoji => emoji.replace(/\uFE0F/g, "");
const icons = new Map();
for (const item of pack) {
  const key = normalize(item.emoji);
  if (!icons.has(key)) icons.set(key,item);
}
const aliases = {
  "🔎":"🔍", "✅":"✔️", "📝":"✏️", "📰":"📣", "🎛":"⚙️",
  "💳":"💵", "⏱":"⌛", "⏳":"⌛"
};
function findEmoji(emoji) {
  const key=normalize(emoji);
  return icons.get(key) || icons.get(normalize(aliases[key] || ""));
}
const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
function escapeHtml(text) {
  return String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function replaceText(text, lookup) {
  // Do not replace emoji in a URL.
  return text.split(/(https?:\/\/[^\s<>]+)/giu).map((part,i)=>{
    if(i%2)return part;
    return [...segmenter.segment(part)].map(({segment})=>{
      const item=lookup(segment);
      return item?'<tg-emoji emoji-id="'+item.id+'">'+escapeHtml(item.emoji)+'</tg-emoji>':segment;
    }).join("");
  }).join("");
}
function premiumHtml(html, lookup = findEmoji) {
  const protectedTags=[];
  return String(html).split(/(<(?:[^>"']|"[^"]*"|'[^']*')*>)/g).map((part,i)=>{
    if(i%2===0)return protectedTags.length?part:replaceText(part, lookup);
    const m=part.match(/^<\s*(\/?)\s*(pre|code|tg-emoji)\b/i);
    if(m) {
      const tag=m[2].toLowerCase();
      if(m[1]) {
        const index=protectedTags.lastIndexOf(tag);
        if(index>=0)protectedTags.splice(index,1);
      } else protectedTags.push(tag);
    }
    return part;
  }).join("");
}
function iconButton(button, lookup = findEmoji) {
  if(!button?.text||button.icon_custom_emoji_id)return button;
  const first=segmenter.segment(button.text)[Symbol.iterator]().next().value?.segment;
  const item=first&&lookup(first);
  if(!item)return button;
  const text=button.text.slice(first.length).trimStart();
  if(!text)return button;
  return {...button,text,icon_custom_emoji_id:item.id};
}
async function sendWithEmoji(send,text,options={},lookup=findEmoji) {
  if(typeof text!=="string"||options?.entities||
     (options?.parse_mode&&options.parse_mode!=="HTML"))return send(text,options);
  const html=options.parse_mode==="HTML"?text:escapeHtml(text);
  const premium=premiumHtml(html,lookup);
  const originalRows=options.reply_markup?.inline_keyboard;
  const rows=originalRows?.map(row=>row.map(button=>iconButton(button,lookup)));
  const changedButtons=rows?.some((row,i)=>row.some((button,j)=>button!==originalRows[i][j]));
  if(premium===html&&!changedButtons)return send(text,options);
  const next={...options};
  if(premium!==html)next.parse_mode="HTML";
  if(changedButtons)next.reply_markup={...options.reply_markup,inline_keyboard:rows};
  try {
    return await send(premium===html?text:premium,next);
  } catch(error) {
    if(error.response?.error_code!==400)throw error;
    return send(text,options);
  }
}
function wrapContext(ctx,lookup=findEmoji) {
  for(const name of ["reply","editMessageText"]) {
    const original=ctx[name].bind(ctx);
    ctx[name]=(text,options)=>sendWithEmoji(original,text,options,lookup);
  }
}
module.exports={pack,findEmoji,premiumHtml,iconButton,sendWithEmoji,wrapContext};
