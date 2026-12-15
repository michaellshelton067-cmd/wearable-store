import * as migration_20261214_032822_initial from './20261214_032822_initial';
import * as migration_20261215_103514_brand_settings from './20261215_103514_brand_settings';

export const migrations = [
  {
    up: migration_20261214_032822_initial.up,
    down: migration_20261214_032822_initial.down,
    name: '20261214_032822_initial',
  },
  {
    up: migration_20261215_103514_brand_settings.up,
    down: migration_20261215_103514_brand_settings.down,
    name: '20261215_103514_brand_settings'
  },
];
