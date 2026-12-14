import test from "node:test";
import assert from "node:assert/strict";
import { fetchModels, normalize, rank } from "./update-data.mjs";
const model = (slug, index = 50, input = 0, output = 4) => ({
  slug, name: slug, evaluations: { artificial_analysis_intelligence_index: index },
  pricing: { price_1m_input_tokens: input, price_1m_output_tokens: output },
});
const response = (page, data, tier = "free") => Response.json({
  tier, data, intelligence_index_version: 5,
  pagination: { page, total_pages: 2, has_more: page === 1 },
});

test("lê todas as páginas e não confunde zero com ausente", async () => {
  const calls = [];
  const data = await fetchModels("fixture", { request: async (url, opts) => {
    assert.equal(url.pathname, "/api/v2/language/models/free");
    assert.equal(opts.headers["x-api-key"], "fixture");
    const page = Number(url.searchParams.get("page"));
    calls.push(page);
    return response(page, page === 1 ? [model("caro", 52, 8, 8)] : [model("equilibrado"), model("sem-índice", null)]);
  } });
  assert.deepEqual(calls, [1, 2]);
  assert.equal(data.models.length, 2);
  assert.equal(rank(data)[0].name, "equilibrado");
  assert.equal(rank(data)[0].blendedPrice, 1);
});

test("falha na página 2 sem retornar dados parciais", async () => {
  await assert.rejects(fetchModels("fixture", { request: async (url) =>
    url.searchParams.get("page") === "1" ? response(1, [model("um")]) : new Response("", { status: 503 }),
  }), /HTTP 503 na página 2/);
});

test("bloqueia publicação com plano não comercial", async () => {
  await assert.rejects(fetchModels("fixture", { publish: true, request: async (url) => {
    assert.equal(url.pathname, "/api/v2/language/models");
    return response(1, [model("um")], "pro");
  } }), /plano comercial/);
});

test("mantém os filtros do preset Equilibrado", () => {
  const base = normalize(model("ok"));
  const rows = rank({ models: [base, { ...base, estimated: true }, { ...base, deprecated: true },
    { ...base, intelligenceIndex: 39 }, { ...base, blendedPrice: 0 }] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].score, 100);
});
