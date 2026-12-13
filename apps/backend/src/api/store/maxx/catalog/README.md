# MaxX storefront catalog filters

`GET /store/maxx/catalog` combines catalogue browsing, free-text search, motorcycle fitment, filters, sorting, and pagination. Send the Medusa publishable key. Only published products in its sales channel are returned. If the key covers several channels, send `sales_channel_id` and choose one covered by that key.

All query parameters are optional except the sales channel selection above:

| Parameter | Meaning |
| --- | --- |
| `q` | Product title, subtitle, description, handle, SKU, product brand, category, supported motorcycle brand/model, or `metadata.name_my`, `metadata.name_en`, `metadata.search_keywords` |
| `category_id` | Medusa product category ID; includes its descendants |
| `product_brand` | Exact case-insensitive match of `product.metadata.product_brand` |
| `motorcycle_brand`, `motorcycle_model` | Active motorcycle brand/model ID or name; model may be searched without a brand |
| `model_year`, `variant` | Narrow motorcycle models and fitment year/variant constraints |
| `min_price`, `max_price` | Inclusive MMK amount range; at least one variant must be in range |
| `in_stock`, `discounted` | `true` or `false`; stock is available quantity in the selected sales channel, and a discount means calculated price is below original price |
| `sort` | `recommended` (matched fitments before universal, then newest), `newest`, `popular` (quantities on paid MaxX orders), `price_asc`, `price_desc` |
| `limit`, `offset` | Page size 1–100 (default 20), zero-based offset (default 0) |
| `region_id` | Optional Medusa region for contextual calculated prices; otherwise MMK currency context is used |

Response: `{ products, count, limit, offset }`. Each product includes `product_brand`, `min_price_mmk`, `is_discounted`, `in_stock`, and `compatibility` (`matched` or `universal` when a motorcycle is selected). `compatibility.is_guaranteed` is true only for an explicit model mapping marked guaranteed. Product metadata and sales-channel links are removed from public results. Invalid query values return `400 INVALID_CATALOG_QUERY`.

`GET /store/maxx/catalog/options` returns active categories (including their parent IDs and optional `metadata.name_my` and `metadata.image_url`), product brand strings on published products, and motorcycle brands/models with published fitments. It accepts the same `sales_channel_id` selection rule.

Product brand and bilingual search terms are stored in Medusa product metadata, avoiding a second product table. Authorized MaxX admins can set them with `POST /admin/maxx/products/:id/catalog-metadata` and a body such as `{ "product_brand": "MaxX", "name_my": "ဦးထုပ်", "search_keywords": ["helmet", "ဦးထုပ်"] }`. This preserves unrelated metadata and updates the product through `updateProductsWorkflow`. Admin staff access is required. A field can be cleared with `null`; `search_keywords` can be cleared with `[]`.

Example: `/store/maxx/catalog?category_id=pcat_...&motorcycle_brand=Honda&motorcycle_model=Wave&in_stock=true&sort=price_asc&limit=20&offset=0`.
