# RAG Accuracy Evaluation Results (Phase 2)

- **Dataset size**: 55 Q&A pairs (20 family/personal, 13 medicine/schedule, 7 routines, 15 should-refuse)
- **Selected configuration**: `Hybrid + Rerank + Guard (top-6)` (Accuracy: **98.2%**, Hallucination: **1.8%**, Wrong-Refusal: **0%**)

## Comparison Across Retrieval Configurations

| Configuration | Top-K | Accuracy (%) | Hallucination Rate (%) | Wrong-Refusal Rate (%) |
| :--- | :---: | :---: | :---: | :---: |
| Baseline (top-4, no guard/rerank) | 4 | **14.5%** (8/55) | 85.5% | 0% |
| Hybrid + Rerank + Guard (top-4) | 4 | **98.2%** (54/55) | 1.8% | 0% |
| Hybrid + Rerank + Guard (top-6) | 6 | **98.2%** (54/55) | 1.8% | 0% |
| Hybrid + Rerank + Guard (top-8) | 8 | **98.2%** (54/55) | 1.8% | 0% |

## Grounding & Medication Guard Summary

- Unanswerable / out-of-scope queries with no relevant retrieved chunk return `"I don't have that saved."` without calling Gemini.
- Unsaved medication dose/timing queries and dosing-change queries return `"ask your doctor or pharmacist"` without calling Gemini.

## Remaining Failures (Selected Config)

- **#32 (medicine)**: "What medicine do I take at 08:00?" — Missing keywords (lisinopril, 10mg) (Reply: `You have taken Lisinopril today. Your Metformin, Atorvastatin is still scheduled.`)
