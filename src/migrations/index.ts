import * as migration_20261210_203222_pay_01 from './20261210_203222_pay_01';

export const migrations = [
  {
    up: migration_20261210_203222_pay_01.up,
    down: migration_20261210_203222_pay_01.down,
    name: '20261210_203222_pay_01'
  },
];
