// The page reads without this file: links go to demo/ (or #install without a demo), the frame keeps its poster.
const frame = document.getElementById('frame');
const wide = matchMedia('(min-width: 1024px)');
const hasDemo = frame.dataset.demo === 'true';
const themeOf = () => document.documentElement.dataset.theme || '';

// The live demo only on wide windows and only after the page has loaded; narrow windows never download it.
let mounted = false;
function mount() {
  if (
    mounted ||
    !hasDemo ||
    !wide.matches ||
    document.readyState !== 'complete'
  )
    return;
  mounted = true;
  const iframe = document.createElement('iframe');
  iframe.title = 'Live demo of OpenCalorieTracker';
  iframe.src = 'demo/?frame=1' + (themeOf() ? '&theme=' + themeOf() : '');
  iframe.addEventListener('load', () => frame.classList.add('is-live'));
  frame.querySelector('.frame__screen').append(iframe);
}
addEventListener('load', mount);
wide.addEventListener('change', mount);
mount();

// Keep the demo's theme in step with the page (same origin).
new MutationObserver(() => {
  const root = frame.querySelector('iframe')?.contentDocument?.documentElement;
  if (!root) return;
  const theme = themeOf();
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});

// Wide windows: "Try the demo" points at the frame instead of leaving the page.
document.getElementById('try').addEventListener('click', (e) => {
  if (!hasDemo || !wide.matches) return;
  e.preventDefault();
  frame.scrollIntoView({ block: 'center' });
  frame.classList.remove('is-pulse');
  void frame.offsetWidth; // restart the pulse animation
  frame.classList.add('is-pulse');
  frame.querySelector('iframe')?.focus();
});

// "Get your own" inside the demo scrolls this page to Install.
addEventListener('message', (e) => {
  if (e.origin === location.origin && e.data?.type === 'oct-demo:install')
    document.getElementById('install').scrollIntoView();
});

const copy = document.getElementById('copy');
copy.hidden = false;
copy.addEventListener('click', async () => {
  const label = copy.querySelector('span');
  try {
    await navigator.clipboard.writeText(
      document.getElementById('cmd').innerText,
    );
    label.textContent = 'Copied';
  } catch {
    label.textContent = 'Select and copy';
  }
  setTimeout(() => (label.textContent = 'Copy'), 2000);
});

navigator.serviceWorker?.register('sw.js');
