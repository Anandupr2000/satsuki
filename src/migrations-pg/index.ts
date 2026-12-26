import * as migration_20261217_192534_baseline_pg from './20261217_192534_baseline_pg';
import * as migration_20261217_205507_storage_settings_pg from './20261217_205507_storage_settings_pg';
import * as migration_20261217_235928_staff_approvals_pg from './20261217_235928_staff_approvals_pg';
import * as migration_20261218_003720_obs_error_events_pg from './20261218_003720_obs_error_events_pg';
import * as migration_20261218_011905_product_collections_pg from './20261218_011905_product_collections_pg';
import * as migration_20261218_015207_footer_copyright_pg from './20261218_015207_footer_copyright_pg';
import * as migration_20261218_021642_custom_css_pg from './20261218_021642_custom_css_pg';
import * as migration_20261220_075743_emergency_status_pg from './20261220_075743_emergency_status_pg';
import * as migration_20261220_215320_seo_fields_pg from './20261220_215320_seo_fields_pg';
import * as migration_20261220_215931_seo_page_fields_pg from './20261220_215931_seo_page_fields_pg';
import * as migration_20261220_224204_drafts_versions_pg from './20261220_224204_drafts_versions_pg';
import * as migration_20261220_231500_backfill_versions_pg from './20261220_231500_backfill_versions_pg';
import * as migration_20261220_233520_site_icon_pg from './20261220_233520_site_icon_pg';
import * as migration_20261221_074156_twitter_handle_pg from './20261221_074156_twitter_handle_pg';
import * as migration_20261226_160326_restock_requests_pg from './20261226_160326_restock_requests_pg';
import * as migration_20261226_161610_restock_form_text_pg from './20261226_161610_restock_form_text_pg';
import * as migration_20261226_162402_restock_email_template_pg from './20261226_162402_restock_email_template_pg';

export const migrations = [
  {
    up: migration_20261217_192534_baseline_pg.up,
    down: migration_20261217_192534_baseline_pg.down,
    name: '20261217_192534_baseline_pg',
  },
  {
    up: migration_20261217_205507_storage_settings_pg.up,
    down: migration_20261217_205507_storage_settings_pg.down,
    name: '20261217_205507_storage_settings_pg',
  },
  {
    up: migration_20261217_235928_staff_approvals_pg.up,
    down: migration_20261217_235928_staff_approvals_pg.down,
    name: '20261217_235928_staff_approvals_pg',
  },
  {
    up: migration_20261218_003720_obs_error_events_pg.up,
    down: migration_20261218_003720_obs_error_events_pg.down,
    name: '20261218_003720_obs_error_events_pg',
  },
  {
    up: migration_20261218_011905_product_collections_pg.up,
    down: migration_20261218_011905_product_collections_pg.down,
    name: '20261218_011905_product_collections_pg',
  },
  {
    up: migration_20261218_015207_footer_copyright_pg.up,
    down: migration_20261218_015207_footer_copyright_pg.down,
    name: '20261218_015207_footer_copyright_pg',
  },
  {
    up: migration_20261218_021642_custom_css_pg.up,
    down: migration_20261218_021642_custom_css_pg.down,
    name: '20261218_021642_custom_css_pg',
  },
  {
    up: migration_20261220_075743_emergency_status_pg.up,
    down: migration_20261220_075743_emergency_status_pg.down,
    name: '20261220_075743_emergency_status_pg',
  },
  {
    up: migration_20261220_215320_seo_fields_pg.up,
    down: migration_20261220_215320_seo_fields_pg.down,
    name: '20261220_215320_seo_fields_pg',
  },
  {
    up: migration_20261220_215931_seo_page_fields_pg.up,
    down: migration_20261220_215931_seo_page_fields_pg.down,
    name: '20261220_215931_seo_page_fields_pg',
  },
  {
    up: migration_20261220_224204_drafts_versions_pg.up,
    down: migration_20261220_224204_drafts_versions_pg.down,
    name: '20261220_224204_drafts_versions_pg',
  },
  {
    up: migration_20261220_231500_backfill_versions_pg.up,
    down: migration_20261220_231500_backfill_versions_pg.down,
    name: '20261220_231500_backfill_versions_pg',
  },
  {
    up: migration_20261220_233520_site_icon_pg.up,
    down: migration_20261220_233520_site_icon_pg.down,
    name: '20261220_233520_site_icon_pg',
  },
  {
    up: migration_20261221_074156_twitter_handle_pg.up,
    down: migration_20261221_074156_twitter_handle_pg.down,
    name: '20261221_074156_twitter_handle_pg',
  },
  {
    up: migration_20261226_160326_restock_requests_pg.up,
    down: migration_20261226_160326_restock_requests_pg.down,
    name: '20261226_160326_restock_requests_pg',
  },
  {
    up: migration_20261226_161610_restock_form_text_pg.up,
    down: migration_20261226_161610_restock_form_text_pg.down,
    name: '20261226_161610_restock_form_text_pg',
  },
  {
    up: migration_20261226_162402_restock_email_template_pg.up,
    down: migration_20261226_162402_restock_email_template_pg.down,
    name: '20261226_162402_restock_email_template_pg'
  },
];
