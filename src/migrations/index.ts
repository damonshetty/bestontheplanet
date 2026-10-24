import * as migration_20261024_094312_initial from './20261024_094312_initial';

export const migrations = [
  {
    up: migration_20261024_094312_initial.up,
    down: migration_20261024_094312_initial.down,
    name: '20261024_094312_initial'
  },
];
