// mnemosyne change 54 (engine/UPSTREAM.md): invalidating a working memory also retires the episodic sleep
// summaries built from it; the other memories that summary covered stay recallable through their own rows.
// Real temporary stores.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { BeamMemory } from "../src/core/beam";
import { tempStore } from "./helpers";

process.env.MNEMOPI_NO_EMBEDDINGS = "1";

let store: ReturnType<typeof tempStore>;
beforeEach(() => {
	store = tempStore();
});
afterEach(() => store.dispose());

function slept(beam: BeamMemory, texts: string[]) {
	const ids = texts.map(t => beam.remember(t, { source: "imported", scope: "global" }));
	for (const id of ids) beam.db.run("UPDATE working_memory SET timestamp = '2020-01-01T00:00:00.000Z' WHERE id = ?", [id]);
	beam.sleep();
	const summary = beam.db.query("SELECT id, valid_until, superseded_by, summary_of FROM episodic_memory ORDER BY rowid DESC LIMIT 1").get() as {
		id: string;
		valid_until: string | null;
		superseded_by: string | null;
		summary_of: string;
	};
	return { ids, summary };
}

const episode = (beam: BeamMemory, id: string) =>
	beam.db.query("SELECT valid_until, superseded_by FROM episodic_memory WHERE id = ?").get(id) as { valid_until: string | null; superseded_by: string | null };

test("invalidating a source retires its summary, with the replacement id; recall does not bring its text back", async () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "a.db") });
	try {
		const { ids, summary } = slept(beam, ["the kestrel hovers over the quiet meadow at dusk", "invoices are paid on the fifteenth of each month"]);
		expect(summary.summary_of.split(",")).toEqual(expect.arrayContaining(ids));
		// While its sources are live, recall prefers them and hides the summary they are covered by.
		expect((await beam.recall("kestrel meadow", 10)).map(r => r.id)).not.toContain(summary.id);
		expect(beam.invalidate(ids[0]!, "newer")).toBe(true);
		expect(episode(beam, summary.id).valid_until).not.toBeNull();
		expect(episode(beam, summary.id).superseded_by).toBe("newer");
		expect((await beam.recall("kestrel meadow", 10)).map(r => r.id)).not.toContain(summary.id);
	} finally {
		beam.close();
	}
});

test("the sibling the summary also covered is still recallable through its working row", async () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "b.db") });
	try {
		const { ids } = slept(beam, ["the kestrel hovers over the quiet meadow at dusk", "invoices are paid on the fifteenth of each month"]);
		beam.invalidate(ids[0]!);
		expect((await beam.recall("invoices fifteenth", 10)).map(r => r.id)).toContain(ids[1]);
	} finally {
		beam.close();
	}
});

test("invalidating a memory no summary covers, or one in another session, leaves summaries alone", () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "c.db") });
	try {
		const { summary } = slept(beam, ["the kestrel hovers over the quiet meadow at dusk"]);
		const other = beam.remember("an unrelated note about invoices", { source: "imported", scope: "global" });
		expect(beam.invalidate(other)).toBe(true);
		expect(episode(beam, summary.id).valid_until).toBeNull();
		beam.db.run("UPDATE episodic_memory SET session_id = 'other', scope = 'session' WHERE id = ?", [summary.id]);
		const foreignSource = summary.summary_of.split(",")[0]!;
		beam.invalidate(foreignSource);
		expect(episode(beam, summary.id).valid_until).toBeNull();
	} finally {
		beam.close();
	}
});

test("a source id that is only a prefix of another id does not retire that summary", () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "d.db") });
	try {
		const { summary } = slept(beam, ["the kestrel hovers over the quiet meadow at dusk"]);
		const real = summary.summary_of;
		beam.db.run("UPDATE episodic_memory SET summary_of = ? WHERE id = ?", [`${real}extra`, summary.id]);
		beam.invalidate(real);
		expect(episode(beam, summary.id).valid_until).toBeNull();
	} finally {
		beam.close();
	}
});
