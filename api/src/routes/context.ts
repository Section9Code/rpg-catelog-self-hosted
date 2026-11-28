import type { Db } from 'mongodb';
import type { AppConfig } from '../config.js';
import type { FileStore } from '../lib/files.js';
import type { ModuleRepository } from '../services/module-repository.js';

/** Everything a router needs, passed in so tests can supply their own. */
export interface RouteContext {
  db: Db;
  config: AppConfig;
  files: FileStore;
  modules: ModuleRepository;
}
