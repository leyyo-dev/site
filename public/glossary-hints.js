// Hover definitions (the user, 2026-11-27): the first mention of a glossary word in the running text
// of a page gets a dotted underline and links to its entry on /glossary/; resting on it or focusing
// it shows its meaning in a small card. The words and meanings are public/glossary-hints.json,
// written by commands/glossary.cjs. Code, headings, links, pills, code boxes, diagrams and the
// See also and Common mistakes cards are left alone; each word is marked once per page.
(() => {
  if (location.pathname.startsWith('/glossary/')) return;
  const SKIP =
    'a, code, pre, kbd, h1, h2, h3, h4, h5, h6, button, label, select, nav, figure, svg, .ly-k, .expressive-code, .ly-see, .ly-mis, .ly-flow, .ly-xbox-title, .ly-parts, .ly-gref';
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isAcronym = (w) => /[A-Z].*[A-Z]/.test(w) && !/[a-z]{2}/.test(w);

  // The glossary is on leyyo.dev; on another host of the site the title links there.
  const title = document.querySelector('a.site-title');
  const home = title === null ? '' : new URL(title.href).origin;

  const mark = (hints) => {
    const root = document.querySelector('.sl-markdown-content');
    if (root === null || hints.length === 0) return;
    const byWord = new Map(hints.map((h) => [h.word.toLowerCase(), h]));
    const pattern = new RegExp(
      `(?<![\\w@.-])(${hints.map((h) => escape(h.word)).join('|')})(?![\\w-]|\\.\\w)`,
      'gi',
    );
    const done = new Set();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (parent === null || parent.closest(SKIP) !== null) return NodeFilter.FILTER_REJECT;
        if (parent.closest('p, li, dd, td') === null) return NodeFilter.FILTER_REJECT;
        return node.nodeValue.trim() === '' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) nodes.push(n);
    for (const node of nodes) {
      const text = node.nodeValue;
      pattern.lastIndex = 0;
      const parts = [];
      let last = 0;
      for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
        const hint = byWord.get(m[1].toLowerCase());
        if (hint === undefined || done.has(hint.id)) continue;
        if (isAcronym(hint.word) && m[1] !== hint.word) continue;
        done.add(hint.id);
        parts.push(text.slice(last, m.index));
        const link = document.createElement('a');
        link.className = 'ly-gref';
        link.href = `${home}/glossary/#${hint.id}`;
        link.dataset.meaning = hint.meaning;
        link.dataset.word = hint.word;
        link.textContent = m[1];
        parts.push(link);
        last = m.index + m[1].length;
      }
      if (parts.length === 0) continue;
      parts.push(text.slice(last));
      node.replaceWith(...parts.filter((p) => p !== ''));
    }
    card();
  };

  // One card for every word, placed under the word it explains.
  const card = () => {
    const box = document.createElement('div');
    box.className = 'ly-gcard';
    box.setAttribute('role', 'tooltip');
    box.hidden = true;
    document.body.append(box);
    let timer;
    const render = (link) => {
      box.replaceChildren();
      const head = document.createElement('p');
      head.className = 'ly-gcard-word';
      head.textContent = link.dataset.word;
      const body = document.createElement('p');
      for (const [i, part] of (link.dataset.meaning ?? '').split('`').entries()) {
        if (i % 2 === 1) {
          const code = document.createElement('code');
          code.textContent = part;
          body.append(code);
        } else body.append(part);
      }
      const more = document.createElement('a');
      more.href = link.href;
      more.textContent = 'In the glossary ›';
      box.append(head, body, more);
    };
    const show = (link) => {
      clearTimeout(timer);
      render(link);
      box.hidden = false;
      const r = link.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 24);
      box.style.width = `${width}px`;
      box.style.left = `${Math.max(12, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - width - 12))}px`;
      box.style.top = `${r.bottom + window.scrollY + 6}px`;
      link.setAttribute('aria-describedby', 'ly-gcard');
    };
    const hide = () => {
      timer = setTimeout(() => {
        box.hidden = true;
      }, 150);
    };
    box.id = 'ly-gcard';
    box.addEventListener('pointerenter', () => clearTimeout(timer));
    box.addEventListener('pointerleave', hide);
    for (const link of document.querySelectorAll('.ly-gref')) {
      link.addEventListener('pointerenter', () => show(link));
      link.addEventListener('pointerleave', hide);
      link.addEventListener('focus', () => show(link));
      link.addEventListener('blur', hide);
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') box.hidden = true;
    });
  };

  const run = () =>
    fetch('/glossary-hints.json')
      .then((r) => (r.ok ? r.json() : []))
      .then(mark)
      .catch(() => undefined);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
