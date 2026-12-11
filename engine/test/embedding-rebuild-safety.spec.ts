// mnemosyne changes 51 to 53 (engine/UPSTREAM.md): a model change embeds the whole corpus before it replaces
// any stored vector; a late vector never overwrites a newer text or revives a deleted memory; dense search
// ignores vectors of another model; a local encoder is cached per model. Real temporary stores; only the
// embedding provider is a fake.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BeamMemory } from "../src/core/beam";
import { insertLiveEmbeddings } from "../src/core/beam/helpers";
import { reconcileEmbeddingModel } from "../src/core/beam/store";
import { resetEmbeddingProviderForTests, setEmbeddingProviderForTests } from "../src/core/embeddings";
import { tempStore } from "./helpers";

const OLD = "old-model";
const NEW = "new-model";
const savedEnv = { ...process.env };

let store: ReturnType<typeof tempStore>;
let failing = false;
let calls = 0;
beforeEach(() => {
	store = tempStore();
	failing = false;
	calls = 0;
	process.env.MNEMOPI_NO_EMBEDDINGS = "";
	process.env.MNEMOPI_PROACTIVE_LINKING = "0";
	process.env.MNEMOPI_EMBEDDING_MODEL = NEW;
	setEmbeddingProviderForTests({
		embed: async texts => {
			calls++;
			if (failing) throw new Error("provider down");
			return [texts.map(t => [t.length, 1, 0])];
		},
	});
});
afterEach(() => {
	resetEmbeddingProviderForTests();
	process.env.MNEMOPI_NO_EMBEDDINGS = savedEnv.MNEMOPI_NO_EMBEDDINGS ?? "1";
	if (savedEnv.MNEMOPI_EMBEDDING_MODEL === undefined) delete process.env.MNEMOPI_EMBEDDING_MODEL;
	store.dispose();
});

const vectors = (beam: BeamMemory) =>
	beam.db.query("SELECT memory_id, model FROM memory_embeddings ORDER BY memory_id").all() as { memory_id: string; model: string | null }[];

async function seeded(name: string, count = 3) {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, `${name}.db`) });
	const ids = Array.from({ length: count }, (_, i) => beam.remember(`memory number ${i} about the deploy`, { source: "imported", scope: "global" }));
	await beam.flushExtractions();
	beam.db.run("DELETE FROM memory_embeddings");
	for (const id of ids) beam.db.run("INSERT INTO memory_embeddings(memory_id, embedding_json, model) VALUES (?, '[1,2]', ?)", [id, OLD]);
	return { beam, ids };
}

describe("a model change", () => {
	test("replaces every stale vector with a new-model one once the whole corpus embedded", async () => {
		const { beam, ids } = await seeded("ok");
		try {
			reconcileEmbeddingModel(beam);
			await beam.flushExtractions();
			expect(vectors(beam)).toEqual(ids.slice().sort().map(id => ({ memory_id: id, model: NEW })));
		} finally {
			beam.close();
		}
	});

	test("keeps the old vectors when the provider does not answer", async () => {
		const { beam, ids } = await seeded("down");
		try {
			failing = true;
			reconcileEmbeddingModel(beam);
			await beam.flushExtractions();
			expect(vectors(beam)).toEqual(ids.slice().sort().map(id => ({ memory_id: id, model: OLD })));
		} finally {
			beam.close();
		}
	});

	test("keeps the old vectors when a later batch fails, and nothing is half replaced", async () => {
		const { beam, ids } = await seeded("partial", 300); // more than one rebuild batch (128)
		try {
			let seen = 0;
			setEmbeddingProviderForTests({
				embed: async texts => {
					seen++;
					if (seen > 2) throw new Error("rate limited"); // probe + first batch pass, the second fails
					return [texts.map(t => [t.length, 1, 0])];
				},
			});
			reconcileEmbeddingModel(beam);
			await beam.flushExtractions();
			const rows = vectors(beam);
			expect(rows).toHaveLength(ids.length);
			expect(rows.every(r => r.model === OLD)).toBe(true);
		} finally {
			beam.close();
		}
	});

	test("a vector stamped under the new model while it ran survives the replacement", async () => {
		const { beam, ids } = await seeded("concurrent");
		try {
			beam.db.run("UPDATE memory_embeddings SET model = ?, embedding_json = '[9,9]' WHERE memory_id = ?", [NEW, ids[0]]);
			reconcileEmbeddingModel(beam);
			await beam.flushExtractions();
			const kept = beam.db.query("SELECT model FROM memory_embeddings WHERE memory_id = ?").get(ids[0]) as { model: string };
			expect(kept.model).toBe(NEW);
			expect(vectors(beam).every(r => r.model === NEW)).toBe(true);
		} finally {
			beam.close();
		}
	});

	test("a row with no text id is skipped, not fatal, and the others still embed", async () => {
		const { beam, ids } = await seeded("badrow");
		try {
			beam.db.run("DROP TRIGGER IF EXISTS wm_ai");
			beam.db.run("INSERT INTO working_memory(id, content, source, timestamp, session_id) VALUES (NULL, 'orphan row', 'imported', '2026-01-01', 'o1')");
			reconcileEmbeddingModel(beam);
			await beam.flushExtractions();
			expect(vectors(beam).map(r => r.memory_id)).toEqual(ids.slice().sort());
		} finally {
			beam.close();
		}
	});
});

