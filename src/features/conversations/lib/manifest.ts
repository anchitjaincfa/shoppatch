/**
 * Read-only lookups into the immutable BrainVersion a run was pinned to.
 *
 * The trace inspector must resolve names (article titles, copy text, product titles) from
 * the SAME snapshot the turn executed against — never from today's live corpus. Resolving
 * against current data would quietly re-label history, which is the one thing an audit
 * surface may not do.
 */

import type {
  ApprovedCopy,
  ArticleId,
  BrainVersion,
  CopyId,
  KbArticle,
  ProductId,
  ProductSnapshot,
  RetrievalConfig,
} from '@/core/types';

const FALLBACK_RETRIEVAL: RetrievalConfig = {
  answerThreshold: 0,
  ambiguityMargin: 0,
  k1: 0,
  b: 0,
};

export interface ManifestLens {
  /** Null when the pinned version is not in the snapshot yet (loading, or pruned). */
  version: BrainVersion | null;
  retrieval: RetrievalConfig;
  article(id: ArticleId): KbArticle | null;
  articleTitle(id: ArticleId): string;
  copy(id: CopyId): ApprovedCopy | null;
  product(id: ProductId): ProductSnapshot | null;
  productTitle(id: ProductId): string;
}

export function manifestLens(version: BrainVersion | null): ManifestLens {
  const articles = new Map<ArticleId, KbArticle>();
  const copy = new Map<CopyId, ApprovedCopy>();
  const products = new Map<ProductId, ProductSnapshot>();

  if (version) {
    for (const a of version.manifest.articles) articles.set(a.id, a);
    for (const c of version.manifest.copy) copy.set(c.id, c);
    for (const p of version.manifest.products) products.set(p.id, p);
  }

  return {
    version,
    retrieval: version?.manifest.retrieval ?? FALLBACK_RETRIEVAL,
    article: (id) => articles.get(id) ?? null,
    articleTitle: (id) => articles.get(id)?.title ?? String(id),
    copy: (id) => copy.get(id) ?? null,
    product: (id) => products.get(id) ?? null,
    productTitle: (id) => products.get(id)?.title ?? String(id),
  };
}
