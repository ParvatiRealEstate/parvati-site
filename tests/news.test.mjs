// The News page, its four article pages and the News header link (PS-10). Run
// by npm test after check-links.mjs. Like tests/neighbourhoods.test.mjs, it has
// no dependencies and parses the hand-written markup with regular expressions.
// The helpers are copied, not imported: importing that file would re-run its
// tests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LIST = 'news.html'
const ARTICLE = /^news-[a-z0-9-]+\.html$/

// The pages that existed before PS-10, with the one header link each marks as
// the current page. Adding News must not move or add an aria-current.
const EXISTING = {
  'index.html': [],
  'buy.html': ['Buy'],
  'sell.html': ['Sell'],
  'about.html': ['About'],
  'contact.html': ['Contact'],
  'neighbourhoods.html': ['Neighbourhoods'],
}

function sitePages() {
  return readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort()
}

function read(file) {
  return readFileSync(path.join(ROOT, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
}

function text(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'))
  return m ? m[1] : null
}

function hasClass(tag, cls) {
  return (attr(tag, 'class') ?? '').split(/\s+/).includes(cls)
}

function headerHtml(html) {
  const m = html.match(/<header\b[\s\S]*?<\/header>/i)
  return m ? m[0] : ''
}

function bodyOutsideHeader(html) {
  return html.replace(/<header\b[\s\S]*?<\/header>/i, '')
}

function links(html) {
  return [...html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)].map(([, open, inner]) => ({ open, text: text(inner), href: attr(open, 'href') }))
}

function imgs(html) {
  return [...html.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => ({ src: attr(tag, 'src'), alt: attr(tag, 'alt') }))
}

function times(html) {
  return [...html.matchAll(/(<time\b[^>]*>)([\s\S]*?)<\/time>/gi)].map(([, open, inner]) => ({ datetime: attr(open, 'datetime'), text: text(inner) }))
}

function paras(html) {
  return [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(([, p]) => p)
}

function h1s(html) {
  return [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(([, h]) => text(h))
}

// The inner HTML of each element carrying the class token, in document order.
function blocks(html, tagName, cls) {
  const re = new RegExp(`(<${tagName}\\b[^>]*>)([\\s\\S]*?)</${tagName}>`, 'gi')
  return [...html.matchAll(re)].filter(([, open]) => hasClass(open, cls)).map(([, , inner]) => inner)
}

// Each <article class="pv-news"> card on the News page.
function cards(html) {
  return blocks(html, 'article', 'pv-news').map((inner) => {
    const h2 = (inner.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i) ?? [])[1] ?? ''
    return { title: text(h2), href: links(h2)[0]?.href ?? null, times: times(inner), imgs: imgs(inner), paras: paras(inner) }
  })
}

// Every image path in the File column of the CREDITS.md table.
function credited() {
  const md = readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8')
  return new Set([...md.matchAll(/^\|\s*(images\/[^\s|]+)\s*\|/gm)].map(([, file]) => file))
}

function assertDate(t, where) {
  assert.match(t.datetime ?? '', /^\d{4}-\d{2}-\d{2}$/, `${where}: datetime format`)
  const d = new Date(`${t.datetime}T00:00:00Z`)
  assert.ok(!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t.datetime, `${where}: ${t.datetime} is not a real date`)
  assert.ok(t.text.length > 0, `${where}: date text is empty`)
}

const newPages = () => [LIST, ...cards(read(LIST)).map((c) => c.href)]

test('news.html lists exactly four articles, with distinct titles and links', () => {
  const found = cards(read(LIST))
  assert.equal(found.length, 4, 'number of article cards')
  assert.equal(new Set(found.map((c) => c.href)).size, 4, 'card links must be distinct')
  assert.equal(new Set(found.map((c) => c.title)).size, 4, 'card titles must be distinct')
})

test('each news card has a title, a date, a one-line summary, a photo and a link to its page', () => {
  for (const [i, c] of cards(read(LIST)).entries()) {
    const where = `card ${i + 1} (${c.title})`
    assert.ok(c.title.length > 0, `${where}: title is empty`)
    assert.equal(c.times.length, 1, `${where}: dates`)
    assertDate(c.times[0], where)
    assert.equal(c.paras.length, 1, `${where}: summary paragraphs`)
    assert.doesNotMatch(c.paras[0], /<br\b/i, `${where}: summary must be one line`)
    assert.ok(text(c.paras[0]).length > 0, `${where}: summary is empty`)
    assert.equal(c.imgs.length, 1, `${where}: images`)
    assert.match(c.imgs[0].src ?? '', /^images\/[^/]+$/, `${where}: image src`)
    assert.ok(existsSync(path.join(ROOT, c.imgs[0].src)), `${where}: ${c.imgs[0].src} does not exist`)
    assert.ok((c.imgs[0].alt ?? '').trim().length > 0, `${where}: image alt is empty`)
    assert.match(c.href ?? '', ARTICLE, `${where}: link`)
    assert.ok(existsSync(path.join(ROOT, c.href)), `${where}: ${c.href} does not exist`)
  }
})

test('the article pages in the site are exactly the ones news.html links to', () => {
  const pages = sitePages().filter((f) => ARTICLE.test(f))
  assert.deepEqual(pages, cards(read(LIST)).map((c) => c.href).sort())
})

test('each article page has its title as the only h1, a date, text and a link back to News', () => {
  for (const c of cards(read(LIST))) {
    const html = read(c.href)
    assert.deepEqual(h1s(html), [c.title], `${c.href}: h1`)
    const found = times(html)
    assert.ok(found.length >= 1, `${c.href}: no <time>`)
    for (const t of found) assertDate(t, c.href)
    const post = blocks(html, 'article', 'pv-post')
    assert.equal(post.length, 1, `${c.href}: <article class="pv-post">`)
    assert.ok(paras(post[0]).some((p) => text(p).length > 0), `${c.href}: no article text`)
    const back = links(bodyOutsideHeader(html)).filter((l) => l.text === 'Back to News')
    assert.deepEqual(back.map((l) => l.href), [LIST], `${c.href}: Back to News link`)
  }
})

test('from any page, News leads to every article and each article leads back to News', () => {
  for (const page of sitePages()) {
    const news = links(headerHtml(read(page))).filter((l) => l.text === 'News')
    assert.deepEqual(news.map((l) => l.href), [LIST], `${page}: header News link`)
  }
  for (const c of cards(read(LIST))) {
    assert.ok(existsSync(path.join(ROOT, c.href)), `${c.href} does not exist`)
    const html = read(c.href)
    assert.deepEqual(h1s(html), [c.title], `${c.href}: h1 matches its card`)
    const back = links(bodyOutsideHeader(html)).find((l) => l.text === 'Back to News')
    assert.equal(back?.href, LIST, `${c.href}: Back to News`)
  }
})

test('every news photo is credited in CREDITS.md', () => {
  const credits = credited()
  for (const page of newPages()) {
    for (const img of imgs(read(page))) {
      assert.doesNotMatch(img.src ?? '', /^(https?:)?\/\//i, `${page}: external image ${img.src}`)
      assert.ok(credits.has(img.src), `${page}: ${img.src} is not credited`)
    }
  }
  const rule = readFileSync(path.join(ROOT, 'styles.css'), 'utf8').match(/^\.pv-hero--news\s*\{[^}]*\}/m)
  assert.ok(rule, 'no .pv-hero--news rule in styles.css')
  const urls = [...rule[0].matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(([, u]) => u)
  assert.ok(urls.length > 0, '.pv-hero--news has no background photo')
  for (const u of urls) assert.ok(credits.has(u), `.pv-hero--news: ${u} is not credited`)
})

test('existing pages keep their current-page marker and do not use the news classes', () => {
  for (const [page, current] of Object.entries(EXISTING)) {
    const html = read(page)
    const marked = links(headerHtml(html)).filter((l) => attr(l.open, 'aria-current') === 'page').map((l) => l.text)
    assert.deepEqual(marked, current, `${page}: aria-current`)
    for (const cls of ['pv-hero--news', 'pv-news', 'pv-post']) {
      assert.ok(![...html.matchAll(/<[a-z][^>]*>/gi)].some(([tag]) => hasClass(tag, cls)), `${page} uses ${cls}`)
    }
  }
})

test('the news pages are plain static HTML with the site stylesheets and no dependencies', () => {
  const sheets = (html) => [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag).filter((tag) => /\srel="stylesheet"/i.test(tag)).map((tag) => attr(tag, 'href'))
  const siteSheets = sheets(read('neighbourhoods.html'))
  for (const page of newPages()) {
    const html = read(page)
    assert.doesNotMatch(html, /<script\b/i, `${page}: has a script`)
    assert.deepEqual(sheets(html), siteSheets, `${page}: stylesheets`)
    assert.deepEqual(sheets(html).filter((href) => !/^https?:/i.test(href)), ['styles.css'], `${page}: local stylesheets`)
  }
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  for (const key of ['dependencies', 'devDependencies']) assert.equal(pkg[key], undefined, `package.json has ${key}`)
})

test('every phone number on the news pages is in the reserved 555-01xx range', () => {
  for (const page of newPages()) {
    const html = read(page)
    const tels = [...html.matchAll(/\shref="tel:([^"]*)"/gi)].map(([, t]) => t)
    const shown = text(html).match(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/g) ?? []
    assert.ok(shown.length > 0, `${page}: no phone number found`)
    for (const n of [...tels, ...shown]) assert.match(n, /555[\s.-]?01\d\d$/, `${page}: ${n}`)
  }
})
