// Maestro has no pause command, and its JavaScript no timers.
const end = Date.now() + 2000;
while (Date.now() < end);
