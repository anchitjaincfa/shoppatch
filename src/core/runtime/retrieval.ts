/**
 * BM25 retrieval over KbArticles — classical, deterministic, inspectable.
 *
 * The searchable text of an article is title + keywords + the LITERAL TEXT of the copy nodes
 * of its template. That last part matters: an article is a binding, not prose, so the only way
 * to know what it actually says is to resolve `copyId -> ApprovedCopy.text`. Fact nodes
 * contribute nothing to the index — their values are pinned snapshots that can change between
 * versions, and indexing them would make ranking depend on data the merchant can edit.
 *
 * Determinism guarantees:
 *  - documents are indexed in articleId order, so corpus order cannot perturb avgdl;
 *  - scores are summed in query-term order, identical for every document;
 *  - ties break by articleId ascending.
 */

import type { ArticleId, BrainManifest, CopyId, KbArticle, RetrievalConfig } from '@/core/types';
import { tokenize } from './tokenize';

export interface SearchDocument {
  articleId: ArticleId;
  /** The exact string that was indexed — surfaced in the trace UI so ranking is inspectable. */
  text: string;
  /** term -> term frequency */
  tf: ReadonlyMap<string, number>;
  length: number;
}

export interface SearchIndex {
  /** Ascending by articleId. */
  documents: SearchDocument[];
  /** term -> document frequency */
  df: ReadonlyMap<string, number>;
  documentCount: number;
  averageLength: number;
}

export interface ScoredArticle {
  articleId: ArticleId;
  score: number;
  /** Query terms that actually occurred in the document, sorted. */
  matchedTerms: string[];
}

/**
 * title + keywords + template copy literals. Exported because the "why did this rank here?"
 * trace panel shows exactly the indexed string.
 */
export function searchableText(article: KbArticle, manifest: BrainManifest): string {
  const template = manifest.templates.find((t) => t.id === article.templateId);
  const copyById = new Map<CopyId, string>(manifest.copy.map((c) => [c.id, c.text]));
  const parts: string[] = [article.title, ...article.keywords];
  if (template) {
    for (const node of template.nodes) {
      if (node.kind === 'copy') {
        const text = copyById.get(node.copyId);
        if (text !== undefined) parts.push(text);
      }
    }
  }
  return parts.join(' ');
}

export function buildSearchIndex(manifest: BrainManifest): SearchIndex {
  // Sort first: every aggregate below (df insertion order, length sum) is then a function of
  // the article SET, not of the order the seed happened to list them in.
  const articles = [...manifest.articles].sort((a, b) => compareIds(a.id, b.id));

  const documents: SearchDocument[] = [];
  const df = new Map<string, number>();
  let totalLength = 0;

  for (const article of articles) {
    const text = searchableText(article, manifest);
    const terms = tokenize(text);
    const tf = new Map<string, number>();
    for (const term of terms) tf.set(term, (tf.get(term) ?? 0) + 1);
    for (const term of [...tf.keys()].sort()) df.set(term, (df.get(term) ?? 0) + 1);
    totalLength += terms.length;
    documents.push({ articleId: article.id, text, tf, length: terms.length });
  }

  return {
    documents,
    df,
    documentCount: documents.length,
    // Integer sum / integer count: exact in IEEE-754 for any realistic corpus.
    averageLength: documents.length === 0 ? 0 : totalLength / documents.length,
  };
}

/**
 * Okapi BM25. Documents with a zero score are dropped — a candidate that matched nothing is
 * noise in the trace, not evidence.
 */
export function searchArticles(
  index: SearchIndex,
  query: string,
  config: RetrievalConfig
): ScoredArticle[] {
  const queryTerms = dedupeStable(tokenize(query));
  if (queryTerms.length === 0 || index.documentCount === 0) return [];

  const scored: ScoredArticle[] = [];
  for (const doc of index.documents) {
    let score = 0;
    const matched: string[] = [];
    // Always in query order, so every document accumulates float error identically.
    for (const term of queryTerms) {
      const tf = doc.tf.get(term);
      if (!tf) continue;
      matched.push(term);
      const n = index.df.get(term) ?? 0;
      const idf = Math.log(1 + (index.documentCount - n + 0.5) / (n + 0.5));
      const norm =
        index.averageLength === 0 ? 1 : 1 - config.b + (config.b * doc.length) / index.averageLength;
      score += (idf * (tf * (config.k1 + 1))) / (tf + config.k1 * norm);
    }
    if (matched.length === 0) continue;
    scored.push({ articleId: doc.articleId, score, matchedTerms: matched.sort() });
  }

  // Ties break by articleId ascending — stable and corpus-order independent.
  scored.sort((a, b) => (b.score - a.score) || compareIds(a.articleId, b.articleId));
  return scored;
}

function dedupeStable(terms: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of terms) {
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/** Branded ids are strings; compare them as such without leaking the brand. */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
