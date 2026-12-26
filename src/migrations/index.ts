import * as migration_20261212_185104_baseline from './20261212_185104_baseline';
import * as migration_20261213_142213_b04_audit_lock_relations from './20261213_142213_b04_audit_lock_relations';
import * as migration_20261215_024342_t26 from './20261215_024342_t26';
import * as migration_20261216_172600_new from './20261216_172600_new';
import * as migration_20261216_185841_email_notifications from './20261216_185841_email_notifications';
import * as migration_20261216_204948_email_notifications_flood from './20261216_204948_email_notifications_flood';
import * as migration_20261217_172219_perm_mngr_migrate from './20261217_172219_perm_mngr_migrate';
import * as migration_20261217_205503_storage_settings from './20261217_205503_storage_settings';
import * as migration_20261217_235905_staff_approvals from './20261217_235905_staff_approvals';
import * as migration_20261218_003715_obs_error_events from './20261218_003715_obs_error_events';
import * as migration_20261218_011859_product_collections from './20261218_011859_product_collections';
import * as migration_20261218_015202_footer_copyright from './20261218_015202_footer_copyright';
import * as migration_20261218_021636_custom_css from './20261218_021636_custom_css';
import * as migration_20261220_075714_emergency_status from './20261220_075714_emergency_status';
import * as migration_20261220_215333_seo_fields from './20261220_215333_seo_fields';
import * as migration_20261220_215946_seo_page_fields from './20261220_215946_seo_page_fields';
import * as migration_20261220_224122_drafts_versions from './20261220_224122_drafts_versions';
import * as migration_20261220_231500_backfill_versions from './20261220_231500_backfill_versions';
import * as migration_20261220_233515_site_icon from './20261220_233515_site_icon';
import * as migration_20261221_074156_twitter_handle from './20261221_074156_twitter_handle';
import * as migration_20261226_160321_restock_requests from './20261226_160321_restock_requests';
import * as migration_20261226_161604_restock_form_text from './20261226_161604_restock_form_text';
import * as migration_20261226_162356_restock_email_template from './20261226_162356_restock_email_template';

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
    name: '20261216_204948_email_notifications_flood',
  },
  {
    up: migration_20261217_172219_perm_mngr_migrate.up,
    down: migration_20261217_172219_perm_mngr_migrate.down,
    name: '20261217_172219_perm_mngr_migrate',
  },
  {
    up: migration_20261217_205503_storage_settings.up,
    down: migration_20261217_205503_storage_settings.down,
    name: '20261217_205503_storage_settings',
  },
  {
    up: migration_20261217_235905_staff_approvals.up,
    down: migration_20261217_235905_staff_approvals.down,
    name: '20261217_235905_staff_approvals',
  },
  {
    up: migration_20261218_003715_obs_error_events.up,
    down: migration_20261218_003715_obs_error_events.down,
    name: '20261218_003715_obs_error_events',
  },
  {
    up: migration_20261218_011859_product_collections.up,
    down: migration_20261218_011859_product_collections.down,
    name: '20261218_011859_product_collections',
  },
  {
    up: migration_20261218_015202_footer_copyright.up,
    down: migration_20261218_015202_footer_copyright.down,
    name: '20261218_015202_footer_copyright',
  },
  {
    up: migration_20261218_021636_custom_css.up,
    down: migration_20261218_021636_custom_css.down,
    name: '20261218_021636_custom_css',
  },
  {
    up: migration_20261220_075714_emergency_status.up,
    down: migration_20261220_075714_emergency_status.down,
    name: '20261220_075714_emergency_status',
  },
  {
    up: migration_20261220_215333_seo_fields.up,
    down: migration_20261220_215333_seo_fields.down,
    name: '20261220_215333_seo_fields',
  },
  {
    up: migration_20261220_215946_seo_page_fields.up,
    down: migration_20261220_215946_seo_page_fields.down,
    name: '20261220_215946_seo_page_fields',
  },
  {
    up: migration_20261220_224122_drafts_versions.up,
    down: migration_20261220_224122_drafts_versions.down,
    name: '20261220_224122_drafts_versions',
  },
  {
    up: migration_20261220_231500_backfill_versions.up,
    down: migration_20261220_231500_backfill_versions.down,
    name: '20261220_231500_backfill_versions',
  },
  {
    up: migration_20261220_233515_site_icon.up,
    down: migration_20261220_233515_site_icon.down,
    name: '20261220_233515_site_icon',
  },
  {
    up: migration_20261221_074156_twitter_handle.up,
    down: migration_20261221_074156_twitter_handle.down,
    name: '20261221_074156_twitter_handle',
  },
  {
    up: migration_20261226_160321_restock_requests.up,
    down: migration_20261226_160321_restock_requests.down,
    name: '20261226_160321_restock_requests',
  },
  {
    up: migration_20261226_161604_restock_form_text.up,
    down: migration_20261226_161604_restock_form_text.down,
    name: '20261226_161604_restock_form_text',
  },
  {
    up: migration_20261226_162356_restock_email_template.up,
    down: migration_20261226_162356_restock_email_template.down,
    name: '20261226_162356_restock_email_template'
  },
];
