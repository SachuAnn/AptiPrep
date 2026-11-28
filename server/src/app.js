import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { errorHandler } from './middleware.js';
import { authRoutes } from './routes/auth.js';
import { questionRoutes } from './routes/questions.js';
import { attemptRoutes } from './routes/attempts.js';
import { topicRoutes, bookmarkRoutes } from './routes/learning.js';
import { statsRoutes, leaderboardRoutes } from './routes/insights.js';
import { adminTestRoutes } from './routes/adminTests.js';
import { myTestRoutes } from './routes/myTests.js';
import { adminWorkspaceRoutes } from './routes/adminWorkspace.js';
import { materialRoutes } from './routes/materials.js';
import { questionImportRoutes } from './routes/questionImport.js';
import { feedbackRoutes } from './routes/feedback.js';
import { adminStudentRoutes } from './routes/adminStudents.js';

export const app = express();
app.disable('x-powered-by');
// Explicitly trust the production proxy's address/subnet; disabled by default.
if (config.trustProxy) app.set('trust proxy', config.trustProxy);
app.use(helmet());
app.use(cors({ origin(origin, callback) { callback(null, !origin || config.origins.includes(origin)); } }));
// Import review payloads have their own bounded parser, before the default JSON limit.
app.use('/api/admin/question-import', questionImportRoutes);
app.use(express.json({ limit: '100kb' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api', feedbackRoutes);
for (const [prefix, router] of Object.entries({
  auth: authRoutes,
  questions: questionRoutes,
  attempts: attemptRoutes,
  topics: topicRoutes,
  bookmarks: bookmarkRoutes,
  stats: statsRoutes,
  leaderboard: leaderboardRoutes,
  'admin/workspace': adminWorkspaceRoutes,
  'admin/students': adminStudentRoutes,
  admin: adminTestRoutes,
  'my-tests': myTestRoutes,
  materials: materialRoutes,
})) {
  app.use(`/api/${prefix}`, router);
}
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
const client = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(client)) {
  const welcome = path.join(client, 'welcome', 'index.html');
  app.get(['/welcome', '/welcome/'], (req, res, next) => {
    if (!existsSync(welcome)) return next();
    // Next's static export embeds hydration scripts. Allow only the hashes
    // from the generated HTML, and only on the landing page.
    const html = readFileSync(welcome, 'utf8');
    const scripts = [...html.matchAll(/<script\b[^>]*>([^]*?)<\/script>/gi)].map(match => match[1]).filter(Boolean);
    const hashes = scripts.map(script => `'sha256-${createHash('sha256').update(script).digest('base64')}'`);
    const csp = helmet.contentSecurityPolicy({ directives: { scriptSrc: ["'self'", ...new Set(hashes)] } });
    csp(req, res, () => res.type('html').send(html));
  });
  app.use('/welcome/_next/static', express.static(path.join(client, 'welcome', '_next', 'static'), { fallthrough: false, maxAge: '1y', immutable: true }));
  app.use(express.static(client));
  app.get('*', (req, res) => res.sendFile(path.join(client, 'index.html')));
}
app.use(errorHandler);
