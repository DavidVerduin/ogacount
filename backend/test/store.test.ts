import { openDb } from '../src/adapters/sqlite/db.ts';
import { sqliteStore } from '../src/adapters/sqlite/store.ts';
import { storeSuite } from '../../core/test/suite.ts';

storeSuite('SQLite', () => sqliteStore(openDb(':memory:')));
