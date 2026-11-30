/** The demo build (`vite build --mode demo`, ADR-0043 §2): constant, so the normal build drops every `if (DEMO)` branch. */
export const DEMO = import.meta.env.MODE === 'demo';
