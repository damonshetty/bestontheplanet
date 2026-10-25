import * as migration_20261024_094312_initial from './20261024_094312_initial';
import * as migration_20261024_191500_people_born_on from './20261024_191500_people_born_on';

export const migrations = [
  {
    up: migration_20261024_094312_initial.up,
    down: migration_20261024_094312_initial.down,
    name: '20261024_094312_initial'
  },
  {
    up: migration_20261024_191500_people_born_on.up,
    down: migration_20261024_191500_people_born_on.down,
    name: '20261024_191500_people_born_on'
  },
];
