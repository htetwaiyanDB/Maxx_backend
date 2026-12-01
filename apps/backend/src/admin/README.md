# Admin Customizations

You can extend the Medusa Admin to add widgets and new pages. Your customizations interact with API routes to provide merchants with custom functionalities.

> Learn more about Admin Extensions in [this documentation](https://docs.medusajs.com/learn/fundamentals/admin).

## MaxX customizations

| Path | What it is |
| --- | --- |
| `routes/maxx-orders/page.tsx` | MaxX Orders page at `/app/maxx-orders`, also linked from the Orders sidebar group. Lists the module's own `maxx_order` rows through `GET /admin/maxx/orders` with search (order number, phone, customer name), status/payment/delivery/date filters, pagination and a CSV export button. |
| `i18n/json/en.json` | Dashboard strings (currently the login title). |

MaxX checkout writes to the `maxx_order` table instead of running `createOrderWorkflow`, so those orders never appear on the built-in **Orders** page (`/app/orders`, which reads the core `order` table). Use **MaxX Orders** for them.

The page calls the staff API, so the signed-in Admin user's id must be in `MAXX_ADMIN_USER_IDS` (or `MAXX_ORDER_STAFF_IDS` for read-only order staff) in `apps/backend/.env`; otherwise the endpoints answer `403 MAXX_STAFF_PERMISSION_DENIED` and the page shows an allowlist warning.

## Example: Create a Widget

A widget is a React component that can be injected into an existing page in the admin dashboard.

For example, create the file `src/admin/widgets/product-widget.tsx` with the following content:

```tsx title="src/admin/widgets/product-widget.tsx"
import { defineWidgetConfig } from "@medusajs/admin-sdk"

// The widget
const ProductWidget = () => {
  return (
    <div>
      <h2>Product Widget</h2>
    </div>
  )
}

// The widget's configurations
export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductWidget
```

This inserts a widget with the text “Product Widget” at the end of a product’s details page.