import { model } from "@medusajs/framework/utils"

const WishlistItem = model.define("maxx_wishlist_item", {
  id: model.id().primaryKey(),
  customer_id: model.text(),
  product_id: model.text(),
}).indexes([{ on: ["customer_id", "product_id"], unique: true, where: "deleted_at IS NULL" }])

export default WishlistItem
