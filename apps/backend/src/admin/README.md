# Admin Customizations

You can extend the Medusa Admin to add widgets and new pages. Your customizations interact with API routes to provide merchants with custom functionalities.

> Learn more about Admin Extensions in [this documentation](https://docs.medusajs.com/learn/fundamentals/admin).

## MaxX customizations

| Path | What it is |
| --- | --- |
| `routes/maxx-orders/page.tsx` | MaxX Orders page at `/app/maxx-orders`. `nested: "/orders"` files it inside the built-in **Orders** section, next to Orders and Draft Orders, so staff find every order list in one place. Lists the module's own `maxx_order` rows through `GET /admin/maxx/orders` with search (order number, phone, customer name), status/payment/delivery/date filters, pagination and a CSV export button. Clicking a row opens the order. |
| `routes/maxx-orders/[id]/page.tsx` | Order detail at `/app/maxx-orders/:id`, laid out like the dashboard's draft order page: a general card with `MaxX Order #<number>`, a copy button, the region pill, the three status badges and a `...` action menu, then a two column grid of `Container` sections - summary (items and totals, with the next step of the flow as the footer button, the slot the draft order page uses for **Convert to order**), payment, fulfillment, metadata, JSON in the main column; customer, payment proof, activity in the sidebar. Reads `GET /admin/maxx/orders/:id`. Every other action stays in the header menu, disabled with its reason as a second line. |
| `routes/maxx-orders/[id]/action-form.tsx` | The modal behind every staff action: confirm delivery details, verify payment, record proof, prepare, pack, dispatch, update delivery, resolve refund, cancel. It posts to `POST /admin/maxx/orders/:id/*`; only the actions the API would accept are enabled, from the `allowed_actions` the detail route returns. |
| `components/maxx-order-sections.tsx` | The read-only cards of the detail page, built from `Container` + `divide-y divide-dashed` rows, `StatusBadge`, `Avatar`, `Copy` and `Drawer` so they match the dashboard's own order sections. `CustomerSection` carries the id, contact and shipping address of the draft order page's customer card; `ActivitySection` times entries relatively ("3 minutes ago", exact time on hover) and collapses past three; `JsonCard` renders the Metadata and JSON cards and opens the raw record in a drawer. |
| `widgets/maxx-orders-widget.tsx` | **Prototype.** Injects a "MaxX orders" card at the end of the built-in Orders page through the `order.list` widget zone, so staff see both tables on one screen. It is paginated, links to the detail page, and is the whole feature in one file: delete the file (and this row) to put the Orders page back to stock. |
| `lib/maxx-order-*.ts` | Shared admin-side types, labels, formatters and the fetch helpers for both pages. |
| `i18n/json/en.json` | Dashboard strings (currently the login title). |

MaxX checkout writes to the `maxx_order` table instead of running `createOrderWorkflow`, so those orders never appear on the built-in **Orders** page (`/app/orders`, which reads the core `order` table). **MaxX Orders** sits under **Orders** in the sidebar and lists them; Medusa's own Orders pages are untouched.

`widgets/maxx-orders-widget.tsx` additionally renders the newest MaxX orders *underneath* the built-in Orders table, through the `order.list` widget zone, so the Orders page shows everything in one place. It is a self-contained prototype: removing that one file (and its row above) restores the stock Orders page, and the `/maxx-orders` page keeps working either way. Admin users can move or hide the card from the dashboard's layout settings.

The pages call the staff API, so the signed-in Admin user's id must be in `MAXX_ADMIN_USER_IDS` (or `MAXX_ORDER_STAFF_IDS` for read-only order staff) in `apps/backend/.env`; otherwise the endpoints answer `403 MAXX_STAFF_PERMISSION_DENIED` and the page shows an allowlist warning. Payment, delivery and cancellation actions additionally accept the matching group lists (`MAXX_PAYMENT_STAFF_IDS`, `MAXX_DELIVERY_STAFF_IDS`).

`verify-payment` needs one of the payment method ids from `MAXX_PAYMENT_INSTRUCTIONS`; when that variable is empty the detail page says so and the form falls back to typing the id by hand.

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