# 002 — Keep the hybrid experiment separate

Phase 02 uses an unnamed cosine vector. Changing its schema would disrupt existing commands. Phase 02.5 uses a dedicated collection with named dense and sparse indexes. This duplicates local dense storage while allowing all three strategies to search identical points. Existing collections are never recreated.

The installed server and client passed isolated BM25 document input, IDF and RRF checks. Use those native operations and retain the existing LangChain embedding factory. Require explicit opt-in for missing vectors to make reuse-only initialization safe without credentials. The fixture corpus fits in memory. Revisit batching before expanding the corpus.
