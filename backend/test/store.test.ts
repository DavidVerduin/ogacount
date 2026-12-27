import { openDb } from '../src/adapters/sqlite/db.ts';
import { sqliteStore } from '../src/adapters/sqlite/store.ts';
import { sqliteUsage } from '../src/adapters/sqlite/usage.ts';
import { storeSuite, usageSuite } from '../../core/test/suite.ts';

storeSuite('SQLite', () => sqliteStore(openDb(':memory:')));
usageSuite('SQLite', () => sqliteUsage(openDb(':memory:')));
