import * as migration_20261212_185104_baseline from './20261212_185104_baseline';

export const migrations = [
  {
    up: migration_20261212_185104_baseline.up,
    down: migration_20261212_185104_baseline.down,
    name: '20261212_185104_baseline'
  },
];
