import * as migration_20261024_094312_initial from './20261024_094312_initial';
import * as migration_20261024_194840_forecast_models from './20261024_194840_forecast_models';

export const migrations = [
  {
    up: migration_20261024_094312_initial.up,
    down: migration_20261024_094312_initial.down,
    name: '20261024_094312_initial',
  },
  {
    up: migration_20261024_194840_forecast_models.up,
    down: migration_20261024_194840_forecast_models.down,
    name: '20261024_194840_forecast_models'
  },
];
