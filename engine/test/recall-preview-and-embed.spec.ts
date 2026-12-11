// mnemosyne changes 49 and 50 (engine/UPSTREAM.md): a recall preview of a long memory shows the passage that
// matches the query, and local embeddings run one unpadded text per pass. Real temporary stores.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BeamMemory, clipRecallContent } from "../src/core/beam";
import { unpadded } from "../src/core/embeddings";
import { tempStore } from "./helpers";

process.env.MNEMOPI_NO_EMBEDDINGS = "1";

let store: ReturnType<typeof tempStore>;
beforeEach(() => {
	store = tempStore();
});
afterEach(() => store.dispose());

const filler = (n: number) => "alpha beta gamma delta ".repeat(n);

describe("clipRecallContent", () => {
	test("without a query it keeps the old head preview, 499 characters plus the marker", () => {
		const text = filler(100);
		const clip = clipRecallContent(text, 500);
		expect(clip.content).toBe(`${text.slice(0, 499)}…`);
		expect(clip.truncated).toBe(true);
		expect(clip.fullLength).toBe(text.length);
	});

	test("a short row is returned whole and not marked", () => {
		expect(clipRecallContent("short note", 500)).toEqual({ content: "short note", truncated: false, fullLength: 10 });
	});

	test("with a query it centers on the passage past the head, marks both cut ends, and fits the cap", () => {
		const text = `${filler(100)}the kestrel nests under the old bridge near Zagreb ${filler(100)}`;
		const clip = clipRecallContent(text, 500, "kestrel bridge Zagreb");
		expect(clip.content).toContain("kestrel nests under the old bridge near Zagreb");
		expect(clip.content.startsWith("…")).toBe(true);
		expect(clip.content.endsWith("…")).toBe(true);
		expect(clip.content.length).toBeLessThanOrEqual(500);
		expect(clip.truncated).toBe(true);
		expect(clip.fullLength).toBe(text.length);
	});

	test("with a query matching only the head it keeps the head preview", () => {
		const text = `the kestrel nests here ${filler(100)}`;
		expect(clipRecallContent(text, 500, "kestrel").content).toBe(clipRecallContent(text, 500).content);
	});

	test("a match near the end shows the tail with a leading marker only", () => {
		const text = `${filler(100)}final kestrel`;
		const clip = clipRecallContent(text, 500, "kestrel");
		expect(clip.content.startsWith("…")).toBe(true);
		expect(clip.content.endsWith("final kestrel")).toBe(true);
	});

	test("a cut never splits an emoji", () => {
		const text = `${"😀".repeat(400)} kestrel ${"😀".repeat(400)}`;
		const clip = clipRecallContent(text, 301, "kestrel");
		expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(clip.content)).toBe(false);
	});
});

test("recall shows the matching passage of a long memory, with truncated and full_length set", async () => {
	const beam = new BeamMemory({ sessionId: "o1", dbPath: join(store.dir, "preview.db") });
	try {
		const text = `${filler(100)}the kestrel nests under the old bridge near Zagreb ${filler(100)}`;
		const id = beam.remember(text, { source: "imported", scope: "global" });
		const hit = (await beam.recall("kestrel bridge Zagreb", 5)).find(r => r.id === id);
		expect(hit?.content).toContain("kestrel nests under the old bridge");
		expect(hit?.truncated).toBe(true);
		expect(hit?.full_length).toBe(text.length);
	} finally {
		beam.close();
	}
});

describe("local embeddings run unpadded, one text per pass", () => {
	test("padding is disabled once and each text is its own embed call", async () => {
		const calls: string[][] = [];
		let disabled = 0;
		const encoder = {
			tokenizer: { disablePadding: () => disabled++ },
			async *embed(texts: string[]) {
				calls.push(texts);
				yield texts.map(t => [t.length]);
			},
		};
		const model = unpadded(encoder as never);
		expect(disabled).toBe(1);
		const out: number[][] = [];
		for await (const batch of model.embed(["a", "bb", "ccc"])) out.push(...batch);
		expect(calls).toEqual([["a"], ["bb"], ["ccc"]]);
		expect(out).toEqual([[1], [2], [3]]);
	});
});
