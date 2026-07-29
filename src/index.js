/**
 * @file index.js
 * @description Точка входа в приложение Digital Farmer v3.0
 */

import { Bootstrap } from './core/Bootstrap.js';

Bootstrap.start().catch((err) => {
  console.error('[Fatal Startup Error]', err);
  process.exit(1);
});

