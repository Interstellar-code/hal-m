// mnemosyne changes 42 and 43 (engine/UPSTREAM.md): a memory keeps at most MAX_LINKS_PER_TYPE links of each
// type, links only reach live memories, and compactLinks trims older over-linked sources in budgeted slices.
// Real temporary stores.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { BeamMemory } from "../src/core/beam";
import { EpisodicGraph, MAX_LINKS_PER_TYPE } from "../src/core/episodic-graph";
import { tempStore } from "./helpers";

process.env.MNEMOPI_NO_EMBEDDINGS = "1";
process.env.MNEMOPI_PROACTIVE_LINKING = "1";

let store: ReturnType<typeof tempStore>;
beforeEach(() => {
	store = tempStore();
});
afterEach(() => store.dispose());

const linkCounts = (beam: BeamMemory, source: string) =>
	Object.fromEntries(
		(
			beam.db
				.query(
					"SELECT edge_type, COUNT(*) AS n FROM graph_edges WHERE source = ? AND target NOT LIKE 'gist_%' AND edge_type IN ('related_to','references','ctx') GROUP BY edge_type",
				)
				.all(source) as { edge_type: string; n: number }[]
		).map(r => [r.edge_type, r.n]),
	);

test("a memory linked to many similar ones keeps at most MAX_LINKS_PER_TYPE links per type", () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "cap.db") });
	try {
		const ids: string[] = [];
		for (let i = 0; i < 40; i++) {
			ids.push(beam.remember(`The deploy pipeline release ${i} runs migrations before restarting the service`, { source: "imported" }));
		}
		for (const id of ids) {
			for (const n of Object.values(linkCounts(beam, id))) expect(n).toBeLessThanOrEqual(MAX_LINKS_PER_TYPE);
		}
		// The late memories do get links (the cap trims, it does not disable linking).
		expect(linkCounts(beam, ids[39]!).related_to).toBeGreaterThan(0);
		expect(MAX_LINKS_PER_TYPE).toBe(8);
	} finally {
		beam.close();
	}
});

test("links go only to live memories: a retired memory is never a link target", () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "live.db") });
	try {
		const old = beam.remember("The kestrel hovers over the meadow at dawn near the river", { source: "imported" });
		beam.db.run("UPDATE working_memory SET superseded_by = 'newer' WHERE id = ?", [old]);
		const fresh = beam.remember("The kestrel hovers over the meadow at dawn near the river bend", { source: "imported" });
		const targets = (beam.db.query("SELECT target FROM graph_edges WHERE source = ?").all(fresh) as { target: string }[]).map(r => r.target);
		expect(targets).not.toContain(old);
	} finally {
		beam.close();
	}
});

test("compactLinks trims an over-linked legacy source to the strongest links, resumes, and then finishes", () => {
	const graph = new EpisodicGraph({ dbPath: join(store.dir, "compact.db") });
	try {
		const db = graph.db;
		const add = (source: string, target: string, type: string, weight: number) =>
			db.run("INSERT INTO graph_edges (source, target, edge_type, weight, timestamp) VALUES (?, ?, ?, ?, ?)", [
				source,
				target,
				type,
				weight,
				"2026-01-01T00:00:00.000Z",
			]);
		add("m1", "gist_m1", "ctx", 1);
		for (let i = 0; i < 30; i++) add("m1", `t${String(i).padStart(2, "0")}`, "related_to", 0.4 + i / 100);
		for (let i = 0; i < 12; i++) add("m2", `u${i}`, "references", 0.5);
		expect(graph.compactLinks(0)).toBe(false); // zero budget: one source, then stop
		expect(graph.compactLinks(10_000)).toBe(true);
		const related = db.query("SELECT target FROM graph_edges WHERE source = 'm1' AND edge_type = 'related_to' ORDER BY weight DESC").all() as { target: string }[];
		expect(related).toHaveLength(MAX_LINKS_PER_TYPE);
		expect(related[0]!.target).toBe("t29"); // strongest kept
		expect(db.query("SELECT COUNT(*) AS n FROM graph_edges WHERE source = 'm1' AND target = 'gist_m1'").get()).toEqual({ n: 1 });
		expect(db.query("SELECT COUNT(*) AS n FROM graph_edges WHERE source = 'm2'").get()).toEqual({ n: MAX_LINKS_PER_TYPE });
		// Done: a new over-linked source is left alone (the cleanup is one-time), and the call is a key lookup.
		for (let i = 0; i < 12; i++) add("m3", `v${i}`, "related_to", 0.5);
		expect(graph.compactLinks(10_000)).toBe(true);
		expect(db.query("SELECT COUNT(*) AS n FROM graph_edges WHERE source = 'm3'").get()).toEqual({ n: 12 });
	} finally {
		graph.close();
	}
});

test("the edge-type index is gone (it made recall read the whole ctx table) and graph_meta exists", () => {
	const graph = new EpisodicGraph({ dbPath: join(store.dir, "idx.db") });
	try {
		const names = (graph.db.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]).map(r => r.name);
		expect(names).toContain("idx_edges_source");
		expect(names).toContain("idx_edges_target");
		expect(names).not.toContain("idx_edges_type");
		expect(graph.db.query("SELECT COUNT(*) AS n FROM graph_meta").get()).toEqual({ n: 0 });
	} finally {
		graph.close();
	}
});
