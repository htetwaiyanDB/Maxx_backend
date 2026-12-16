import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import { selectQuantityTier } from "./checkout"
import MotorcycleBrand from "./models/motorcycle-brand"
import MotorcycleModel from "./models/motorcycle-model"
import ProductCompatibility from "./models/product-compatibility"
import ProductAttributeDefinition from "./models/product-attribute-definition"
import ProductAttributeValue from "./models/product-attribute-value"
import QuantityPriceTier from "./models/quantity-price-tier"
import Voucher from "./models/voucher"
import OtpChallenge from "./models/otp-challenge"
import MaxxOrder from "./models/maxx-order"
import MaxxAuditEvent from "./models/maxx-audit-event"
import AfterSalesCase from "./models/after-sales-case"
import WishlistItem from "./models/wishlist-item"
import SiteContent from "./models/site-content"
import TransportGate from "./models/transport-gate"

class MaxxModuleService extends MedusaService({
  MotorcycleBrand,
  MotorcycleModel,
  ProductCompatibility,
  ProductAttributeDefinition,
  ProductAttributeValue,
  QuantityPriceTier,
  Voucher,
  OtpChallenge,
  MaxxOrder,
  MaxxAuditEvent,
  AfterSalesCase,
  WishlistItem,
  SiteContent,
  TransportGate,
}) {
  async normalizePhone(phone: string): Promise<string> {
    const normalized = phone.replace(/[\s()-]/g, "")
    if (!/^\+?[1-9]\d{7,14}$/.test(normalized)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "INVALID_PHONE_NUMBER")
    }
    return normalized.startsWith("+") ? normalized : `+${normalized}`
  }

  async tierPrice(tiers: Array<{ min_qty: number; max_qty?: number | null; tier_price_mmk: number | string }>, quantity: number): Promise<number | null> {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "INVALID_QUANTITY")
    }
    const tier = selectQuantityTier(tiers, quantity)
    return tier ? Number(tier.tier_price_mmk) : null
  }

  async voucherDiscount(input: {
    voucher: {
      is_active: boolean
      discount_type: string
      discount_value: number | string
      starts_at?: Date | string | null
      ends_at?: Date | string | null
      minimum_order_mmk: number | string
    }
    subtotalMmk: number
    now?: Date
  }): Promise<number> {
    const { voucher, subtotalMmk } = input
    const now = input.now ?? new Date()
    if (!voucher.is_active) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_DISABLED")
    if (voucher.starts_at && new Date(voucher.starts_at) > now) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_NOT_STARTED")
    if (voucher.ends_at && new Date(voucher.ends_at) < now) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_EXPIRED")
    if (subtotalMmk < Number(voucher.minimum_order_mmk)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_MINIMUM_NOT_MET")
    const amount = Number(voucher.discount_value)
    if (!Number.isFinite(amount) || amount <= 0) throw new MedusaError(MedusaError.Types.INVALID_DATA, "VOUCHER_INVALID_DISCOUNT")
    if (voucher.discount_type === "fixed") return Math.min(amount, subtotalMmk)
    if (voucher.discount_type === "percentage" && amount <= 100) return Math.floor(subtotalMmk * amount / 100)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "VOUCHER_INVALID_DISCOUNT")
  }
}

export default MaxxModuleService
