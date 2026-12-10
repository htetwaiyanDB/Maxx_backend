import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Button, Container, Text } from "@medusajs/ui"
import { Link } from "react-router-dom"

const MaxxCreateProductLink = () => (
  <Container className="flex items-center justify-between gap-3 px-6 py-4">
    <Text size="small" leading="compact">Add a product and choose its motorcycle brand and model.</Text>
    <Button asChild size="small" variant="secondary">
      <Link to="/maxx-create-product">Create with Fitment</Link>
    </Button>
  </Container>
)

export const config = defineWidgetConfig({ zone: "product.list", id: "maxx-create-product-link" })
export default MaxxCreateProductLink
