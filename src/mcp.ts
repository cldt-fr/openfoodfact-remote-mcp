import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  OpenFoodFactsClient,
  type Product,
  type Nutriments,
} from "./openfoodfacts.js";

export function buildMcpServer(off: OpenFoodFactsClient): McpServer {
  const server = new McpServer(
    { name: "openfoodfacts-remote-mcp", version: "0.1.0" },
    {
      instructions:
        "Query the Open Food Facts database. Use search_products to look up " +
        "foods by name/keywords, get_product_by_barcode for a full product " +
        "fiche from an EAN, get_nutrition for a compact nutrition summary, " +
        "and compare_products to compare several barcodes side by side.",
    },
  );

  server.registerTool(
    "search_products",
    {
      title: "Search Open Food Facts",
      description:
        "Search products by free-text query plus optional filters (category, brand, " +
        "country, label, Nutri-Score grade, NOVA group). Returns a compact list of hits.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe("Free-text search query, e.g. 'chocolat noir', 'yaourt grec'."),
        page: z.number().int().min(1).max(50).optional().describe("Page number (1-based). Default 1."),
        page_size: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Number of hits per page (max 50). Default 20."),
        categories: z
          .array(z.string())
          .optional()
          .describe(
            "Filter by category tags (Open Food Facts taxonomy, e.g. 'en:chocolates', 'en:yogurts').",
          ),
        brands: z.array(z.string()).optional().describe("Filter by brand tags, e.g. 'lindt', 'danone'."),
        countries: z
          .array(z.string())
          .optional()
          .describe("Filter by country tags, e.g. 'en:france', 'en:united-states'."),
        labels: z
          .array(z.string())
          .optional()
          .describe("Filter by label tags, e.g. 'en:organic', 'en:fair-trade'."),
        nutriscore_grade: z
          .enum(["a", "b", "c", "d", "e"])
          .optional()
          .describe("Only return products with this Nutri-Score grade."),
        nova_group: z
          .number()
          .int()
          .min(1)
          .max(4)
          .optional()
          .describe("Only return products in this NOVA group (1-4)."),
        sort_by: z
          .string()
          .optional()
          .describe(
            "Optional sort field, e.g. 'popularity_key', '-unique_scans_n', 'nutriscore_score'.",
          ),
      },
    },
    async (args) => {
      const result = await off.search({
        query: args.query,
        page: args.page,
        pageSize: args.page_size,
        categories: args.categories,
        brands: args.brands,
        countries: args.countries,
        labels: args.labels,
        nutriscoreGrade: args.nutriscore_grade,
        novaGroup: args.nova_group,
        sortBy: args.sort_by,
      });

      const compact = {
        count: result.count,
        page: result.page,
        page_size: result.page_size,
        page_count: result.page_count,
        hits: result.hits.map((h) => ({
          code: h.code,
          name: h.product_name ?? null,
          brands: h.brands ?? null,
          categories: h.categories ?? null,
          quantity: h.quantity ?? null,
          nutriscore: h.nutriscore_grade ?? null,
          nova_group: h.nova_group ?? null,
          ecoscore: h.ecoscore_grade ?? null,
          image: h.image_front_small_url ?? null,
        })),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(compact, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_product_by_barcode",
    {
      title: "Get product by barcode",
      description:
        "Retrieve the full Open Food Facts product fiche for a given EAN/UPC barcode. " +
        "Returns null inside the JSON payload if no product matches.",
      inputSchema: {
        barcode: z
          .string()
          .regex(/^\d{4,14}$/u, "Barcode must be 4-14 digits.")
          .describe("EAN-8, EAN-13, UPC-A or other digit-only barcode."),
      },
    },
    async ({ barcode }) => {
      const product = await off.getProduct(barcode);
      if (!product) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ found: false, barcode }, null, 2),
            },
          ],
        };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ found: true, product: trimProduct(product) }, null, 2),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_nutrition",
    {
      title: "Get nutrition summary",
      description:
        "Compact nutrition snapshot for a barcode: kcal, macros, salt, plus Nutri-Score, " +
        "NOVA group and Eco-Score. Ideal when the model only needs scores and macros.",
      inputSchema: {
        barcode: z
          .string()
          .regex(/^\d{4,14}$/u, "Barcode must be 4-14 digits.")
          .describe("EAN/UPC barcode."),
      },
    },
    async ({ barcode }) => {
      const product = await off.getProduct(barcode);
      if (!product) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ found: false, barcode }, null, 2) },
          ],
        };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { found: true, ...nutritionSummary(product) },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "compare_products",
    {
      title: "Compare products",
      description:
        "Compare 2 to 6 products side-by-side on Nutri-Score, NOVA group, Eco-Score and " +
        "key macros per 100 g. Useful to help users choose between alternatives.",
      inputSchema: {
        barcodes: z
          .array(z.string().regex(/^\d{4,14}$/u))
          .min(2)
          .max(6)
          .describe("Between 2 and 6 EAN/UPC barcodes to compare."),
      },
    },
    async ({ barcodes }) => {
      const products = await Promise.all(barcodes.map((b) => off.getProduct(b)));
      const rows = products.map((p, i) => {
        if (!p) return { barcode: barcodes[i], found: false };
        return { found: true, ...nutritionSummary(p) };
      });
      return {
        content: [
          { type: "text", text: JSON.stringify({ comparison: rows }, null, 2) },
        ],
      };
    },
  );

  return server;
}

