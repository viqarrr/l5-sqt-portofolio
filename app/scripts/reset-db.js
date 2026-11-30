const { resetSeed } = require('../src/db/seed');

const start = Date.now();
resetSeed();
const durationMs = Date.now() - start;
console.log(`Database reset to deterministic seed in ${durationMs} ms.`);
