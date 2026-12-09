/**
 * The app build (`vite build --mode native`, ADR-0048 §1): the web client inside the iOS and
 * Android app. Constant, so the other builds drop every `NATIVE` branch and the code behind it.
 */
export const NATIVE = import.meta.env.MODE === 'native';
