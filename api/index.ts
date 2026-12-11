import express from 'express';
import { apiRouter } from '../src/server/routes/api.ts';

const app = express();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
