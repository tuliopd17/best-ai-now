#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const api = "https://artificialanalysis.ai/api/v2/language/models";

export function normalize(m) {
  const p = m.pricing ?? {};
  const inputPrice = p.price_1m_input_tokens ?? null;
  const outputPrice = p.price_1m_output_tokens ?? null;
  const blendedPrice = p.price_1m_blended_3_to_1 ??
    (Number.isFinite(inputPrice) && Number.isFinite(outputPrice) ? (3 * inputPrice + outputPrice) / 4 : null);
  return {
    slug: m.slug ?? m.id, name: m.name, creator: m.model_creator?.name ?? null,
    releaseDate: m.release_date ?? null, isReasoning: m.reasoning_model ?? null,
    isOpenWeights: m.open_weights ?? null,
    deprecated: m.deprecated ?? m.is_deprecated ?? null,
    estimated: m.intelligence_index_is_estimated ?? m.intelligence_index_estimated ?? null,
    intelligenceIndex: m.evaluations?.artificial_analysis_intelligence_index ?? null,
    codingIndex: m.evaluations?.artificial_analysis_coding_index ?? null,
    agenticIndex: m.evaluations?.artificial_analysis_agentic_index ?? null,
    inputPrice, outputPrice, blendedPrice,
    cacheHitPrice: p.price_1m_cache_hit_tokens ?? null,
    // A média v3 não é a antiga mediana; não troque silenciosamente a métrica da interface.
    outputSpeed: m.performance?.median_output_tokens_per_second ?? null,
    latency: m.performance?.median_time_to_first_answer_token_seconds ?? null,
    contextWindowTokens: m.context_window_tokens ?? null,
  };
}

export async function fetchModels(key, { publish = false, request = fetch } = {}) {
  const endpoint = publish ? api : api + "/free";
  const models = new Map();
  let version, totalPages;
  for (let page = 1; page <= 100; page++) {
    const url = new URL(endpoint);
    url.searchParams.set("page", page);
    const response = await request(url, {
      headers: { "x-api-key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`Artificial Analysis: HTTP ${response.status} na página ${page}`);
    const body = await response.json();
    const p = body.pagination;
    if (!Array.isArray(body.data) || !body.data.length || p?.page !== page ||
        !Number.isInteger(p.total_pages) || p.total_pages < page || p.total_pages > 100 ||
        p.has_more !== (page < p.total_pages) || !Number.isFinite(body.intelligence_index_version)) {
      throw new Error(`Resposta inválida da API na página ${page}`);
    }
    if (publish && body.tier !== "commercial") {
      throw new Error("A API não confirmou o plano comercial necessário para a publicação.");
    }
    if (page === 1) {
      version = body.intelligence_index_version;
      totalPages = p.total_pages;
    } else if (body.intelligence_index_version !== version || p.total_pages !== totalPages) {
      throw new Error("O catálogo mudou durante a atualização; rode novamente.");
    }
    for (const entry of body.data) {
      const m = normalize(entry);
      const identity = entry.id ?? m.slug;
      if (!identity || !m.slug || !m.name || models.has(identity)) {
        throw new Error(`Modelo inválido ou repetido na página ${page}`);
      }
      models.set(identity, m);
    }
    if (!p.has_more) {
      const usable = [...models.values()].filter((m) =>
        [m.intelligenceIndex, m.inputPrice, m.outputPrice, m.blendedPrice].every(Number.isFinite) &&
        m.inputPrice >= 0 && m.outputPrice >= 0 && m.blendedPrice >= 0);
      if (!usable.length) throw new Error("Nenhum modelo com índice e preços válidos.");
      usable.sort((a, b) => b.intelligenceIndex - a.intelligenceIndex);
      return { fetchedAt: new Date().toISOString(), source: "api-oficial",
        intelligenceIndexVersion: version, attribution: "Dados: Artificial Analysis (https://artificialanalysis.ai)", models: usable };
    }
  }
  throw new Error("Limite de páginas excedido.");
}

export function rank(snapshot) {
  const rows = snapshot.models.filter((m) => !m.deprecated && !m.estimated &&
    Number.isFinite(m.intelligenceIndex) && m.intelligenceIndex >= 40 &&
    Number.isFinite(m.blendedPrice) && m.blendedPrice > 0)
    .map((m) => ({ ...m, raw: (m.intelligenceIndex / 100) ** 4 / m.blendedPrice ** 0.35 }))
    .sort((a, b) => b.raw - a.raw);
  return rows.map(({ raw, ...m }) => ({ ...m, score: 100 * raw / rows[0].raw }));
}

async function main(args) {
  const [mode, path] = args;
  if (args.length > 2 || (path && mode !== "--rank-snapshot") ||
      ![undefined, "--publish", "--rank-only", "--rank-snapshot"].includes(mode) ||
      (mode === "--rank-snapshot" && !path)) {
    throw new Error("Uso: node scripts/update-data.mjs [--rank-only | --rank-snapshot arquivo.json | --publish]");
  }
  const publish = mode === "--publish";
  if (publish && process.env.AA_PUBLICATION_AUTHORIZED !== "true") {
    throw new Error("Publicação exige autorização de redistribuição e AA_PUBLICATION_AUTHORIZED=true.");
  }
  if (process.env.GITHUB_ACTIONS === "true" && !publish) {
    // O workflow público anterior ainda chama o script sem flags.
    // Nunca grave ou imprima resultados de uso interno nos logs públicos.
    console.log("Atualização pública pausada: exige uma licença de redistribuição.");
    return;
  }
  const key = process.env.AA_API_KEY;
  if (mode !== "--rank-snapshot" && !key) throw new Error("Defina AA_API_KEY para consultar a API.");
  const snapshot = mode === "--rank-snapshot"
    ? JSON.parse(readFileSync(path, "utf8"))
    : await fetchModels(key, { publish });
  if (!rank(snapshot).length) throw new Error("Nenhum modelo atende aos filtros do preset Equilibrado.");
  if (mode === "--rank-only" || mode === "--rank-snapshot") {
    const ranked = rank(snapshot);
    console.log(JSON.stringify({
      fetchedAt: snapshot.fetchedAt, source: snapshot.source, intelligenceIndexVersion: snapshot.intelligenceIndexVersion,
      models: snapshot.models.length, eligible: ranked.length,
      leaders: ranked.slice(0, 3).map(({ name, intelligenceIndex, blendedPrice, score }) => ({ name, intelligenceIndex, blendedPrice, score })),
    }, null, 2));
    return;
  }
  const dir = process.env.AA_DATA_DIR ? resolve(process.env.AA_DATA_DIR) : publish ? join(root, "data") : join(root, ".aa-private");
  mkdirSync(dir, { recursive: true });
  const json = JSON.stringify(snapshot, null, 1);
  writeFileSync(join(dir, "models.json"), json);
  writeFileSync(join(dir, "models.js"), `window.__AA_DATA__ = ${json};\n`);
  console.log(`OK: ${snapshot.models.length} modelos gravados (${publish ? "publicação autorizada" : "uso local"}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error("Falha na atualização:", err.message);
    process.exitCode = 1;
  });
}
