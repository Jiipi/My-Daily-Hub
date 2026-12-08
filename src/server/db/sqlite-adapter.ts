import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export interface HubQueryMeta {
  changes?: number;
  last_row_id?: number | bigint;
}

export interface HubAllResult<T = Record<string, unknown>> {
  results: T[];
  success: true;
  meta: HubQueryMeta;
}

export interface HubRunResult {
  success: true;
  meta: HubQueryMeta;
}

export interface HubPreparedStatement {
  bind(...values: unknown[]): HubPreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<HubAllResult<T>>;
  run(): Promise<HubRunResult>;
}

export interface HubDatabase {
  prepare(sql: string): HubPreparedStatement;
  batch<T = Record<string, unknown>>(statements: HubPreparedStatement[]): Promise<HubAllResult<T>[]>;
  close?(): void;
}

function normalizeParam(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return value;
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return String(value);
}

function sqlReturnsRows(sql: string): boolean {
  const trimmed = sql.trimStart();
  if (/^(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(trimmed)) {
    return true;
  }
  return /\bRETURNING\b/i.test(trimmed);
}

class SqlitePreparedStatement implements HubPreparedStatement {
  readonly #db: DatabaseSync;
  readonly #sql: string;
  readonly #params: SQLInputValue[];

  constructor(db: DatabaseSync, sql: string, params: SQLInputValue[] = []) {
    this.#db = db;
    this.#sql = sql;
    this.#params = params;
  }

  bind(...values: unknown[]): HubPreparedStatement {
    return new SqlitePreparedStatement(
      this.#db,
      this.#sql,
      values.map(normalizeParam)
    );
  }

  executeSyncForBatch<T = Record<string, unknown>>(): HubAllResult<T> {
    const stmt = this.#db.prepare(this.#sql);
    if (sqlReturnsRows(this.#sql)) {
      const rows = stmt.all(...this.#params) as T[];
      return { results: rows, success: true, meta: {} };
    }
    const info = stmt.run(...this.#params);
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: info.lastInsertRowid
      }
    };
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.#db.prepare(this.#sql);
    const row = stmt.get(...this.#params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) {
      return (row[colName] as T) ?? null;
    }
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<HubAllResult<T>> {
    const stmt = this.#db.prepare(this.#sql);
    const rows = stmt.all(...this.#params) as T[];
    return { results: rows, success: true, meta: {} };
  }

  async run(): Promise<HubRunResult> {
    const stmt = this.#db.prepare(this.#sql);
    const info = stmt.run(...this.#params);
    return {
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: info.lastInsertRowid
      }
    };
  }
}

export function createSqliteDatabase(dbPath: string): HubDatabase & { close(): void } {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  return {
    prepare(sql: string): HubPreparedStatement {
      return new SqlitePreparedStatement(db, sql);
    },

    async batch<T = Record<string, unknown>>(
      statements: HubPreparedStatement[]
    ): Promise<HubAllResult<T>[]> {
      if (statements.length === 0) return [];
      const results: HubAllResult<T>[] = [];
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const stmt of statements) {
          if (stmt instanceof SqlitePreparedStatement) {
            results.push(stmt.executeSyncForBatch<T>());
          } else {
            results.push(await stmt.all<T>());
          }
        }
        db.exec('COMMIT');
        return results;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback failure if transaction was already aborted
        }
        throw err;
      }
    },

    close(): void {
      db.close();
    }
  };
}
