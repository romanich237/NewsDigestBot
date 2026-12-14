const test = require("node:test");
const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { subreddit, mastodonFeed, googleFeed, parseFeed } = require("../src/services/social_sources");
const { limitPost } = require("../src/services/post_format");

test("адреса источников", () => {
  assert.equal(subreddit("r/technology"), "technology");
  assert.throws(() => subreddit("https://example.com/r/test"));
  assert.equal(mastodonFeed("https://mastodon.social/@user"), "https://mastodon.social/@user.rss");
  assert.equal(mastodonFeed("https://mastodon.social/tags/tech.rss"), "https://mastodon.social/tags/tech.rss");
  assert.throws(() => mastodonFeed("http://localhost/@user"));
  assert.equal(new URL(googleFeed("новости & IT", "ru", "RU")).searchParams.get("q"), "новости & IT");
});

test("RSS преобразуется в новости с датой", () => {
  const posts = parseFeed({ title: "Test", items: [
    { title: "Новости", content: "<p>Текст &amp; детали</p>", link: "https://example.com/post", pubDate: "2024-12-01T10:00:00Z" },
    { title: "Без даты", link: "https://example.com/other" }
  ] }, "reddit", 20);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].description, "Текст & детали");
  assert.equal(posts[0].sourceType, "reddit");
});

test("ограничение текста не ломает HTML и эмодзи", () => {
  const html = '<b>Текст &amp; 😀</b> <a href="https://example.com">длинная строка</a>';
  const result = limitPost(html, 12);
  assert.ok(cheerio.load(result).root().text().length <= 12);
  assert.equal(cheerio.load(result)("b").length, 1);
  assert.equal(limitPost(html, 0), html);
});
