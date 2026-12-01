// src/core/seriesIndex/assets.ts
/**
 * The page's stylesheet and script. CONSTANT, so a rebuild with nothing
 * changed produces identical files.
 *
 * The script is a PROGRESSIVE ENHANCEMENT: the page is complete without it.
 * It inserts the filter box itself, so with scripting off there is no dead
 * control. Outside a browser (no `document`) it exports its matching function
 * instead -- which is how the test runs the shipped text rather than a copy.
 */

export const INDEX_CSS = `:root { color-scheme: light dark; --fg: #1b1b1b; --bg: #ffffff; --muted: #555555; --link: #0b57a4; --rule: #d0d0d0; }
@media (prefers-color-scheme: dark) { :root { --fg: #ececec; --bg: #161616; --muted: #b0b0b0; --link: #8cb8ff; --rule: #3a3a3a; --mark: #6b5a00; } }
body { margin: 0; background: var(--bg); color: var(--fg); font: 1rem/1.5 system-ui, sans-serif; }
main { max-width: 48rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { font-size: 1.75rem; line-height: 1.25; }
h2 { font-size: 1.2rem; margin: 1.5rem 0 0.25rem; }
a { color: var(--link); }
a:focus-visible, input:focus-visible { outline: 3px solid var(--link); outline-offset: 2px; }
ul { margin: 0; padding-left: 1.25rem; }
section { border-top: 1px solid var(--rule); }
.note { color: var(--muted); }
.filter { margin: 1rem 0; }
.filter label { display: block; font-weight: 600; }
.filter input { width: 100%; max-width: 24rem; padding: 0.4rem; font: inherit; }
[hidden] { display: none; }
.search { margin: 1rem 0 1.5rem; padding: 0.75rem 1rem; border: 1px solid var(--rule); border-radius: 6px; }
.search label { display: block; font-weight: 600; }
.search input { padding: 0.4rem; font: inherit; }
#search-input { width: 100%; max-width: 32rem; box-sizing: border-box; }
.search-row { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: flex-end; margin-top: 0.5rem; }
.search-row input { width: 6rem; }
.search button { padding: 0.4rem 0.9rem; font: inherit; cursor: pointer; }
.search button:focus-visible { outline: 3px solid var(--link); outline-offset: 2px; }
.search-results h3 { font-size: 1rem; margin: 1rem 0 0.25rem; }
.search-results li { margin: 0.25rem 0; }
mark { background: var(--mark, #ffe58a); color: inherit; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
`;

