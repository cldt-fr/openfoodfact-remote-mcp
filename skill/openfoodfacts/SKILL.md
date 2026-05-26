---
name: openfoodfacts
description: |
  Search and analyze foods using the Open Food Facts database via the
  openfoodfacts-remote-mcp server. Use this skill whenever the user asks about
  a packaged food product, a barcode (EAN/UPC), nutrition facts, Nutri-Score,
  NOVA group, Eco-Score, ingredients, allergens, or wants to compare several
  food products.
license: MIT
metadata:
  homepage: https://github.com/cldt-fr/openfoodfact-remote-mcp
  version: "0.1.0"
---

# Open Food Facts

You have access to the **Open Food Facts** database through the
`openfoodfacts-remote-mcp` connector. It exposes four tools:

| Tool | Use it when… |
| --- | --- |
| `search_products` | The user gives a name / keywords / category and wants to discover products. |
| `get_product_by_barcode` | The user gives a barcode (8–14 digits) and wants the full product fiche (ingredients, allergens, labels, scores…). |
| `get_nutrition` | The user wants only the nutrition snapshot of a barcode (Nutri-Score, NOVA, Eco-Score, macros / 100 g). Cheaper than the full fiche — prefer it when only numbers are needed. |
| `compare_products` | The user wants to compare 2 to 6 products side by side. Pass the barcodes. |

## Tool selection rules

1. If you see a digit-only string of length 8 to 14 in the user's message,
   treat it as a barcode and call `get_product_by_barcode` (or
   `get_nutrition` if they explicitly asked for nutrition only).
2. If the user names a product but no barcode, **first** call
   `search_products` with a tight query, then drill into one or several hits
   with `get_product_by_barcode` / `get_nutrition`.
3. If the user wants to compare alternatives, resolve each candidate to a
   barcode (via search if needed), then call `compare_products` with the list.
4. Never invent barcodes — if a search returns nothing useful, say so and
   propose to broaden the query.

## Open Food Facts taxonomy tips

Filters in `search_products` use OFF tag identifiers (slug-style, lowercased,
prefixed by a 2-letter language code). Common examples:

- Categories (`categories`): `en:chocolates`, `en:dark-chocolates`,
  `en:yogurts`, `en:breakfast-cereals`, `en:plant-based-foods-and-beverages`.
- Brands (`brands`): `lindt`, `danone`, `nestle`, `ferrero`.
- Countries (`countries`): `en:france`, `en:united-states`, `en:germany`.
- Labels (`labels`): `en:organic`, `en:fair-trade`, `en:gluten-free`,
  `en:vegan`, `en:no-added-sugar`.
- `nutriscore_grade`: one of `a`, `b`, `c`, `d`, `e`.
- `nova_group`: integer 1–4 (1 = unprocessed, 4 = ultra-processed).
- `sort_by`: e.g. `popularity_key`, `-unique_scans_n`, `nutriscore_score`.

Prefer English-prefixed tags (`en:`) — they exist for almost every entry and
are stable across locales.

## Search query craft

- Combine free-text + structured filters rather than stuffing everything in
  the query string. E.g. *"yaourt grec, Nutri-Score A"* →
  `query: "yaourt grec"`, `nutriscore_grade: "a"`.
- Keep the free-text query short (1–4 tokens). The taxonomy filters do the
  heavy lifting.
- Cap `page_size` at 5–10 unless the user explicitly asks for more — large
  pages bloat the context window.

## Interpreting scores for the user

Briefly translate the raw codes so the answer is actionable:

- **Nutri-Score** A (green, best) → E (red, worst). Designed for *relative*
  comparison **within a food category** — don't compare across categories
  (a Nutri-Score B chocolate isn't healthier than a Nutri-Score C broccoli).
- **NOVA group**: 1 = unprocessed/minimally processed, 2 = processed
  culinary ingredients, 3 = processed foods, **4 = ultra-processed**.
- **Eco-Score / Green-Score**: A (best) → E (worst). Environmental impact;
  may be `unknown` when data is missing.

When a score is missing, say so explicitly rather than guessing.

## Output style

- For a single product: a short paragraph (name, brand, quantity) followed by
  a compact table of scores + key macros. Cite the barcode.
- For a list of search hits: a numbered list (max ~10) with `name — brand —
  Nutri-Score X — barcode`. Offer to deep-dive into any item.
- For a comparison: a Markdown table, products as columns, metrics as rows,
  highlight the best/worst per row when meaningful.
- Always include the barcode so the user can verify on
  `https://world.openfoodfacts.org/product/<barcode>`.

## Caveats to surface when relevant

- Data is crowdsourced — incomplete or stale entries are common, **especially
  for allergens**. Recommend cross-checking the physical packaging for
  anything medical / allergy-critical.
- Nutri-Score / NOVA / Eco-Score are computed from declared data. A missing
  field can shift a grade.
- Per-100 g values, not per-serving, unless the user asks otherwise.

## Example flows

**User:** *"What's the Nutri-Score of barcode 3017620422003?"*
→ Call `get_nutrition` with `barcode: "3017620422003"`. Answer with the grade,
NOVA group, and 2–3 standout macros (kcal, sugars, saturated fat).

**User:** *"Find me organic dark chocolates with NOVA 1 or 2."*
→ Call `search_products` with `query: "chocolat noir"`,
`labels: ["en:organic"]`, `categories: ["en:dark-chocolates"]`,
`nova_group: 2` (or 1, then 2 if no results). List 5–8 hits.

**User:** *"Which is healthier between Nutella and the Lidl spread XYZ?"*
→ Search if barcodes aren't known, then call `compare_products` with both
barcodes. Highlight differences in saturated fat, sugars, Nutri-Score.
