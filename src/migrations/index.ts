import * as migration_20261212_185104_baseline from './20261212_185104_baseline';
import * as migration_20261213_142213_b04_audit_lock_relations from './20261213_142213_b04_audit_lock_relations';
import * as migration_20261215_024342_t26 from './20261215_024342_t26';
import * as migration_20261216_172600_new from './20261216_172600_new';
import * as migration_20261216_185841_email_notifications from './20261216_185841_email_notifications';
import * as migration_20261216_204948_email_notifications_flood from './20261216_204948_email_notifications_flood';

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
    name: '20261215_024342_t26',
  },
  {
    up: migration_20261216_172600_new.up,
    down: migration_20261216_172600_new.down,
    name: '20261216_172600_new',
  },
  {
    up: migration_20261216_185841_email_notifications.up,
    down: migration_20261216_185841_email_notifications.down,
    name: '20261216_185841_email_notifications',
  },
  {
    up: migration_20261216_204948_email_notifications_flood.up,
    down: migration_20261216_204948_email_notifications_flood.down,
    name: '20261216_204948_email_notifications_flood'
  },
];
