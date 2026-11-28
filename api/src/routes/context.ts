import type { Db } from 'mongodb';
import type { AppConfig } from '../config.js';
import type { FileStore } from '../lib/files.js';
import type { ModuleRepository } from '../services/module-repository.js';
import type { LibraryRepository } from '../services/library-repository.js';
import type { Pipeline } from '../pipeline/pipeline.js';
import type { SourceRepository } from '../services/source-repository.js';
import type { SourceSync } from '../sources/sync.js';

/** Everything a router needs, passed in so tests can supply their own. */
export interface RouteContext {
  db: Db;
  config: AppConfig;
  files: FileStore;
  modules: ModuleRepository;
  library: LibraryRepository;
  pipeline: Pipeline;
  sources: SourceRepository;
  sync: SourceSync;
}
