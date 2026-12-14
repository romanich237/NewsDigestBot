const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeChannel, parsePosts } = require("../src/services/telegram_source");

test("адреса публичных каналов", () => {
  for (const input of ["news_test", "@News_Test", "https://t.me/news_test", "https://t.me/s/news_test/"]) {
    assert.equal(normalizeChannel(input), "news_test");
  }
  for (const input of ["https://example.com/news_test", "https://t.me/+invite", "https://t.me/news_test/42", "../test", "https://t.me/s/news_test?x=1"]) {
    assert.throws(() => normalizeChannel(input));
  }
});

test("парсинг текста, даты и ссылки; пропуск чужих и пустых постов", () => {
  const post = (id, body, date = "2024-12-10T10:00:00Z") =>
    '<div class="tgme_widget_message" data-post="' + id + '"><div class="tgme_widget_message_text">' + body + '</div><a class="tgme_widget_message_date"><time datetime="' + date + '"></time></a></div>';
  const html = '<div class="tgme_channel_info_header_title">Новости</div>' +
    post("news_test/10", "Заголовок<br>Текст &amp; детали") +
    post("news_test/11", "Новая новость", "2024-12-10T11:00:00Z") +
    post("other_channel/12", "Чужой пост") +
    post("news_test/13", "") +
    post("news_test/14", "Без даты", "invalid");
  const items = parsePosts(html, "news_test", 20);
  assert.equal(items.length, 2);
  assert.equal(items[0].url, "https://t.me/news_test/11");
  assert.equal(items[1].description, "Заголовок\nТекст & детали");
  assert.equal(items[1].title, "Заголовок");
  assert.equal(items[1].source, "Новости");
  assert.equal(parsePosts(html, "news_test", 1).length, 1);
});