function nutritionSummary(product: Product) {
  const n: Nutriments = product.nutriments ?? {};
  return {
    barcode: product.code,
    name: product.product_name ?? null,
    brands: product.brands ?? null,
    quantity: product.quantity ?? null,
    serving_size: product.serving_size ?? null,
    scores: {
      nutriscore_grade: product.nutriscore_grade ?? null,
      nutriscore_score: product.nutriscore_score ?? null,
      nova_group: product.nova_group ?? null,
      ecoscore_grade: product.ecoscore_grade ?? null,
      ecoscore_score: product.ecoscore_score ?? null,
    },
    per_100g: {
      energy_kcal: n["energy-kcal_100g"] ?? null,
      fat: n.fat_100g ?? null,
      saturated_fat: n["saturated-fat_100g"] ?? null,
      carbohydrates: n.carbohydrates_100g ?? null,
      sugars: n.sugars_100g ?? null,
      fiber: n.fiber_100g ?? null,
      proteins: n.proteins_100g ?? null,
      salt: n.salt_100g ?? null,
      sodium: n.sodium_100g ?? null,
    },
  };
}

function trimProduct(product: Product) {
  // Drop noisy fields (raw OCR text, hundreds of localised variants, image metadata)
  // before returning to the model. Keeps the JSON payload focused.
  return {
    code: product.code,
    name: product.product_name ?? null,
    name_fr: product.product_name_fr ?? null,
    name_en: product.product_name_en ?? null,
    generic_name: product.generic_name ?? null,
    brands: product.brands ?? null,
    categories: product.categories ?? null,
    categories_tags: product.categories_tags ?? null,
    quantity: product.quantity ?? null,
    serving_size: product.serving_size ?? null,
    ingredients_text: product.ingredients_text ?? null,
    allergens: product.allergens ?? null,
    allergens_tags: product.allergens_tags ?? null,
    traces: product.traces ?? null,
    labels: product.labels ?? null,
    labels_tags: product.labels_tags ?? null,
    countries: product.countries ?? null,
    origins: product.origins ?? null,
    manufacturing_places: product.manufacturing_places ?? null,
    packaging: product.packaging ?? null,
    stores: product.stores ?? null,
    scores: {
      nutriscore_grade: product.nutriscore_grade ?? null,
      nutriscore_score: product.nutriscore_score ?? null,
      nova_group: product.nova_group ?? null,
      ecoscore_grade: product.ecoscore_grade ?? null,
      ecoscore_score: product.ecoscore_score ?? null,
    },
    nutriments: product.nutriments ?? null,
    image_url: product.image_front_url ?? product.image_url ?? null,
    url: product.url ?? null,
  };
}
