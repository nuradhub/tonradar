#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0aaaa9ad533e48d2725c8a32f91a65cb3761d1a449b05bc7297f2cfa4e63e172/contract';
import endContract from '../../snapshots/0aaaa9ad533e48d2725c8a32f91a65cb3761d1a449b05bc7297f2cfa4e63e172/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ffb96427ce5f6167348580d67bb1540d1eb0344bed5a5b445a90457d85a772a5/contract';
import startContract from '../../snapshots/ffb96427ce5f6167348580d67bb1540d1eb0344bed5a5b445a90457d85a772a5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'exchange_pair',
        column: col('isNewCoin', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
