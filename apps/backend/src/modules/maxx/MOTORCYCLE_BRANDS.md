# Motorcycle brands for the Finder

The Finder reads active rows from the existing `motorcycle_brand` table through `GET /store/maxx/brands`. The table is created by the existing MaxX migration (`Migration20261126064321`); do not create another brand table.

## Initial Myanmar list

`src/scripts/motorcycle-brands.myanmar.json` contains Honda, Suzuki, Yamaha, and Kenbo. These brand names are supported by the [Myanmar motorcycle market overview](https://www.abeam.com/content/dam/abeam/th/en/insights/asean_motorcycle_markets/ABeam%20FY22%20-%20Vol.%2004%20-%20Motorcycle%20ASEAN_v1.pdf) and [Mandalay motorcycle dealer listings](https://mandalaydirectory.com/listing/freelisting/photocopying-duplicating-services%2Cmotorcycle-dealers%2Cbetel-nuts-assortments%2Cice-merchants%2Cbook-shops). This is a starter list for the dropdown, not a claim that every shop product fits any motorcycle from these brands. Staff should review the list before use in a live shop.

To seed the configured backend database from `apps/backend`:

```powershell
$env:MAXX_MOTORCYCLE_BRANDS_FILE = 'src/scripts/motorcycle-brands.myanmar.json'
npm exec medusa exec ./src/scripts/seed-motorcycle-brands.ts
```

For a shop-specific list, copy `src/scripts/motorcycle-brands.template.json`, fill its `brands` array, set `MAXX_MOTORCYCLE_BRANDS_FILE` to that reviewed file, and run the same command. Each entry needs `name` and a unique lowercase `slug` such as `honda`; optional fields are `name_my`, `name_en`, and integer `sort_order`. The script checks the full input before writing. Re-running it creates only missing slugs and preserves existing records, including inactive ones.

The Admin dashboard page `/app/maxx-motorcycle-brands` appears under **Products → Brands**, above Options, and lets MaxX admin staff add, edit, archive, and reactivate brands. Archiving sets `is_active=false`, which hides the row from the Finder without removing model or fitment references. The page uses the existing `MAXX_ADMIN_USER_IDS` or `MAXX_ADMIN_STAFF_IDS` authorization.

Brand names alone are not compatibility data. Populate `motorcycle_model` only from a reviewed brand/model/year/trim catalog. Populate `product_compatibility` only after shop verification of product or variant, brand, optional model and year range, and guarantee status. The seed deliberately creates neither model nor fitment rows.

The Admin dashboard page `/app/maxx-motorcycle-models` appears under **Products → Models**, between Brands and Options. It manages records in the existing `motorcycle_model` table. Staff choose an existing brand, enter the real model name and optional year, trim, variant, and localized names, then mark it active when ready for Finder. Archive sets `is_active=false`; reactivate reverses it. The Finder shows a model only when both its model and brand are active. A model with product compatibility records cannot be reassigned to another brand, because doing so would make those fitment records inconsistent. No model or product fitment data is generated automatically.

## Accessory preview products

`apps/backend/scripts/seed-brand-accessory-previews.mjs` creates one image-backed draft accessory product for each of the four brands. The product titles do not include a demo label; `metadata.demo_seed` identifies these records internally. The four images in `apps/backend/static/brand-accessories/` are AI-generated illustrations, not photographs of a stocked item or manufacturer products. Each draft has no price or stock. It is not visible on the storefront or purchasable until staff verifies product specifications, pricing, stock, images, and fitment and then publishes it. The script does not create motorcycle models or product compatibility records.

The importer uses existing admin routes and skips products with matching handles. Set `MAXX_BACKEND_URL`, `MAXX_ADMIN_EMAIL`, and `MAXX_ADMIN_PASSWORD` in the command environment, then run `node ./scripts/seed-brand-accessory-previews.mjs` from `apps/backend`. Do not commit admin credentials.
