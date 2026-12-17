"use strict";

function labelForTimezone(timezone) {
  try {
    const part = new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date())
      .find((item) => item.type === "timeZoneName")?.value;
    return `${part?.replace("GMT", "UTC") || "UTC"} (${timezone})`;
  } catch {
    return timezone;
  }
}

const languages = {
  ru:"Русский", en:"Английский", de:"Немецкий", fr:"Французский", es:"Испанский", it:"Итальянский", pt:"Португальский", ar:"Арабский", zh:"Китайский", ja:"Японский", ko:"Корейский", tr:"Турецкий", uk:"Украинский", hy:"Армянский", hi:"Хинди", nl:"Нидерландский", no:"Норвежский", sv:"Шведский", he:"Иврит", ur:"Урду", el:"Греческий", ro:"Румынский", ta:"Тамильский", ml:"Малаялам", mr:"Маратхи", bn:"Бенгальский", te:"Телугу", kn:"Каннада", gu:"Гуджарати", pa:"Панджаби", pl:"Польский", cs:"Чешский", hu:"Венгерский", id:"Индонезийский", vi:"Вьетнамский", th:"Тайский", fi:"Финский", da:"Датский", sk:"Словацкий", bg:"Болгарский", sr:"Сербский", fa:"Персидский", et:"Эстонский", lv:"Латышский", lt:"Литовский", sl:"Словенский", hr:"Хорватский", ms:"Малайский", sw:"Суахили"
};
const sourceLanguages = {
  newsapi:"ar de en es fr he it nl no pt ru sv ur zh",
  gnews:"ar de el en es fr he hi it ja ml mr nl no pt ro ru sv ta te uk zh",
  mediastack:"ar de en es fr he it nl no pt ru sv zh"
};
const sourceCountries = {
  newsapi:"ae ar at au be bg br ca ch cn co cu cz de eg fr gb gr hk hu id ie il in it jp kr lt lv ma mx my ng nl no nz ph pl pt ro rs ru sa se sg si sk th tr tw ua us ve za",
  gnews:"au br ca cn eg fr de gr hk in ie il it jp nl no pk pe ph pt ro ru sg es se ch tw ua gb us"
};
const popularCountries = "RU US GB AM KZ BY UA DE FR IT ES TR CN JP KR IN CA AU BR AE IL GE UZ AZ KG MD PL NL SE CH AT CZ FI NO DK PT RO GR HU BE RS BG MX AR ZA EG SA ID MY SG PH TH VN TW HK NZ IE".split(" ");
function localeChoices(provider, key) {
  if (key === "language") {
    const codes = (sourceLanguages[provider] || Object.keys(languages).join(" ")).split(" ");
    return codes.map(code => [code,languages[code] || code]).sort((a,b)=>a[1].localeCompare(b[1],"ru"));
  }
  const codes = sourceCountries[provider]?.split(" ") || popularCountries;
  const display = new Intl.DisplayNames(["ru"],{type:"region"});
  return [...new Set(codes)].map(code => [provider==="google_news"?code.toUpperCase():code.toLowerCase(),display.of(code.toUpperCase())]).sort((a,b)=>a[1].localeCompare(b[1],"ru"));
}
window.PanelFields = {
  localeChoices,
  newsApiCategories: [
    ["business", "Бизнес"],
    ["entertainment", "Развлечения"],
    ["general", "Общие новости"],
    ["health", "Здоровье"],
    ["science", "Наука"],
    ["sports", "Спорт"],
    ["technology", "Технологии"],
  ],
  timezones: Array.from({ length: 27 }, (_, index) => {
    const offset = index - 12;
    const sign = offset >= 0 ? "+" : "-";
    const label = `UTC${sign}${String(Math.abs(offset)).padStart(2, "0")}:00`;
    const value =
      offset === 0
        ? "UTC"
        : `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
    return [value, label];
  }),
  labelForTimezone,
};
