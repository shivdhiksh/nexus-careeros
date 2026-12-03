import compression from 'compression';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import { loadEnv, type AppEnv } from './config/env.js';
import {
  createAuthMiddleware,
  createFirebaseTokenVerifier,
  type VerifyIdTokenFn,
} from './middleware/auth.js';
import { AppHttpError, errorHandler } from './middleware/errorHandler.js';
import { aiEndpointLimiter, generalApiLimiter } from './middleware/rateLimiter.js';
import { createAgentRouter } from './routes/agent.js';
import { createGitHubRouter } from './routes/github.js';
import { createHealthRouter } from './routes/health.js';
import { createIdentityRouter } from './routes/identity.js';
import { createIntelligenceRouter } from './routes/intelligence.js';
import { createJobsRouter } from './routes/jobs.js';
import { createLearnRouter } from './routes/learn.js';
import { createOpportunitiesRouter } from './routes/opportunities.js';
import { createProfileRouter } from './routes/profile.js';
import { createProjectsRouter } from './routes/projects.js';
import { createRoadmapRouter } from './routes/roadmap.js';
import { HybridAIProvider, type AIProvider } from './services/aiProvider.js';
import { UserScopedCache } from './services/cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AppDependencies {
  env?: AppEnv;
  aiProvider?: AIProvider;
  verifyToken?: VerifyIdTokenFn | null;
  cache?: UserScopedCache;
  clientDistDir?: string;
}

export function createApp(deps: AppDependencies = {}) {
  const env = deps.env ?? loadEnv();
  const aiProvider = deps.aiProvider ?? new HybridAIProvider(env);
  const verifyToken =
    deps.verifyToken !== undefined ? deps.verifyToken : createFirebaseTokenVerifier(env);
  const cache = deps.cache ?? new UserScopedCache({ maxEntries: 250, ttlMs: 60 * 60 * 1000 });

  const app = express();
  app.set('trust proxy', 1);
  app.use(compression());

  const devConnectOrigins =
    env.NODE_ENV === 'production' ? [] : ['http://127.0.0.1:*', 'http://localhost:*'];

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://apis.google.com'],
          frameSrc: ["'self'", 'https://*.firebaseapp.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://*.firebaseio.com',
            'wss://*.firebaseio.com',
            'https://*.firebaseapp.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            ...devConnectOrigins,
          ],
        },
      },
    }),
  );

  const allowedOrigins = env.CLIENT_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    const host = req.headers.host;
    const sameOriginCandidates = host ? [`http://${host}`, `https://${host}`] : [];
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || sameOriginCandidates.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppHttpError(403, 'CORS_FORBIDDEN', 'Origin not allowed by CORS policy.'));
      },
      credentials: false,
    })(req, res, next);
  });

  app.use(express.json({ limit: '256kb' }));
  app.use('/api', generalApiLimiter);

  // Public health check (no sensitive details)
  app.use('/api/health', createHealthRouter({ env, aiProvider, verifyToken }));

  // Authenticated API routes
  const requireAuth = createAuthMiddleware(verifyToken);
  app.use(
    '/api/profile',
    requireAuth,
    aiEndpointLimiter,
    createProfileRouter({ aiProvider, cache }),
  );
  app.use(
    '/api/roadmap',
    requireAuth,
    aiEndpointLimiter,
    createRoadmapRouter({ aiProvider, cache }),
  );
  app.use(
    '/api/projects',
    requireAuth,
    aiEndpointLimiter,
    createProjectsRouter({ aiProvider, cache }),
  );
  app.use('/api/agent', requireAuth, aiEndpointLimiter, createAgentRouter({ aiProvider }));
  app.use('/api/learn', requireAuth, aiEndpointLimiter, createLearnRouter({ aiProvider, cache }));
  app.use(
    '/api/opportunities',
    requireAuth,
    aiEndpointLimiter,
    createOpportunitiesRouter({ aiProvider, cache }),
  );
  app.use(
    '/api/identity',
    requireAuth,
    aiEndpointLimiter,
    createIdentityRouter({ aiProvider, cache }),
  );
  app.use('/api/jobs', requireAuth, aiEndpointLimiter, createJobsRouter({ aiProvider, cache }));
  app.use(
    '/api/intelligence',
    requireAuth,
    aiEndpointLimiter,
    createIntelligenceRouter({ aiProvider, cache }),
  );
  app.use('/api/github', requireAuth, aiEndpointLimiter, createGitHubRouter({ env, cache }));

  // Serve built React SPA in production / unified Cloud Run container
  const clientDistDir = deps.clientDistDir ?? path.resolve(__dirname, '../../client/dist');
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(
      '/assets',
      express.static(path.join(clientDistDir, 'assets'), { maxAge: '30d', immutable: true }),
    );
    app.use(express.static(clientDistDir, { index: false }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandler);
  return { app, env };
}
