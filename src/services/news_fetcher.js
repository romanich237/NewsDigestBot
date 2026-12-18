const axios = require("axios");
const { limited } = require("./resource_limits");
const { fetchArticle } = require("./article_parser");
const { editorial }=require("./editorial");
const Parser = require("rss-parser");
const path = require("path");
const ProxyPool = require("./proxy_pool");
const { subreddit, mastodonFeed, googleFeed, fetchFeed } = require("./social_sources");
const { normalizeChannel, fetchChannel } = require("./telegram_source");
const {
  getByPath,
  validHttpUrl,
  normalizeText,
  dedupeBySimilarity,
  sleep,
} = require("../utils");
class NewsFetcher {
  constructor(config, tracker, db) {
    this.db=db;
    this.providerCursor=0;
    this.categoryCursor=new Map();
    this.apiBusy=false;
    this.config = config;
    this.tracker = tracker;
    this.parser = new Parser({ timeout: 15000 });
    this.proxies = new ProxyPool(
      path.resolve(__dirname, "../.."),
      config.network?.public_proxy_fallback,
    );
  }
  async withRetry(fn, attempts = 3, baseMs = 700) {
    let last;
    for (let i = 1; i <= attempts; i++) {
      try {
        return await fn();
      } catch (e) {
        last = e;
        if (i < attempts) await sleep(baseMs * 2 ** (i - 1));
      }
    }
    throw last;
  }
  isAllowed(a) {
    const text = normalizeText(`${a.title} ${a.description || ""}`);
    const excluded = (this.config.digest.exclude_keywords || []).some((k) =>
      normalizeText(k) && text.includes(normalizeText(k)),
    );
    return !excluded && !!a.title && validHttpUrl(a.url);
  }
  normalize(item, source, extra = {}) {
    return {
      title: String(item.title || "").trim(),
      description: String(item.description || item.contentSnippet || "")
        .replace(/<[^>]*>/g, " ")
        .trim(),
      url: item.url || item.link || "",
      publishedAt:
        item.publishedAt ||
        item.isoDate ||
        item.pubDate ||
        new Date().toISOString(),
      source: item.source || source || "unknown",
      ...extra,
    };
  }
  looksLikeBotCheck(error) {
    const status = error.response?.status;
    const body = `${error.response?.data || ""} ${error.message || ""}`.toLowerCase();
    return [403, 429, 503].includes(status) || /(?:status(?: code)?\s*)?(403|429|503)|captcha|cloudflare|verify you are human|robot/.test(body);
  }
  async fetchRssUrl(url) {
    try {
      return await this.parser.parseURL(url);
    } catch (error) {
      if (!this.looksLikeBotCheck(error) || !this.proxies.available())
        throw error;
      // Only public RSS URLs are retried through community proxies. API keys and
      // authenticated requests never enter this path.
      const agent = this.proxies.nextAgent();
      const response = await axios.get(url, {
        timeout:
          Number(this.config.network?.public_proxy_fallback?.timeout_ms) ||
          12000,
        httpAgent: agent,
        httpsAgent: agent,
        proxy: false,
        responseType: "text",
        headers: { "User-Agent": "NewsDigestBot/1.5 RSS reader" },
      });
      return this.parser.parseString(response.data);
    }
  }
  async fetchRss() {
    const feeds = this.config.news_sources.rss_feeds || [];
    const out = [];
    await Promise.all(feeds.map(url => limited(async () => {
      try {
        const feed = await this.withRetry(() => this.fetchRssUrl(url));
        for (const item of feed.items || []) {
          const n = this.normalize(item, feed.title || url, {
            sourceType: "rss",
          });
          if (this.isAllowed(n)) out.push(n);
        }
      } catch (e) {
        console.error(`[RSS] ${url}: ${e.message}`);
      }
    })));
    return out;
  }
  providerList() {
    const ns = this.config.news_sources || {};
    const fl = this.config.monitoring?.free_limits || {};
    const list = [];
    const seen = new Set();
    for (const p of ["newsapi", "gnews", "mediastack"]) {
      const cfg = ns[p];
      if (cfg && cfg.enabled !== false) {
        const merged = { ...cfg, provider: p };
        if (!merged.api_key || String(merged.api_key).startsWith("YOUR_")) {
          const alt = fl[p]?.api_key;
          if (alt && !String(alt).startsWith("YOUR_")) merged.api_key = alt;
        }
        list.push(merged);
        seen.add(p);
      }
    }
    const legacy = ns.news_api;
    if (legacy && legacy.enabled) {
      const p = String(legacy.provider || "newsapi").toLowerCase();
      if (!seen.has(p)) list.push({ ...legacy, provider: p });
    }
    return list;
  }
  async fetchNewsApi() {
    if(this.apiBusy)return [];
    this.apiBusy=true;
    try {
      const providers=this.providerList().filter(cfg=>cfg.api_key&&!String(cfg.api_key).startsWith("YOUR_"));
      const cu=this.config.news_sources.currents;
      if(cu?.enabled&&cu.api_key&&!/^YOUR_/.test(cu.api_key))providers.push({...cu,provider:"currents"});
      if(!providers.length)return [];
      const now=new Date();
      const ranked=providers.map((cfg,i)=>{
        const quota=this.config.monitoring?.free_limits?.[cfg.provider];
        const period=quota?.period==="month"?"month":"day";
        const cap=Number(quota?.requests)||({newsapi:100,gnews:100,mediastack:100,currents:250}[cfg.provider]||100);
        const used=this.tracker?.quotaUsage(cfg.provider,period,now)||0;
        const start=period==="month"?Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1):Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
        const end=period==="month"?Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1):start+86400000;
        const allowance=Math.max(1,Math.ceil(cap*(now.getTime()-start)/(end-start)));
        return {cfg,used,cap,allowance,i};
      }).filter(x=>x.used<x.cap&&x.used<x.allowance).sort((a,b)=>a.used/a.cap-b.used/b.cap||((a.i-this.providerCursor+providers.length)%providers.length)-((b.i-this.providerCursor+providers.length)%providers.length));
      if(!ranked.length)return [];
      const {cfg,i}=ranked[0];
      this.providerCursor=(i+1)%providers.length;
      if(cfg.provider==="currents")return await require("./extra_news_sources").currents(this.config,this.tracker);
      const cats=cfg.categories?.length?cfg.categories:[null];
      const cursor=this.categoryCursor.get(cfg.provider)||0;
      this.categoryCursor.set(cfg.provider,(cursor+1)%cats.length);
      return await limited(()=>this.fetchProvider({...cfg,categories:[cats[cursor%cats.length]]}));
    } catch(e) {
      console.warn("[NEWS API]",e.response?.status||"Ошибка подключения");
      return [];
    } finally {this.apiBusy=false;}
  }
  async fetchProvider(cfg) {
    const p = String(cfg.provider || "newsapi").toLowerCase();
    const endpoint =
      cfg.endpoint ||
      {
        newsapi: "https://newsapi.org/v2/top-headlines",
        gnews: "https://gnews.io/api/v4/top-headlines",
        mediastack: "https://api.mediastack.com/v1/news",
      }[p];
    if (!endpoint) return [];
    const cats = cfg.categories?.length ? cfg.categories : [null];
    const out = [];
    for (const category of cats) {
      const params = {};
      if (p === "newsapi") {
        params.apiKey = cfg.api_key;
        params.language = cfg.language || "ru";
        params.country = cfg.country || "ru";
        params.pageSize = cfg.page_size || 30;
        if (category) params.category = category;
      } else if (p === "gnews") {
        params.apikey = cfg.api_key;
        params.lang = cfg.language || "ru";
        params.max = cfg.page_size || 10;
        if (cfg.country) params.country = cfg.country;
        if (category) params.topic = category;
      } else {
        params.access_key = cfg.api_key;
        params.languages = cfg.language || "ru";
        params.limit = cfg.page_size || 30;
        if (category) params.categories = category;
      }
      try {
        this.tracker?.trackHttp(p, `news.fetch.${category || "all"}`);
        const r = await require("./key_pool").withKeys(cfg, key=>{const next={...params};next[p==="newsapi"?"apiKey":p==="gnews"?"apikey":"access_key"]=key;return axios.get(endpoint,{params:next,timeout:20000,maxRedirects:0});});
        const body = r.data || {};
        const items = body.articles || body.results || body.data || [];
        out.push(
          ...items
            .map((x) =>
              this.normalize(
                {
                  title: x.title,
                  description: x.description || x.summary,
                  url: x.url || x.link,
                  publishedAt: x.publishedAt || x.published_at,
                  source:
                    typeof x.source === "string" ? x.source : x.source?.name,
                },
                p,
                { sourceType: p, category },
              ),
            )
            .filter((x) => this.isAllowed(x)),
        );
      } catch (e) {
        console.error(`[NEWS API:${p}:${category || "all"}] ${e.response?.status || "Ошибка подключения"}`);
      }
    }
    return out;
  }
  async fetchCustom() {
    const sources = this.config.news_sources.custom || [];
    const out = [];
    for (const s of sources) {
      if (!s.enabled) continue;
      try {
        if (s.type === "rss") {
          const feed = await this.withRetry(() => this.parser.parseURL(s.url));
          for (const item of feed.items || []) {
            const n = this.normalize(item, s.name, {
              sourceType: "custom-rss",
            });
            if (this.isAllowed(n)) out.push(n);
          }
          continue;
        }
        const r = await this.withRetry(() =>
          axios({
            method: s.method || "GET",
            url: s.url,
            headers: s.headers || {},
            params: s.params || {},
            timeout: 20000,
          }),
        );
        if (this.tracker)
          this.tracker.trackHttp("custom", `news.fetch.${s.name || "source"}`);
        const items = getByPath(r.data, s.items_path || "items") || [];
        for (const raw of items) {
          const f = s.fields || {};
          const n = this.normalize(
            {
              title: getByPath(raw, f.title || "title"),
              description: getByPath(raw, f.description || "description"),
              url: getByPath(raw, f.url || "url"),
              publishedAt: getByPath(raw, f.published_at || "publishedAt"),
              source: getByPath(raw, f.source || "source"),
            },
            s.name,
            { sourceType: "custom-json" },
          );
          if (this.isAllowed(n)) out.push(n);
        }
      } catch (e) {
        console.error(`[CUSTOM:${s.name}] ${e.message}`);
      }
    }
    return out;
  }
  async fetchTelegram(selectedChannel) {
    const settings = this.config.news_sources.telegram;
    if (!settings?.enabled && !selectedChannel) return [];
    const configured = [...new Set((settings.channels || []).filter(x=>String(x||"").trim()).map(normalizeChannel))];
    const channels = selectedChannel ? configured.filter(x=>x===normalizeChannel(selectedChannel)) : configured;
    const out = [];
    // Limit parallel requests to avoid excessive traffic.
    for (let i = 0; i < channels.length; i += 3) {
      const results = await Promise.all(channels.slice(i, i + 3).map(async channel => {
        try {
          const posts = await limited(() => fetchChannel(channel, settings.max_posts, settings.timeout_ms));
          this.tracker?.trackHttp("telegram", "news.fetch");
          if (!posts.length) console.warn("[TG SOURCE] @" + channel + ": нет доступных текстовых публикаций");
          return posts.filter(post => this.isAllowed(post));
        } catch (error) {
          console.error("[TG SOURCE] @" + channel + ": " + (error.response?.status ? "HTTP " + error.response.status : error.message || "не удалось получить канал"));
          return [];
        }
      }));
      out.push(...results.flat());
    }
    return out;
  }
  async fetchSocial(service) {
    const settings = this.config.news_sources[service];
    if (!settings?.enabled) return [];
    const urls = service === "reddit"
      ? settings.subreddits.map(value => "https://www.reddit.com/r/" + subreddit(value) + "/new/.rss")
      : service === "mastodon"
        ? settings.feeds.map(mastodonFeed)
        : settings.queries.map(query => googleFeed(query, settings.language, settings.country));
    const out = [];
    await Promise.all([...new Set(urls)].map(url => limited(async () => {
      try {
        const items = await fetchFeed(url, service, settings.limit);
        this.tracker?.trackHttp(service, "news.fetch");
        out.push(...items.filter(item => this.isAllowed(item)));
      } catch (error) {
        console.error("[" + service + "] " + (error.response?.status ? "HTTP " + error.response.status : "не удалось получить RSS"));
      }
    })));
    return out;
  }
  async enrichArticles(items) {
    const cfg = this.config.news_sources.fulltext;
    if (!cfg?.enabled && !this.config.images?.original_images) return items;
    const settings={max_articles:20,max_chars:12000,timeout_ms:10000,...cfg};
    const candidates = items.slice(0, Math.min(settings.max_articles, this.config.digest.max_candidates_for_llm || 20));
    for (let i=0;i<candidates.length;i+=2) {
      const rows=await Promise.all(candidates.slice(i,i+2).map(async item => {
        if (["telegram","mastodon","reddit"].includes(item.sourceType)) return;
        try {
          const cached=this.db?.getArticle(item.url);
          const article=cached===undefined ? await limited(() => fetchArticle(item.url,settings,meta=>{item.originalImage=meta.image;})) : cached;
          if (cfg?.enabled && article.length > (item.description || "").length) item.description = article.slice(0,settings.max_chars);
          if(cached===undefined) return {url:item.url,text:article,ttl:article?604800000:3600000};
        } catch { return {url:item.url,text:"",ttl:900000}; }
      }));
      this.db?.cacheArticles(rows.filter(Boolean));
    }
    return items;
  }
  async fetchMastodonApi() {
    const cfg=this.config.news_sources.mastodon_api;
    if(!cfg?.enabled) return [];
    try {
      const items=await require("./mastodon_api").fetchMastodon(cfg);
      this.tracker?.trackHttp("mastodon","news.fetch");
      return items.filter(item=>this.isAllowed(item));
    } catch(e) {
      console.warn("[MASTODON API]",e.response?.status || "не удалось получить ленту");
      return [];
    }
  }
  async fetchRssHub(){
    const cfg=this.config.news_sources.rsshub;
    if(!cfg?.enabled)return [];
    const out=[];
    for(const route of (cfg.routes||[]).slice(0,20)){
      try{
        const base=new URL(cfg.base_url);
        if(!["https:","http:"].includes(base.protocol)||!/^\/[a-zA-Z0-9]/.test(route)||route.startsWith("//"))continue;
        const url=new URL(route,base);
        if(url.origin!==base.origin)continue;
        const feed=await this.fetchRssUrl(url.href);
        for(const item of feed.items||[]){const n=this.normalize(item,feed.title,{sourceType:"rsshub"});if(this.isAllowed(n))out.push(n);}
      }catch(error){console.warn("[RSSHUB]",error.message);}
    }
    return out;
  }
  async fetchVk(){
    const cfg=this.config.news_sources.vk;
    if(!cfg?.enabled||!cfg.api_key)return [];
    const out=[];
    for(const group of (cfg.groups||[]).slice(0,20)){
      try{
        const name=String(group).trim().replace(/^https?:\/\/vk\.com\//i,"").replace(/\/$/,"");
        const owner=/^(?:club|public)?\d+$/.test(name)?{owner_id:-Number(name.replace(/^(club|public)/,""))}:{domain:name};
        const response=await axios.post("https://api.vk.com/method/wall.get",new URLSearchParams({...owner,count:"20",filter:"owner",v:"5.199",access_token:cfg.api_key}),{timeout:15000,maxRedirects:0});
        if(response.data.error)throw Error("VK API "+response.data.error.error_code);
        for(const post of response.data.response?.items||[]){
          if(!post.text||post.marked_as_ads)continue;
          const n=this.normalize({title:post.text.split("\n")[0].slice(0,180),description:post.text,url:"https://vk.com/wall"+post.owner_id+"_"+post.id,publishedAt:new Date(post.date*1000).toISOString()},"VK "+name,{sourceType:"vk"});
          if(this.isAllowed(n))out.push(n);
        }
      }catch(error){console.warn("[VK SOURCE]",error.response?.status||"Ошибка получения публикаций");}
    }
    return out;
  }
  async fetchAll(includePreviews=false) {
    const cfg=this.config.digest;
    const cutoffTime=Date.now()-(cfg.lookback_hours||48)*3600000;
    const fresh=items=>{
      const recent=items.filter(x=>Date.parse(x.publishedAt)>=cutoffTime&&Date.parse(x.publishedAt)<=Date.now()+300000);
      return this.db?.filterUnpublished(recent,cfg.dedup_similarity||0.86,require("../utils").jaccard,cfg.memory_days||30,includePreviews)||recent;
    };
    const telegram=await this.fetchTelegram();
    const need=Math.max(1,cfg.items_count||1);
    if (this.config.news_sources.source_mode === "telegram_only") {
      return editorial(fresh(telegram), {...cfg, merge_similarity: cfg.dedup_similarity});
    }
    if(!cfg.verify_sources&&!this.config.news_sources.rsshub?.enabled&&!this.config.news_sources.vk?.enabled&&cfg.semantic_duplicates===false&&fresh(telegram).length>=need)return editorial(fresh(telegram),{...cfg,merge_similarity:cfg.dedup_similarity});
    const [rss,custom,reddit,mastodon,googleNews]=await Promise.all([this.fetchRss(),this.fetchCustom(),this.fetchSocial("reddit"),this.fetchSocial("mastodon"),this.fetchSocial("google_news")]);
    let hn=[];
    try {hn=await require("./extra_news_sources").hackerNews(this.config,this.tracker);}catch(e){console.warn("[HACKER NEWS]",e.response?.status||"Ошибка подключения");}
    const [rsshub,vk]=await Promise.all([this.fetchRssHub(),this.fetchVk()]);
    const primary=[...telegram,...rss,...custom,...reddit,...mastodon,...googleNews,...rsshub,...vk,...hn.filter(x=>this.isAllowed(x))];
    if(cfg.verify_sources||fresh(primary).length<need)primary.push(...(await this.fetchNewsApi()).filter(x=>this.isAllowed(x)));
    const cfgApi=this.config.news_sources.mastodon_api;
    const cutoff=Date.now()-(this.config.digest.lookback_hours||48)*3600000;
    const extra=cfgApi?.enabled && (!cfgApi.fallback_only || fresh(primary).length<need) ? await this.fetchMastodonApi() : [];
    let aiNews=[];
    if (fresh([...primary,...extra]).length < need) {
      try { aiNews=await require("./ai_news_search").searchNews(this.config,this.tracker); } catch(error) { console.warn("[AI SEARCH]",error.response?.status||"Поиск недоступен"); }
    }
    const all = [...primary,...extra,...aiNews.filter(x=>this.isAllowed(x))]
      .filter(
        (x) =>
          Date.now() - new Date(x.publishedAt).getTime() <=
          (this.config.digest.lookback_hours || 48) * 3600 * 1000,
      )
      .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    const filtered=editorial(fresh(all),{...cfg,merge_similarity:cfg.merge_news||cfg.verify_sources?cfg.merge_similarity:cfg.dedup_similarity});
    return filtered;
  }
}
module.exports = NewsFetcher;
