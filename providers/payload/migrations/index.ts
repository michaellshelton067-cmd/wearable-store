import * as migration_20261214_032822_initial from './20261214_032822_initial';

export const migrations = [
  {
    up: migration_20261214_032822_initial.up,
    down: migration_20261214_032822_initial.down,
    name: '20261214_032822_initial'
  },
];
