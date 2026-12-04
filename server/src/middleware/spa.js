import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

/** Serve the built web client with an index.html fallback. A no-op until the client has been built. */
export function serveClient(app, dir) {
  if (!fs.existsSync(dir)) return;
  app.use('/assets', express.static(path.join(dir, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(dir, { maxAge: 0, index: false }));
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api') || req.path.startsWith('/mcp')) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dir }); // `root` keeps checkouts under dot-directories working
  });
}
