#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0aaaa9ad533e48d2725c8a32f91a65cb3761d1a449b05bc7297f2cfa4e63e172/contract';
import startContract from '../../snapshots/0aaaa9ad533e48d2725c8a32f91a65cb3761d1a449b05bc7297f2cfa4e63e172/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6f2a53b90589478505fc1f9eb9656695caf78c04e7c36c1337f768e38af390b5/contract';
import endContract from '../../snapshots/6f2a53b90589478505fc1f9eb9656695caf78c04e7c36c1337f768e38af390b5/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'report',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('reason', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('reporterTgId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('flagNote', 'character varying(300)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 300 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('isFlagged', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('isVerified', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'project',
        column: col('reportCount', 'int4', {
          notNull: true,
          default: lit(0),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'report',
        constraint: 'report_projectId_reporterTgId_key',
        columns: ['projectId', 'reporterTgId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
