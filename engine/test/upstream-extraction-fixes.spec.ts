// mnemosyne changes 44 to 48 (engine/UPSTREAM.md): extraction and consolidation fixes from upstream 19.x.
// Real temporary stores.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BeamMemory } from "../src/core/beam";
import { EpisodicGraph, extractProperNouns } from "../src/core/episodic-graph";
import { parseExtractedFactCategories } from "../src/core/extraction";
import { clipHead, clipToWindow } from "../src/core/text-window";
import { tempStore } from "./helpers";

process.env.MNEMOPI_NO_EMBEDDINGS = "1";

let store: ReturnType<typeof tempStore>;
beforeEach(() => {
	store = tempStore();
});
afterEach(() => store.dispose());

function versions(content: string): string[] {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "v.db") });
	try {
		beam.extractAndStoreFacts(content);
		return (beam.db.query("SELECT value FROM memoria_facts WHERE fact_type = 'version' ORDER BY id").all() as { value: string }[]).map(r => r.value);
	} finally {
		beam.close();
	}
}

describe("version facts", () => {
	test.each([
		["the total was 12.50 and the ratio 3.9949820000000003", []],
		["the host is 192.168.10.4 today", []],
		["it cost 4.99 at checkout", []],
		["we run version 2.4 in production", ["2.4"]],
		["upgraded to v1.2.3 yesterday", ["v1.2.3"]],
		["release 1.2.3-beta.1 is out", ["1.2.3-beta.1"]],
	])("%p", (content, expected) => {
		expect(versions(content)).toEqual(expected);
	});
});

describe("graph facts and names", () => {
	test("a fact object is a whole word, not a fragment", () => {
		const graph = new EpisodicGraph();
		const is = graph.extractFacts("Drafting is active.", "m1").find(f => f.predicate === "is");
		const has = graph.extractFacts("Tom has an apple.", "m2").find(f => f.predicate === "has");
		graph.db.close();
		expect(is?.object).toBe("active");
		expect(has?.object).toBe("apple");
	});

	test("non-English names are participants and 'tôi' is not the pronoun I", () => {
		expect(extractProperNouns("Hà Nội là thủ đô của Việt Nam")).toEqual(expect.arrayContaining(["Hà Nội"]));
		const graph = new EpisodicGraph();
		const gist = graph.extractGist("Hôm nay tôi đi làm", "m3");
		graph.db.close();
		expect(gist.participants.map(p => p.toLowerCase())).not.toContain("i");
	});
});

test("a plain-line extractor answer keeps up to 20 facts, not 5", () => {
	const lines = Array.from({ length: 25 }, (_, i) => `- Fact number ${i} about the deployment pipeline`).join("\n");
	expect(parseExtractedFactCategories(lines).facts).toHaveLength(20);
});

describe("sleep keeps prose as written", () => {
	function sleepOne(content: string, memoryType: string) {
		const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, `s-${memoryType}.db`) });
		try {
			const id = beam.remember(content, { source: "imported" });
			beam.db.run("UPDATE working_memory SET timestamp = '2020-01-01T00:00:00.000Z', memory_type = ? WHERE id = ?", [memoryType, id]);
			const result = beam.sleep() as { method?: string };
			const episode = beam.db.query("SELECT content FROM episodic_memory ORDER BY rowid DESC LIMIT 1").get() as { content: string } | null;
			return { result, episode: episode?.content ?? "" };
		} finally {
			beam.close();
		}
	}

	test("a prose memory is stored verbatim (commands and punctuation kept) and the method says so", () => {
		const text = "Run `bun test --parallel` before pushing; then deploy to staging, not production!";
		const { result, episode } = sleepOne(text, "context");
		expect(episode).toContain(text);
		expect(result.method).toBe("verbatim");
	});

	test("a multi-line memory is never rewritten, even when typed as a fact", () => {
		const text = "Line one of the note.\nLine two, with `code` and punctuation!";
		const { episode } = sleepOne(text, "fact");
		expect(episode).toContain(text);
	});
});

describe("clipping never splits a surrogate pair", () => {
	const text = "ab😀cd";
	test("clipHead", () => {
		expect(clipHead(text, 3)).toBe("ab");
		expect(clipHead(text, 4)).toBe("ab😀");
		expect(clipHead(text, 0)).toBe("");
	});
	test("clipToWindow output has no lone surrogate", () => {
		const long = `${"x".repeat(100)}😀${"y".repeat(100)}😀${"z".repeat(100)}`;
		for (const max of [40, 41, 42, 120, 121, 122, 123]) {
			const out = clipToWindow(long, max);
			expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(out)).toBe(false);
		}
	});
});
