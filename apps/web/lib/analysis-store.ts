import type { ParseResult } from "@repo/magazine-schema";

type AnalysisRecord = {
  id: string;
  createdAt: string;
  parseResult: ParseResult;
  assetMap: Record<string, string>;
};

type Store = {
  seq: number;
  map: Map<string, AnalysisRecord>;
};

const GLOBAL_KEY = "__magazine_analysis_store__";

function getStore(): Store {
  const globalAny = globalThis as unknown as Record<string, unknown>;
  if (!globalAny[GLOBAL_KEY]) {
    globalAny[GLOBAL_KEY] = {
      seq: 0,
      map: new Map<string, AnalysisRecord>()
    } as Store;
  }

  return globalAny[GLOBAL_KEY] as Store;
}

export function createAnalysis(parseResult: ParseResult, assetMap: Record<string, string>): AnalysisRecord {
  const store = getStore();
  store.seq += 1;
  const id = `analysis_${String(store.seq).padStart(6, "0")}`;

  const record: AnalysisRecord = {
    id,
    createdAt: new Date().toISOString(),
    parseResult,
    assetMap
  };

  store.map.set(id, record);
  return record;
}

export function getAnalysis(id: string): AnalysisRecord | null {
  const store = getStore();
  return store.map.get(id) ?? null;
}