test("an interrupted rebuild resumes: live memories missing a new-model vector are embedded", async () => {
	const { beam, ids } = await seeded("resume");
	try {
		beam.db.run("UPDATE memory_embeddings SET model = ?", [NEW]);
		beam.db.run("DELETE FROM memory_embeddings WHERE memory_id = ?", [ids[1]]);
		// An unrelated vector row with no memory_id must not hide the missing one (NOT IN would).
		beam.db.run("DROP TABLE memory_embeddings");
		beam.db.run("CREATE TABLE memory_embeddings (memory_id TEXT, embedding_json TEXT, model TEXT)");
		beam.db.run("INSERT INTO memory_embeddings VALUES (?, '[1]', ?)", [ids[0], NEW]);
		beam.db.run("INSERT INTO memory_embeddings VALUES (NULL, '[1]', ?)", [NEW]);
		beam.db.run("INSERT INTO memory_embeddings VALUES (?, '[1]', ?)", [ids[2], NEW]);
		reconcileEmbeddingModel(beam);
		await beam.flushExtractions();
		const embedded = (beam.db.query("SELECT memory_id FROM memory_embeddings WHERE memory_id IS NOT NULL").all() as { memory_id: string }[]).map(r => r.memory_id);
		expect(embedded).toContain(ids[1]);
	} finally {
		beam.close();
	}
});

describe("a late vector from a slow embed() call", () => {
	test("is dropped when the memory's text changed after the call started", async () => {
		const { beam, ids } = await seeded("late-edit", 1);
		try {
			const staged = [{ memoryId: ids[0]!, content: "memory number 0 about the deploy", json: "[1]" }];
			beam.db.run("UPDATE working_memory SET content = 'now it says something else' WHERE id = ?", [ids[0]]);
			beam.db.run("DELETE FROM memory_embeddings");
			expect(insertLiveEmbeddings(beam.db, staged, NEW)).toBe(0);
			expect(vectors(beam)).toEqual([]);
		} finally {
			beam.close();
		}
	});

	test("is dropped when the memory was deleted or superseded", async () => {
		const { beam, ids } = await seeded("late-gone", 2);
		try {
			beam.db.run("DELETE FROM memory_embeddings");
			beam.db.run("DELETE FROM working_memory WHERE id = ?", [ids[0]]);
			beam.db.run("UPDATE working_memory SET superseded_by = 'newer' WHERE id = ?", [ids[1]]);
			const staged = ids.map((memoryId, i) => ({ memoryId, content: `memory number ${i} about the deploy`, json: "[1]" }));
			expect(insertLiveEmbeddings(beam.db, staged, NEW)).toBe(0);
		} finally {
			beam.close();
		}
	});

	test("is written when the memory is live and its text still matches (embed_text wins over content)", async () => {
		const { beam, ids } = await seeded("late-ok", 1);
		try {
			beam.db.run("DELETE FROM memory_embeddings");
			beam.db.run("UPDATE working_memory SET embed_text = 'the embedded form' WHERE id = ?", [ids[0]]);
			expect(insertLiveEmbeddings(beam.db, [{ memoryId: ids[0]!, content: "the embedded form", json: "[1]" }], NEW)).toBe(1);
			expect(insertLiveEmbeddings(beam.db, [{ memoryId: ids[0]!, content: "memory number 0 about the deploy", json: "[1]" }], NEW)).toBe(0);
		} finally {
			beam.close();
		}
	});
});

describe("every write path still gets its vector under the stricter guard", () => {
	test("remember, remember with embed text, a re-save, a batch and an update all end up embedded", async () => {
		const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "paths.db") });
		try {
			const plain = beam.remember("plain note about the deploy pipeline", { source: "imported", scope: "global" });
			const withText = beam.remember("long transcript of a conversation about releases", {
				source: "imported",
				scope: "global",
				embedText: "releases conversation",
			} as never);
			const batch = beam.rememberBatch([{ content: "batch item one about caching" }, { content: "batch item two about queues" }]);
			const updated = beam.remember("a note that will change", { source: "imported", scope: "global" });
			await beam.flushExtractions();
			beam.updateWorking(updated, "a note that has now changed");
			await beam.flushExtractions();
			const embedded = new Set((beam.db.query("SELECT memory_id FROM memory_embeddings").all() as { memory_id: string }[]).map(r => r.memory_id));
			for (const id of [plain, withText, ...batch, updated]) expect(embedded.has(id)).toBe(true);
			const model = (beam.db.query("SELECT model FROM memory_embeddings WHERE memory_id = ?").get(updated) as { model: string }).model;
			expect(model).toBe(NEW);
		} finally {
			beam.close();
		}
	});

	test("sleep's episodic summary is embedded", async () => {
		const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "sleep.db") });
		try {
			const id = beam.remember("an old note about the deploy to summarize", { source: "imported" });
			beam.db.run("UPDATE working_memory SET timestamp = '2020-01-01T00:00:00.000Z' WHERE id = ?", [id]);
			await beam.flushExtractions();
			beam.sleep();
			await beam.flushExtractions();
			const ep = beam.db.query("SELECT id FROM episodic_memory ORDER BY rowid DESC LIMIT 1").get() as { id: string };
			const has = beam.db.query("SELECT 1 FROM memory_embeddings WHERE memory_id = ?").get(ep.id);
			expect(has).not.toBeNull();
		} finally {
			beam.close();
		}
	});
});
