const axios = require("axios");

const STOP_WORDS = new Set([
  "для", "как", "что", "это", "его", "она", "они", "или", "при", "про",
  "без", "после", "новый", "новая", "новости", "россия", "россии", "свой", "свои",
]);

function queryFromPost(post) {
  const text = `${post.title || ""} ${post.summary || ""}`
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s-]/gi, " ");
  return [...new Set(text.split(/\s+/).filter(word => word.length > 3 && !STOP_WORDS.has(word)))]
    .slice(0, 6)
    .join(" ");
}

function original(post) {
  const item = post.item || post;
  if (!item.originalImage) return null;
  return {
    url: item.originalImage,
    author: item.source || "Источник",
    authorUrl: item.url,
    providerUrl: item.url,
    original: true,
    telegram: item.sourceType === "telegram",
  };
}

class ImageProvider {
  constructor(config) {
    this.config = config.images || {};
  }

  async findUnsplash(query) {
    if (!this.config.access_key || String(this.config.access_key).startsWith("YOUR_")) return null;
    const response = await axios.get("https://api.unsplash.com/search/photos", {
      timeout: 12000,
      headers: { Authorization: `Client-ID ${this.config.access_key}` },
      params: { query, per_page: 1, orientation: this.config.orientation || "landscape" },
    });
    const photo = response.data?.results?.[0];
    if (!photo?.urls?.regular) return null;
    if (photo.links?.download_location) {
      axios.get(photo.links.download_location, {
        timeout: 5000,
        headers: { Authorization: `Client-ID ${this.config.access_key}` },
      }).catch(() => {});
    }
    return {
      url: photo.urls.regular,
      author: photo.user?.name || photo.user?.username || "Unsplash",
      authorUrl: `${photo.user?.links?.html || "https://unsplash.com"}?utm_source=newsdigestbot&utm_medium=referral`,
      providerUrl: "https://unsplash.com/?utm_source=newsdigestbot&utm_medium=referral",
      provider: "Unsplash",
    };
  }

  async findCommons(query) {
    const response = await axios.get("https://commons.wikimedia.org/w/api.php", {
      timeout: 12000,
      params: {
        action: "query",
        generator: "search",
        gsrsearch: query,
        gsrnamespace: 6,
        gsrlimit: 8,
        prop: "imageinfo",
        iiprop: "url|mime|extmetadata",
        iiurlwidth: 1280,
        format: "json",
        origin: "*",
      },
      headers: { "User-Agent": "NewsDigestBot/2.8 (open image search)" },
    });
    const pages = Object.values(response.data?.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata || {};
      const license = String(meta.LicenseShortName?.value || "");
      if (!info?.thumburl || !/^image\/(?:jpeg|png|webp)$/i.test(info.mime || "")) continue;
      if (!/(?:CC|Public domain|PDM)/i.test(license)) continue;
      return {
        url: info.thumburl,
        author: String(meta.Artist?.value || "Wikimedia Commons").replace(/<[^>]+>/g, "").trim(),
        authorUrl: info.descriptionurl,
        providerUrl: info.descriptionurl,
        provider: license || "Wikimedia Commons",
      };
    }
    return null;
  }

  async find(post) {
    if (!this.config.enabled) return null;
    if (this.config.original_images !== false) {
      const image = original(post);
      if (image) return image;
    }
    const query = queryFromPost(post);
    if (!query || this.config.open_sources === false) return null;
    try {
      if (this.config.provider === "unsplash") {
        const image = await this.findUnsplash(query);
        if (image) return image;
      }
      return await this.findCommons(query);
    } catch (error) {
      console.error(`[IMAGE] ${error.response?.status ? `HTTP ${error.response.status}` : error.message}`);
      return null;
    }
  }
}

module.exports = { ImageProvider, queryFromPost };
