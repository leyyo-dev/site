// The hint of the chip before a link in running text (src/styles/brand.css, src/components/kinds.ts):
// a link to an object, a developer error key, a namespace, an env key or a package says what it is
// when the pointer rests on it. Links that already have a title keep it.
(() => {
  // The keys have no leading slash: a crawler reads a '/x-' in a script as an address and asks for it.
  const KINDS = {
    'o-': 'FQN object',
    'e-': 'Developer error',
    'n-': 'Namespace',
    'c-': 'Environment key',
    'p-': 'Package',
  };
  // The pages of one kind may be on another host of the site: such a link is absolute.
  const OWN = /^https:\/\/(?:[a-z]+\.)?leyyo\.dev(?=\/)/;
  const name = (link) => {
    const path = (link.getAttribute('href') ?? '').replace(OWN, '');
    for (const [prefix, label] of Object.entries(KINDS)) {
      if (path.startsWith('/' + prefix)) return `${label}: ${link.textContent.trim()}`;
    }
    if (path.startsWith('http')) return `Link to another site: ${link.textContent.trim()}`;
    if (path.startsWith('/')) return `Link to another page of leyyo.dev: ${link.textContent.trim()}`;
    return undefined;
  };
  const run = () => {
    const selector = '.sl-markdown-content :is(p, li, dd):not(.ly-rcrumb) > a:not(.ly-rsmall, .ly-small, .ly-k):not([title]):not(.ly-see a)';
    for (const link of document.querySelectorAll(selector)) {
      const hint = name(link);
      if (hint !== undefined) link.title = hint;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
