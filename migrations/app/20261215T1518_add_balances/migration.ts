#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/98fa6bd57c043ad6b355a6b76b5f67fead4733c94f58c38a6f59210651f2e395/contract';
import startContract from '../../snapshots/98fa6bd57c043ad6b355a6b76b5f67fead4733c94f58c38a6f59210651f2e395/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d0cfcfa196fd953877687e5c4b59cf982e7bd8f2f46cc9d8a08450df72e679a9/contract';
import endContract from '../../snapshots/d0cfcfa196fd953877687e5c4b59cf982e7bd8f2f46cc9d8a08450df72e679a9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Balance',
        columns: [
          col('asset', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('available', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reserved', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Balance',
        constraint: 'Balance_userId_asset_key',
        columns: ['userId', 'asset'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Balance',
        index: 'Balance_asset_idx_722d5b64',
        columns: ['asset'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Balance',
        index: 'Balance_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Balance',
        foreignKey: {
          name: 'Balance_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
