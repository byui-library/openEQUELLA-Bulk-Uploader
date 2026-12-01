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

  /** "quoted phrases" apart from loose words, both normalised. */
  function parseQuery(q) {
    var phrases = [];
    var rest = String(q).replace(/"([^"]*)"/g, function (_, p) {
      var n = normalise(p);
      if (n !== '') phrases.push(n);
      return ' ';
    });
    var words = normalise(rest).split(' ').filter(function (w) { return w !== ''; });
    return { words: words, phrases: phrases };
  }
  function isEmpty(q) { return q.words.length === 0 && q.phrases.length === 0; }
  /** Every word and every phrase is on the page. */
  function pageMatches(query, text) {
    var q = typeof query === 'string' ? parseQuery(query) : query;
    if (isEmpty(q)) return false;
    var t = normalise(text);
    return q.phrases.concat(q.words).every(function (w) { return t.indexOf(w) !== -1; });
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
   * About \`width\` characters around the first match, as pieces to show: the
   * matches marked, and an ellipsis piece where the text was cut.
   */
  function snippet(query, text, width) {
    var q = typeof query === 'string' ? parseQuery(query) : query;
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
  /** The pages that match, in the data's (series) order, within the filter. */
  /** An issue's own years, else its volume's; null when neither states one. */
  function yearsOf(data, issue) {
    var is = data.issues[issue];
    return is.years || data.volumes[is.volume].years || null;
  }
  /**
   * The pages that match, in the data's (series) order, within the filter.
   * Each hit carries \`at\`, its index in \`data.pages\`, so showing it needs no
   * second pass over every page. A year bound leaves out a page whose issue
   * states no year -- \`undated\` counts them, so the page can say so.
   */
  function search(data, query, filter) {
    var q = parseQuery(query);
    if (isEmpty(q)) return [];
    var f = filter || {};
    var hits = [];
    data.pages.forEach(function (p, at) {
      var v = data.volumes[data.issues[p.issue].volume];
      if (f.fromVolume !== undefined && v.group < f.fromVolume) return;
      if (f.toVolume !== undefined && v.group > f.toVolume) return;
      var y = yearsOf(data, p.issue);
      if (f.fromYear !== undefined && (!y || y.to < f.fromYear)) return;
      if (f.toYear !== undefined && (!y || y.from > f.toYear)) return;
      if (pageMatches(q, p.text)) hits.push({ issue: p.issue, page: p.page, at: at });
    });
    return hits;
  }
  /** Matching pages a year bound left out because their issue states no year. */
  function undated(data, query, filter) {
    var f = filter || {};
    if (f.fromYear === undefined && f.toYear === undefined) return 0;
    return search(data, query, { fromVolume: f.fromVolume, toVolume: f.toVolume }).filter(function (h) {
      return !yearsOf(data, h.issue);
    }).length;
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') {
      module.exports = {
        matches: matches, normalise: normalise, parseQuery: parseQuery,
        pageMatches: pageMatches, snippet: snippet, search: search, undated: undated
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
  form.appendChild(row);
  form.appendChild(said);
  form.appendChild(results);
  box.parentNode.insertBefore(form, box);

  var loading = null;
  /** The data, fetched once. A server may already have unpacked the gzip, so look before unpacking. */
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
      .then(function (text) { return JSON.parse(text); });
    loading.catch(function () { loading = null; });
    return loading;
  }
  function num(i) { var n = parseInt(i.value, 10); return isNaN(n) ? undefined : n; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  var hits = [];
  var shown = 0;
  var current = null;
  var query = '';
  /** The next 50. "fromButton": focus moves to the first new result, never lost to the page. */
  function more(fromButton) {
    // The old button first: until it is gone it is the last child, and the
    // next hit in the same issue would start a second heading for it.
    var old = form.querySelector('.search-more');
    if (old) old.parentNode.removeChild(old);
    var next = hits.slice(shown, shown + PAGE_SIZE);
    var lastIssue = shown > 0 ? hits[shown - 1].issue : -1;
    var list = results.lastElementChild && results.lastElementChild.tagName === 'UL' ? results.lastElementChild : null;
    var firstLink = null;
    next.forEach(function (h) {
      if (h.issue !== lastIssue || !list) {
        var is = current.issues[h.issue];
        results.appendChild(el('h3', '', current.volumes[is.volume].heading + ' \\u2014 ' + is.label));
        list = el('ul');
        results.appendChild(list);
        lastIssue = h.issue;
      }
      var li = el('li');
      var a = el('a', '', 'page ' + h.page);
      a.href = current.issues[h.issue].fileUrl + '#page=' + h.page;
      if (!firstLink) firstLink = a;
      li.appendChild(a);
      li.appendChild(document.createTextNode(': '));
      snippet(query, current.pages[h.at].text, 160).forEach(function (p) {
        li.appendChild(p.mark ? el('mark', '', p.text) : document.createTextNode(p.text));
      });
      list.appendChild(li);
    });
    shown += next.length;
    if (shown < hits.length) {
      var btn = el('button', 'search-more', 'Show more (' + (hits.length - shown) + ' more pages)');
      btn.type = 'button';
      btn.addEventListener('click', function () { more(true); });
      results.appendChild(btn);
    }
    if (fromButton && firstLink) firstLink.focus();
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    query = q.input.value;
    results.textContent = '';
    if (parseQuery(query).words.length === 0 && parseQuery(query).phrases.length === 0) {
      said.textContent = 'Type a word to search for.';
      return;
    }
    said.textContent = 'Loading the full text\\u2026';
    load().then(function (data) {
      current = data;
      var filter = { fromYear: num(fromYear.input), toYear: num(toYear.input) };
      hits = search(data, query, filter);
      shown = 0;
      var issues = {};
      hits.forEach(function (h) { issues[h.issue] = true; });
      var L = data.labels;
      var left = undated(data, query, filter);
      said.textContent = (hits.length === 0
        ? 'Nothing found.'
        : plural(hits.length, 'page', 'pages') + ' in ' + plural(Object.keys(issues).length, L.part, L.parts) + '.') +
        (left > 0 ? ' ' + plural(left, 'more page matches', 'more pages match') + ' in ' + L.parts + ' with no year, left out by the year filter.' : '');
      more(false);
    }, function () {
      said.textContent = 'The full text could not be loaded. The list below still works.';
    });
  });
})();
`;
