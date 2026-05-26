/**
 * Thin Open Food Facts API client.
 *
 *  - Search uses Search-a-licious (https://search.openfoodfacts.org)
 *  - Product lookup uses the v2 REST API on world.openfoodfacts.org
 *    (or a country subdomain like fr.openfoodfacts.org).
 *
 * Docs:
 *  - https://openfoodfacts.github.io/search-a-licious/
 *  - https://openfoodfacts.github.io/openfoodfacts-server/api/
 */

const SEARCH_BASE = "https://search.openfoodfacts.org";

export interface OffClientOptions {
  userAgent: string;
  country: string;   // e.g. "world", "fr"
  language: string;  // e.g. "fr", "en"
}

export interface SearchHit {
  code: string;
  product_name?: string;
  brands?: string;
  categories?: string;
  quantity?: string;
  nutriscore_grade?: string;
  nova_group?: number;
  ecoscore_grade?: string;
  image_front_small_url?: string;
  countries_tags?: string[];
  [k: string]: unknown;
}

export interface SearchResponse {
  hits: SearchHit[];
  count: number;
  page: number;
  page_size: number;
  page_count: number;
}

export interface Product {
  code: string;
  product_name?: string;
  product_name_fr?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  categories?: string;
  categories_tags?: string[];
  quantity?: string;
  serving_size?: string;
  ingredients_text?: string;
  ingredients_text_fr?: string;
  allergens?: string;
  allergens_tags?: string[];
  traces?: string;
  labels?: string;
  labels_tags?: string[];
  countries?: string;
  countries_tags?: string[];
  stores?: string;
  origins?: string;
  manufacturing_places?: string;
  packaging?: string;
  nutriscore_grade?: string;
  nutriscore_score?: number;
  nova_group?: number;
  ecoscore_grade?: string;
  ecoscore_score?: number;
  nutriments?: Nutriments;
  image_front_url?: string;
  image_url?: string;
  url?: string;
  [k: string]: unknown;
}

export interface Nutriments {
  "energy-kcal_100g"?: number;
  "energy-kcal_serving"?: number;
  energy_100g?: number;
  fat_100g?: number;
  "saturated-fat_100g"?: number;
  carbohydrates_100g?: number;
  sugars_100g?: number;
  fiber_100g?: number;
  proteins_100g?: number;
  salt_100g?: number;
  sodium_100g?: number;
  [k: string]: number | undefined;
}

export interface ProductResponse {
  status: 0 | 1;
  status_verbose?: string;
  code: string;
  product?: Product;
}

export interface SearchParams {
  query: string;
  page?: number;
  pageSize?: number;
  categories?: string[];
  brands?: string[];
  countries?: string[];
  labels?: string[];
  nutriscoreGrade?: string;
  novaGroup?: number;
  sortBy?: string;
}

export class OpenFoodFactsClient {
  constructor(private readonly opts: OffClientOptions) {}

  private headers(): Record<string, string> {
    return {
      "User-Agent": this.opts.userAgent,
      Accept: "application/json",
    };
  }

  /** Build a Search-a-licious Lucene query from structured params. */
  private buildSearchQuery(params: SearchParams): string {
    const parts: string[] = [];
    const q = params.query?.trim();
    if (q) parts.push(q);

    const tagFilter = (field: string, values?: string[]) => {
      if (!values || values.length === 0) return;
      const ors = values.map((v) => `${field}:"${escapeQ(v)}"`).join(" OR ");
      parts.push(values.length === 1 ? ors : `(${ors})`);
    };
    tagFilter("categories_tags", params.categories);
    tagFilter("brands_tags", params.brands);
    tagFilter("countries_tags", params.countries);
    tagFilter("labels_tags", params.labels);

    if (params.nutriscoreGrade) {
      parts.push(`nutriscore_grade:${params.nutriscoreGrade.toLowerCase()}`);
    }
    if (typeof params.novaGroup === "number") {
      parts.push(`nova_groups:${params.novaGroup}`);
    }

    return parts.length > 0 ? parts.join(" AND ") : "*";
  }

  async search(params: SearchParams): Promise<SearchResponse> {
    const url = new URL("/search", SEARCH_BASE);
    url.searchParams.set("q", this.buildSearchQuery(params));
    url.searchParams.set("page", String(params.page ?? 1));
    url.searchParams.set("page_size", String(Math.min(params.pageSize ?? 20, 50)));
    url.searchParams.set("langs", this.opts.language);
    url.searchParams.set(
      "fields",
      [
        "code",
        "product_name",
        "brands",
        "categories",
        "quantity",
        "nutriscore_grade",
        "nova_group",
        "ecoscore_grade",
        "image_front_small_url",
        "countries_tags",
      ].join(","),
    );
    if (params.sortBy) url.searchParams.set("sort_by", params.sortBy);

    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`Open Food Facts search failed: ${res.status} ${res.statusText}`);
    }
    const json = (await res.json()) as SearchResponse;
    return json;
  }

  async getProduct(barcode: string): Promise<Product | null> {
    const code = barcode.trim();
    if (!/^\d{4,14}$/.test(code)) {
      throw new Error(`Invalid barcode "${barcode}" — expected 4-14 digits.`);
    }
    const base = `https://${this.opts.country}.openfoodfacts.org`;
    const url = new URL(`/api/v2/product/${code}.json`, base);

    const res = await fetch(url, { headers: this.headers() });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Open Food Facts product fetch failed: ${res.status} ${res.statusText}`);
    }
    const json = (await res.json()) as ProductResponse;
    if (json.status !== 1 || !json.product) return null;
    return json.product;
  }
}

function escapeQ(value: string): string {
  return value.replace(/"/g, '\\"');
}
