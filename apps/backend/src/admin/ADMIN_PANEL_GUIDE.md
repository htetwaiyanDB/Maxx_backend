# Maxx Moto Admin Panel Guide

Open the admin panel at `https://apimedusa.winterarc.asia/app` and sign in with a staff account. The menu on the left groups pages by task.

## Which page should I use?

| Page in the sidebar | What it is for | Common tasks |
| --- | --- | --- |
| **Orders → Store Orders** | Orders placed on the Maxx Moto storefront. The main **Orders** link opens this list too. | Find an order, check payment, prepare and dispatch it, update delivery, cancel an order, or export a CSV. |
| **Orders → Draft Orders** | Orders a staff member starts in Medusa. | Create or review a draft order. These are separate from Maxx storefront orders. |
| **Products** | Items offered for sale. | Find, create, or edit a product, its images, variants, and sales status. |
| **Products → Collections** | Groups of products for browsing or promotions. | Organize products into collections. |
| **Products → Categories** | Motorcycle product categories, such as helmets, lighting, and luggage. | Assign products to the right category. |
| **Products → Brands** | Brands shown in the storefront Finder. | Add, search, edit, archive, or reactivate a brand; set its display order. Requires MaxX admin staff access. |
| **Products → Models** | Motorcycle models shown after a Finder brand is selected. | Select a brand, add or edit a model, and archive or reactivate it. Requires MaxX admin staff access. |
| **Products → Options** | Choices on a product, such as size or color. | Review the options used by product variants. |
| **Inventory** | Stock records and stock locations. | Check available stock and manage inventory. |
| **Customers → Customer accounts** | Customer list with names and contact details. The main **Customers** link opens this list. | Search for a customer, open their profile, or create a customer. If no email exists, the contact column shows the phone number. |
| **Promotions** | Discounts and promotional rules. | Create or review discounts and their conditions. |
| **Promotions → Campaigns** | Groups and limits for related promotions. | Create a campaign and manage its budget or dates. |
| **Price Lists** | Special prices outside the regular product price. | Review or set prices for a selected group of products or customers. |
| **Settings** | Store and admin configuration. | Manage users, regions, shipping, payment, and other store settings. Available sections depend on your permissions. |

## Home and vouchers

Open **Home** at the top of the sidebar, choose a From and To date, then select **Apply dates**. The end date includes the full day. **Clear** returns to all dates. The summary, order status chart, best sellers, voucher use, and latest five orders follow the selected period. Export the displayed summary or every matching order as CSV or Excel (.xlsx). Exports run in the background; when the file is ready, open the bell's **Notifications** panel to download it. Store Orders exports use the same panel. The low-stock list is current inventory and is not filtered by order dates.

Open **Vouchers** and select **History** beside a code to see the paid orders that used it. The history shows the order number, customer, order date, and discount, with pagination. Select an order number to open its details.

## Working with a Maxx order

1. Open **Orders → Store Orders**. Search by order number, customer name, or phone. Use the filter button for order, payment, delivery status, or date.
2. Select an order to open its detail page. **Summary** shows items and totals; **Customer** shows contact and delivery information; **Payment**, **Fulfillment**, **Payment proof**, and **Activity** show the order's progress.
3. Use the main button in **Summary** for the next available step. The **…** menu contains other actions, including cancellation. An unavailable action shows why it cannot be used yet.
4. The usual sequence is **Confirm delivery details → Verify payment → Start preparing → Mark as packed → Dispatch → Update delivery**. Some orders need payment proof or a refund action. The available buttons depend on the order's current state.

The order list keeps the customer phone under the name so dispatch staff can contact the customer quickly. **Refresh** reloads the list. **Export CSV** downloads the current filtered results.

## Quick answers

**Where are storefront orders?** Use **Store Orders**. They are stored separately from Medusa's built-in Orders and Draft Orders.

**Why is an order action disabled?** Open the order and read the reason shown beside that action. A previous payment or delivery step may be required.

**Why is a customer email shown as a phone number?** The customer registered with a phone and has no email saved. Staff can still identify and contact the account.

**Why is a brand missing from the Finder?** Open **Products → Brands** and check that it is active. Adding a brand does not create motorcycle models or product fitment records.

**Why is a model missing from the Finder?** Open **Products → Models** and check that both the model and its brand are active. Adding a model does not create product fitment records.

**Why can I not open or change an order?** Your staff account may need order, payment, or delivery access. Ask an administrator to check your permissions.
# Motorcycle fitment on products

Create a product in the standard Products form, then open its product details page. The **Motorcycle fitment** section lets staff select an active brand and model, add more brand/model combinations, remove assignments, or mark the product as universal. Choose **All models** to assign a product to the whole brand. New brands and models are managed under **Products → Brands** and **Products → Models**; adding one there does not automatically assign any product. Return to the product and add its fitment explicitly. The product must exist first because compatibility records reference its Medusa product ID.

