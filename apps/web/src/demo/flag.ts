/**
 * The demo build (`vite build --mode demo`, ADR-0043 §2): constant, so the normal build drops every
 * `if (DEMO)` branch. A dynamic import of demo code tests `import.meta.env.MODE` in place instead:
 * Rollup keeps the chunk of an imported flag (see api/client.ts).
 */
export const DEMO = import.meta.env.MODE === 'demo';
