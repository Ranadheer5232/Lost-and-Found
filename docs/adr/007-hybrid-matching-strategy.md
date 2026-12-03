# ADR-007: Pluggable Hybrid Matching Strategy (Lexical + Semantic + pHash)

- **Status**: Accepted
- **Context**: Keyword overlap alone misses synonyms ("earbuds" vs "AirPods", "rucksack" vs "backpack"), while relying solely on external embedding APIs introduces latency, cost, and offline fragility.
- **Decision**: Introduce `MatchingStrategy` supporting `lexical` and `hybrid` modes (toggled via DB `FeatureFlag`). `HybridMatchingStrategy` blends Jaccard overlap, 128-dim local semantic vectors (or OpenAI + Atlas `$vectorSearch` when configured), category/attribute/location/time signals, and Sharp 64-bit perceptual hash (`pHash`) image similarity, outputting an explainable breakdown.
- **Trade-offs**: Local 128-dim hashed n-gram + synonym vectors have lower recall than large neural embeddings on rare vocabulary, but provide deterministic zero-cost semantic matching in local/CI environments.
