import * as migration_20261212_185104_baseline from './20261212_185104_baseline';
import * as migration_20261213_142213_b04_audit_lock_relations from './20261213_142213_b04_audit_lock_relations';
import * as migration_20261215_024342_t26 from './20261215_024342_t26';

export const migrations = [
  {
    up: migration_20261212_185104_baseline.up,
    down: migration_20261212_185104_baseline.down,
    name: '20261212_185104_baseline',
  },
  {
    up: migration_20261213_142213_b04_audit_lock_relations.up,
    down: migration_20261213_142213_b04_audit_lock_relations.down,
    name: '20261213_142213_b04_audit_lock_relations',
  },
  {
    up: migration_20261215_024342_t26.up,
    down: migration_20261215_024342_t26.down,
    name: '20261215_024342_t26'
  },
];
