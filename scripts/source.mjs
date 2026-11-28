import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const skip = new Set(['node_modules', '.pnpm-store', '.git', '.agents', '.codex', 'dist', 'docs', 'deploy-output', '.env', 'SOURCE.md', 'pnpm-lock.yaml']);
function collect(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    if (skip.has(entry.name) || /\.(db|log|png|zip)(-|$)/.test(entry.name)) return [];
    const relative = `${prefix}${entry.name}`;
    return entry.isDirectory() ? collect(path.join(dir, entry.name), `${relative}/`) : [relative];
  });
}
const files = collect(root);
const languages = { js: 'javascript', mjs: 'javascript', jsx: 'jsx', json: 'json', css: 'css', html: 'html', yaml: 'yaml', prisma: 'prisma', sql: 'sql', toml: 'toml', svg: 'xml', md: 'markdown' };
let output = '# AptiPrep — complete source\n\n## Folder structure\n\n```text\n' + files.join('\n') + '\n```\n\n## Complete code for every authored file\n\n';
for (const file of files) {
  const source = readFileSync(path.join(root, file), 'utf8');
  // Four backticks allow nested Markdown examples inside README.md.
  output += `### /${file}\n\n\`\`\`\`${languages[file.split('.').at(-1)] || 'text'}\n${source.trimEnd()}\n\`\`\`\`\n\n`;
}
output += '## Exact commands\n\n```sh\npnpm install\nnode scripts/setup.mjs\npnpm db:generate\npnpm db:migrate\npnpm db:seed\npnpm dev\n```\n\nSeparate terminals: `pnpm --dir server dev` and `pnpm --dir client dev`. See README.md above for build, test, port overrides and PostgreSQL migration.\n';
writeFileSync(path.join(root, 'SOURCE.md'), output);
console.log(`Wrote SOURCE.md with ${files.length} complete source files; secrets and generated files excluded.`);
