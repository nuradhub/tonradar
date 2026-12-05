#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/40c769335c4e45ee7534948bc0251dcc0a2e636614ab2b4000a6e1cd68672923/contract';
import endContract from '../../snapshots/40c769335c4e45ee7534948bc0251dcc0a2e636614ab2b4000a6e1cd68672923/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6f2a53b90589478505fc1f9eb9656695caf78c04e7c36c1337f768e38af390b5/contract';
import startContract from '../../snapshots/6f2a53b90589478505fc1f9eb9656695caf78c04e7c36c1337f768e38af390b5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('change24h', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('lastPrice', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('marketExchange', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('marketQuote', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('marketSymbol', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('priceUpdatedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('volume24h', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
