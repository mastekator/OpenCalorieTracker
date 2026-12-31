// Prototype only: stills follow the theme switch; framed copies hide the preview bar and follow the parent.
const root = document.documentElement;
root.classList.toggle('in-frame', self !== top);
const sync = () => {
  const forced = root.dataset.theme;
  document.querySelectorAll('picture source').forEach((s) => {
    s.media = forced ? (forced === 'dark' ? 'all' : 'not all') : '(prefers-color-scheme: dark)';
  });
};
new MutationObserver(sync).observe(root, { attributeFilter: ['data-theme'] });
sync();
