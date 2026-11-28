import { cp, stat } from 'node:fs/promises';

const output = new URL('../landing/out/', import.meta.url);
await stat(new URL('index.html', output));
await cp(output, new URL('../client/dist/welcome/', import.meta.url), { recursive: true });
