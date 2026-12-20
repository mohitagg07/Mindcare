MindCare local reference library

Only passages.json is searchable. Each entry is an editorial paraphrase with a
1-based PDF page, a stable topic ID and search terms. The source file SHA-256
must match at startup. Extra PDFs are ignored. The clinician handbook is
deliberately outside the chat corpus. These summaries have not had clinical
review. Check reuse rights and obtain a domain review before expanding scope.

To add a page, verify the original, update passages.json and its file hash,
add the immutable PDF version to frontend/src/chat/citations.js, and add
both positive and unsupported examples to ../evals/queries.tsv. Run the
retrieval suite, including the frontend reference tests, before release.

potion.int8 is a quantized whole-word subset of minishlab/potion-base-8M (MIT).
Attribution and license are in POTION_LICENSE.txt. Rebuild instructions,
model revision, regression results and limitations are in ../../README.md.
