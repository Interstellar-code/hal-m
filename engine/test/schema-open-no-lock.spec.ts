// mnemosyne change 41 (engine/UPSTREAM.md): opening a current bank only reads, so it never waits for
// another process's write lock; an old working-memory trigger is replaced; WAL commits sync as NORMAL.
// Real temporary store files.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { openDatabase } from "../src/db";
import { initBeam } from "../src/core/beam/schema";
import { tempStore } from "./helpers";

let store: ReturnType<typeof tempStore>;
beforeEach(() => {
	store = tempStore();
});
afterEach(() => store.dispose());

const triggerSql = (db: ReturnType<typeof openDatabase>, name: string) =>
	(db.query("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?").get(name) as { sql: string } | null)?.sql;

test("a fresh bank gets its tables and triggers, and a second init changes nothing", () => {
	const db = openDatabase(join(store.dir, "a.db"));
	initBeam(db);
	const before = db.query("PRAGMA data_version").get();
	const names = (db.query("SELECT name FROM sqlite_master ORDER BY name").all() as { name: string }[]).map(r => r.name);
	expect(names).toContain("working_memory");
	expect(names).toContain("wm_ai");
	initBeam(db);
	expect((db.query("SELECT name FROM sqlite_master ORDER BY name").all() as { name: string }[]).map(r => r.name)).toEqual(names);
	expect(db.query("PRAGMA data_version").get()).toEqual(before);
	db.close();
});

test("opening a current bank does not wait for another connection's write lock", () => {
	const path = join(store.dir, "b.db");
	const first = openDatabase(path);
	initBeam(first);
	const writer = openDatabase(path);
	writer.exec("PRAGMA busy_timeout=0");
	writer.run("BEGIN IMMEDIATE");
	const second = openDatabase(path);
	second.exec("PRAGMA busy_timeout=0");
	// With the old DROP TRIGGER + CREATE this raised "database is locked".
	expect(() => initBeam(second)).not.toThrow();
	writer.run("ROLLBACK");
	for (const db of [first, writer, second]) db.close();
});

test("an old wm_ai trigger is replaced by the current one, once", () => {
	const db = openDatabase(join(store.dir, "c.db"));
	initBeam(db);
	const current = triggerSql(db, "wm_ai");
	db.run("DROP TRIGGER wm_ai");
	db.run("CREATE TRIGGER wm_ai AFTER INSERT ON working_memory BEGIN SELECT 1; END");
	expect(triggerSql(db, "wm_ai")).not.toBe(current);
	initBeam(db);
	expect(triggerSql(db, "wm_ai")).toBe(current);
	db.close();
});

test("file stores open in WAL mode with synchronous NORMAL; query_only is left off", () => {
	const db = openDatabase(join(store.dir, "d.db"));
	initBeam(db);
	expect((db.query("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
	expect((db.query("PRAGMA synchronous").get() as { synchronous: number }).synchronous).toBe(1);
	expect((db.query("PRAGMA query_only").get() as { query_only: number }).query_only).toBe(0);
	db.close();
});