export const INDEX_JS = `(function () {
  'use strict';
  var DIACRITICS = /[\\u0300-\\u036f]/g;
  /** Lower case, accents stripped, whitespace collapsed. */
  function normalise(text) {
    return String(text).normalize('NFD').replace(DIACRITICS, '').toLowerCase().replace(/\\s+/g, ' ').trim();
  }
  function matches(query, text) {
    var q = normalise(query);
    return q === '' || normalise(text).indexOf(q) !== -1;
  }

  // ---- Full-text search: pure functions (tested as shipped) ----

  /**
   * "quoted phrases" apart from loose words, both normalised. Parsed ONCE per
   * search. Curly quotes count: a phone or Word types them, and a reader who
   * quoted a topic as the tip says must not silently get loose words.
   */
  var CURLY_QUOTES = /[“”„‟″]/g;
  function parseQuery(q) {
    var phrases = [];
    var rest = String(q).replace(CURLY_QUOTES, '"').replace(/"([^"]*)"/g, function (_, p) {
      var n = normalise(p);
      if (n !== '') phrases.push(n);
      return ' ';
    });
    var words = normalise(rest).split(' ').filter(function (w) { return w !== ''; });
    return { words: words, phrases: phrases };
  }
  function isEmpty(q) { return q.words.length === 0 && q.phrases.length === 0; }
  /**
   * Each page's normalised text, worked out ONCE when the data loads, so a
   * search never re-normalises megabytes of text per query.
   */
  function prepare(data) {
    data.pages.forEach(function (p) { p.norm = normalise(p.text); });
    return data;
  }
  /** Every word and every phrase of a parsed query is in the normalised text. */
  function pageMatches(q, norm) {
    if (isEmpty(q)) return false;
    return q.phrases.concat(q.words).every(function (w) { return norm.indexOf(w) !== -1; });
  }
  /**
   * The text folded character by character -- lower case, accents stripped --
   * with each folded character's position in the ORIGINAL text, so a match
   * found in the folded text is marked exactly in the original.
   */
  function fold(text) {
    var out = '';
    var at = [];
    for (var i = 0; i < text.length; i++) {
      var f = text.charAt(i).normalize('NFD').replace(DIACRITICS, '').toLowerCase();
      if (/\\s/.test(f)) f = ' ';
      for (var k = 0; k < f.length; k++) { out += f.charAt(k); at.push(i); }
    }
    return { text: out, at: at };
  }
  /**
   * About \`width\` characters around the first match of a parsed query, as
   * pieces to show: the matches marked, and an ellipsis where the text was cut.
   */
  function snippet(q, text, width) {
    var terms = q.phrases.concat(q.words);
    var folded = fold(text);
    var hits = [];
    terms.forEach(function (w) {
      var from = 0;
      var i;
      while (w !== '' && (i = folded.text.indexOf(w, from)) !== -1) {
        hits.push([folded.at[i], folded.at[i + w.length - 1] + 1]);
        from = i + w.length;
      }
    });
    hits.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var first = hits.length > 0 ? hits[0][0] : 0;
    var start = Math.max(0, first - Math.floor(width / 3));
    var end = Math.min(text.length, start + width);
    var parts = [];
    var pos = start;
    hits.forEach(function (h) {
      if (h[0] < pos || h[1] > end) return;
      if (h[0] > pos) parts.push({ text: text.slice(pos, h[0]), mark: false });
      parts.push({ text: text.slice(h[0], h[1]), mark: true });
      pos = h[1];
    });
    if (pos < end) parts.push({ text: text.slice(pos, end), mark: false });
    if (start > 0) parts.unshift({ text: '\\u2026', mark: false });
    if (end < text.length) parts.push({ text: '\\u2026', mark: false });
    return parts;
  }
  /** An issue's own years, else its volume's; null when neither states one. */
  function yearsOf(data, issue) {
    var is = data.issues[issue];
    return is.years || data.volumes[is.volume].years || null;
  }
  /**
   * One pass over the pages for a parsed query: \`hits\` in the data's (series)
   * order within the filter, each with \`at\`, its index in \`data.pages\`; and
   * \`undated\`, the matching pages a year bound left out because their issue
   * states no year -- so the page can say so, without a second search.
   */
  function search(data, q, filter) {
    if (isEmpty(q)) return { hits: [], undated: 0 };
    var f = filter || {};
    var yearBound = f.fromYear !== undefined || f.toYear !== undefined;
    var hits = [];
    var undated = 0;
    data.pages.forEach(function (p, at) {
      var v = data.volumes[data.issues[p.issue].volume];
      if (f.fromVolume !== undefined && v.group < f.fromVolume) return;
      if (f.toVolume !== undefined && v.group > f.toVolume) return;
      var y = yearsOf(data, p.issue);
      var norm = p.norm !== undefined ? p.norm : normalise(p.text);
      if (yearBound && !y) {
        if (pageMatches(q, norm)) undated += 1;
        return;
      }
      if (f.fromYear !== undefined && y.to < f.fromYear) return;
      if (f.toYear !== undefined && y.from > f.toYear) return;
      if (pageMatches(q, norm)) hits.push({ issue: p.issue, page: p.page, at: at });
    });
    return { hits: hits, undated: undated };
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') {
      module.exports = {
        matches: matches, normalise: normalise, parseQuery: parseQuery, prepare: prepare,
        pageMatches: pageMatches, snippet: snippet, search: search
      };
    }
    return;
  }

  // ---- The volume filter (as before) ----

  var list = document.getElementById('volumes');
  var volumes = Array.prototype.slice.call(document.querySelectorAll('[data-volume]'));
  if (!list || volumes.length === 0) return;
  var box = document.createElement('div');
  box.className = 'filter';
  var label = document.createElement('label');
  label.htmlFor = 'filter-input';
  label.textContent = 'Filter by name, number or year';
  var input = document.createElement('input');
  input.type = 'search';
  input.id = 'filter-input';
  input.autocomplete = 'off';
  var status = document.createElement('p');
  status.className = 'note';
  status.setAttribute('aria-live', 'polite');
  box.appendChild(label);
  box.appendChild(input);
  box.appendChild(status);
  list.parentNode.insertBefore(box, list);
  var noun = list.getAttribute('data-groups') || 'volumes';
  function update() {
    var shown = 0;
    volumes.forEach(function (v) {
      var hit = matches(input.value, v.getAttribute('data-volume'));
      v.hidden = !hit;
      if (hit) shown += 1;
    });
    status.textContent = 'Showing ' + shown + ' of ' + volumes.length + ' ' + noun + '.';
  }
  input.addEventListener('input', update);
  update();

  // ---- The full-text search: only when the page was built with it ----

  var src = list.getAttribute('data-search');
  if (!src) return;
  var PAGE_SIZE = 50;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function field(id, text, type) {
    var wrap = el('span', 'search-field');
    var l = el('label', '', text);
    l.htmlFor = id;
    var i = el('input');
    i.id = id;
    i.type = type;
    i.autocomplete = 'off';
    if (type === 'number') { i.inputMode = 'numeric'; i.min = '0'; }
    wrap.appendChild(l);
    wrap.appendChild(i);
    return { wrap: wrap, input: i };
  }
  var form = el('form', 'search');
  form.setAttribute('role', 'search');
  var q = field('search-input', 'Search the full text', 'search');
  q.input.placeholder = 'Words, or a "phrase in quotes"';
  // Staff feedback: loose words match a page holding them ANYWHERE, so a
  // topic searched without quotes buries the pages that are about it.
  var tip = el('p', 'note',
    'Tip: put a topic in quotes to search for it as a phrase. "county fair" finds those words side by side; ' +
    'county fair without quotes finds every page with both words anywhere on it. ' +
    'Results open in a new tab, so this list stays here.');
  tip.id = 'search-tip';
  q.input.setAttribute('aria-describedby', 'search-tip');
  var fromYear = field('search-from-year', 'From year', 'number');
  var toYear = field('search-to-year', 'To year', 'number');
  var go = el('button', '', 'Search');
  go.type = 'submit';
  var row = el('div', 'search-row');
  row.appendChild(fromYear.wrap);
  row.appendChild(toYear.wrap);
  row.appendChild(go);
  var said = el('p', 'note');
  said.setAttribute('aria-live', 'polite');
  var results = el('div', 'search-results');
  form.appendChild(q.wrap);
  form.appendChild(tip);
  form.appendChild(row);
  form.appendChild(said);
  form.appendChild(results);
  box.parentNode.insertBefore(form, box);

  var loading = null;
  /**
   * The data, fetched once and prepared once. A server may already have
   * unpacked the gzip, so look before unpacking.
   */
  function load() {
    if (loading) return loading;
    loading = fetch(src)
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then(function (buf) {
        var b = new Uint8Array(buf);
        if (b.length > 1 && b[0] === 0x1f && b[1] === 0x8b) {
          return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
        }
        return new TextDecoder().decode(buf);
      })
      .then(function (text) { return prepare(JSON.parse(text)); });
    loading.catch(function () { loading = null; });
    return loading;
  }
  function num(i) { var n = parseInt(i.value, 10); return isNaN(n) ? undefined : n; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // One search's results, shown 50 at a time. Kept here rather than read back
  // from the page, so "Show more" continues the same issue under its heading.
  var hits = [];
  var shown = 0;
  var current = null;
  var parsed = null;
  var lastIssue = -1;
  var currentList = null;
  var moreBtn = el('button', 'search-more');
  moreBtn.type = 'button';
  moreBtn.hidden = true;
  moreBtn.addEventListener('click', function () { more(true); });

  /** The next 50. "fromButton": focus moves to the first new result, never lost to the page. */
  function more(fromButton) {
    var next = hits.slice(shown, shown + PAGE_SIZE);
    var firstLink = null;
    next.forEach(function (h) {
      if (h.issue !== lastIssue) {
        var is = current.issues[h.issue];
        results.insertBefore(el('h3', '', current.volumes[is.volume].heading + ' \\u2014 ' + is.label), moreBtn);
        currentList = el('ul');
        results.insertBefore(currentList, moreBtn);
        lastIssue = h.issue;
      }
      var li = el('li');
      var a = el('a', '', 'page ' + h.page);
      a.href = current.issues[h.issue].fileUrl + '#page=' + h.page;
      // A new tab, so the results list survives -- in LIMB Gallery's iframe a
      // plain link would replace the whole search with the PDF.
      a.target = '_blank';
      a.rel = 'noopener';
      if (!firstLink) firstLink = a;
      a.appendChild(el('span', 'sr-only', ' (opens in a new tab)'));
      li.appendChild(a);
      li.appendChild(document.createTextNode(': '));
      snippet(parsed, current.pages[h.at].text, 160).forEach(function (p) {
        li.appendChild(p.mark ? el('mark', '', p.text) : document.createTextNode(p.text));
      });
      currentList.appendChild(li);
    });
    shown += next.length;
    moreBtn.hidden = shown >= hits.length;
    moreBtn.textContent = 'Show more (' + (hits.length - shown) + ' more pages)';
    if (fromButton && firstLink) firstLink.focus();
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    parsed = parseQuery(q.input.value);
    results.textContent = '';
    results.appendChild(moreBtn);
    moreBtn.hidden = true;
    if (isEmpty(parsed)) {
      said.textContent = 'Type a word to search for.';
      return;
    }
    said.textContent = 'Loading the full text\\u2026';
    load().then(function (data) {
      current = data;
      var found = search(data, parsed, { fromYear: num(fromYear.input), toYear: num(toYear.input) });
      hits = found.hits;
      shown = 0;
      lastIssue = -1;
      currentList = null;
      var issues = {};
      hits.forEach(function (h) { issues[h.issue] = true; });
      var L = data.labels;
      said.textContent = (hits.length === 0
        ? 'Nothing found.'
        : plural(hits.length, 'page', 'pages') + ' in ' + plural(Object.keys(issues).length, L.part, L.parts) + '.') +
        (found.undated > 0
          ? ' ' + plural(found.undated, 'more page matches', 'more pages match') + ' in ' + L.parts + ' with no year, left out by the year filter.'
          : '');
      more(false);
    }, function () {
      said.textContent = 'The full text could not be loaded. The list below still works.';
    });
  });
})();
`;
