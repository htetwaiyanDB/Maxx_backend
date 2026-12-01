"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AUTHENTICATE = void 0;
exports.GET = GET;
exports.AUTHENTICATE = false;
async function GET(_req, res) {
    res.json({
        openapi: "3.0.3",
        info: {
            title: "MaxX Motorcycle Parts API",
            version: "1.0.0",
            description: "MaxX store endpoints for motorcycle catalog, quantity pricing, SMS phone verification, checkout and post-order requests.",
        },
        servers: [{ url: "/" }],
        components: {
            securitySchemes: {
                publishableKey: { type: "apiKey", in: "header", name: "x-publishable-api-key" },
                adminBearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
                customerBearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
            },
            schemas: {
                Error: {
                    type: "object",
                    properties: {
                        code: { type: "string" },
                        message: { type: "string" },
                    },
                },
                TimelineEvent: {
                    type: "object",
                    description: "One customer-facing order step. Internal audit actions are never returned.",
                    properties: {
                        stage: {
                            type: "string",
                            example: "order_dispatched",
                            description: "Customer-facing timeline stage",
                        },
                        action: { type: "string", example: "order.dispatched" },
                        occurred_at: { type: "string", format: "date-time", nullable: true },
                        note: { type: "string", nullable: true, description: "Cancellation reason, truncated to 120 characters" },
                    },
                },
                DispatchDetails: {
                    type: "object",
                    nullable: true,
                    properties: {
                        transport_company: { type: "string", nullable: true },
                        bus_gate: { type: "string", nullable: true },
                        gate_branch: { type: "string", nullable: true },
                        waybill_number: { type: "string", nullable: true },
                        consignment_receipt_image_url: { type: "string", nullable: true },
                        receiver_name: { type: "string", nullable: true },
                        courier_or_rider_name: { type: "string", nullable: true },
                        dispatched_at: { type: "string", format: "date-time", nullable: true },
                    },
                },
                MotorcycleModel: {
                    type: "object",
                    properties: {
                        id: { type: "string" },
                        brand_id: { type: "string" },
                        brand_name: { type: "string", nullable: true },
                        brand_slug: { type: "string", nullable: true },
                        name: { type: "string" },
                        name_my: { type: "string", nullable: true },
                        name_en: { type: "string", nullable: true },
                        slug: { type: "string", nullable: true },
                        model_year: { type: "integer", nullable: true },
                        year_from: { type: "integer", nullable: true },
                        year_to: { type: "integer", nullable: true },
                        engine_cc: { type: "integer", nullable: true },
                        trim: { type: "string", nullable: true },
                        variant: { type: "string", nullable: true },
                        is_active: { type: "boolean" },
                    },
                },
                Compatibility: {
                    type: "object",
                    properties: {
                        id: { type: "string" },
                        product_id: { type: "string" },
                        variant_id: { type: "string", nullable: true },
                        brand_id: { type: "string" },
                        brand_name: { type: "string", nullable: true },
                        model_id: { type: "string", nullable: true },
                        model_name: { type: "string", nullable: true },
                        motorcycle_model_id: { type: "string", nullable: true },
                        motorcycle_model_name: { type: "string", nullable: true },
                        year_from: { type: "integer", nullable: true },
                        year_to: { type: "integer", nullable: true },
                        variant: { type: "string", nullable: true },
                        is_guaranteed: { type: "boolean" },
                        verification_code: { type: "string", enum: ["guaranteed", "confirm_with_shop"] },
                        verification_label: {
                            type: "string",
                            example: "ဆိုင်နှင့် အတည်ပြုပါ",
                            description: "guaranteed -> အတည်ပြုနိုင်သည်, otherwise ဆိုင်နှင့် အတည်ပြုပါ",
                        },
                        notes: { type: "string", nullable: true },
                    },
                },
                OrderSummary: {
                    type: "object",
                    description: "My Orders card. `status` and `fulfillment_stage` mirror `order_status` and `delivery_status`.",
                    properties: {
                        id: { type: "string" },
                        display_id: { type: "string", example: "MAXX-20261130-0001" },
                        order_status: { type: "string" },
                        status: { type: "string" },
                        payment_status: { type: "string" },
                        delivery_status: { type: "string" },
                        fulfillment_stage: { type: "string" },
                        is_open: { type: "boolean" },
                        currency_code: { type: "string", example: "mmk" },
                        total_mmk: { type: "number" },
                        total_amount: { type: "number" },
                        item_count: { type: "integer" },
                        items_preview: { type: "array", maxItems: 3, items: { type: "object" } },
                        created_at: { type: "string", format: "date-time", nullable: true },
                        updated_at: { type: "string", format: "date-time", nullable: true },
                    },
                },
                OrderDetail: {
                    type: "object",
                    description: "Full order for its owner: the checkout payload plus address, dispatch details and timeline.",
                    properties: {
                        id: { type: "string" },
                        display_id: { type: "string" },
                        customer_name: { type: "string" },
                        phone_number: { type: "string" },
                        masked_phone: { type: "string", nullable: true, example: "+95******709" },
                        order_status: { type: "string" },
                        status: { type: "string" },
                        payment_status: { type: "string" },
                        delivery_status: { type: "string" },
                        fulfillment_stage: { type: "string" },
                        currency_code: { type: "string", example: "mmk" },
                        items: { type: "array", items: { type: "object" } },
                        item_count: { type: "integer" },
                        subtotal: { type: "number" },
                        shipping_fee: { type: "number" },
                        discount_amount: { type: "number" },
                        total_amount: { type: "number" },
                        subtotal_mmk: { type: "number" },
                        delivery_fee_mmk: { type: "number" },
                        discount_mmk: { type: "number" },
                        total_mmk: { type: "number" },
                        shipping_address: { type: "object" },
                        dispatch_details: { $ref: "#/components/schemas/DispatchDetails" },
                        timeline: { type: "array", items: { $ref: "#/components/schemas/TimelineEvent" } },
                    },
                },
                TrackedOrder: {
                    type: "object",
                    description: "Public tracking answer: no customer name, no full phone number, no street address.",
                    properties: {
                        display_id: { type: "string" },
                        order_status: { type: "string" },
                        status: { type: "string" },
                        payment_status: { type: "string" },
                        delivery_status: { type: "string" },
                        fulfillment_stage: { type: "string" },
                        masked_phone: { type: "string", nullable: true },
                        destination_region: { type: "string" },
                        destination_township: { type: "string" },
                        currency_code: { type: "string", example: "mmk" },
                        total_mmk: { type: "number" },
                        total_amount: { type: "number" },
                        item_count: { type: "integer" },
                        items_preview: { type: "array", maxItems: 3, items: { type: "object" } },
                        dispatch_details: { $ref: "#/components/schemas/DispatchDetails" },
                        timeline: { type: "array", items: { $ref: "#/components/schemas/TimelineEvent" } },
                        created_at: { type: "string", format: "date-time", nullable: true },
                        updated_at: { type: "string", format: "date-time", nullable: true },
                    },
                },
            },
        },
        paths: {
            "/store/maxx/brands": {
                get: {
                    summary: "List active motorcycle brands",
                    operationId: "listMotorcycleBrands",
                    security: [{ publishableKey: [] }],
                    responses: {
                        "200": {
                            description: "Active motorcycle brands",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: { brands: { type: "array", items: { type: "object" } } },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            "/store/maxx/compatibility": {
                get: {
                    summary: "Find product compatibility mappings",
                    description: "At least one filter is required. `product_id`/`variant_id` answer \"which motorcycles does this part fit\"; `model_id`/`brand_id` answer \"which parts fit my motorcycle\". Guaranteed fitments are returned first.",
                    operationId: "findProductCompatibility",
                    security: [{ publishableKey: [] }],
                    parameters: [
                        { name: "product_id", in: "query", schema: { type: "string" }, description: "Product ID" },
                        { name: "variant_id", in: "query", schema: { type: "string" }, description: "Product variant ID" },
                        { name: "model_id", in: "query", schema: { type: "string" }, description: "Motorcycle model ID" },
                        { name: "brand_id", in: "query", schema: { type: "string" }, description: "Motorcycle brand ID" },
                    ],
                    responses: {
                        "200": {
                            description: "Matching compatibility mappings",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            compatibilities: { type: "array", items: { $ref: "#/components/schemas/Compatibility" } },
                                            count: { type: "integer" },
                                        },
                                    },
                                },
                            },
                        },
                        "400": { description: "No filter sent", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/motorcycle-models": {
                get: {
                    summary: "List motorcycle models for the brand -> model picker",
                    description: "Returns active models only, unless `is_active=false` asks for archived ones. `q` matches the model name in either script as well as the brand name.",
                    operationId: "listStoreMaxxMotorcycleModels",
                    security: [{ publishableKey: [] }],
                    parameters: [
                        { name: "brand_id", in: "query", schema: { type: "string" }, description: "Restrict to one brand" },
                        { name: "q", in: "query", schema: { type: "string" }, description: "Name search, Myanmar or English" },
                        { name: "is_active", in: "query", schema: { type: "boolean", default: true } },
                    ],
                    responses: {
                        "200": {
                            description: "Matching motorcycle models",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            models: { type: "array", items: { $ref: "#/components/schemas/MotorcycleModel" } },
                                            count: { type: "integer" },
                                        },
                                    },
                                },
                            },
                        },
                        "400": { description: "Invalid is_active value", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "404": { description: "brand_id does not exist", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/orders": {
                get: {
                    summary: "List the signed-in customer's orders (My Orders)",
                    description: "Newest first. The customer id is taken from the verified session, never from the query string, so the list can only contain the caller's own orders.",
                    operationId: "listMyMaxxOrders",
                    security: [{ publishableKey: [], customerBearer: [] }],
                    parameters: [
                        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
                        { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
                        {
                            name: "status",
                            in: "query",
                            schema: { type: "string" },
                            description: "Comma-separated order statuses, e.g. `confirmed,preparing`",
                        },
                    ],
                    responses: {
                        "200": {
                            description: "One page of the caller's orders",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            orders: { type: "array", items: { $ref: "#/components/schemas/OrderSummary" } },
                                            count: { type: "integer" },
                                            limit: { type: "integer" },
                                            offset: { type: "integer" },
                                        },
                                    },
                                },
                            },
                        },
                        "400": { description: "Invalid limit, offset or status filter", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "401": { description: "No customer session", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/orders/track": {
                post: {
                    summary: "Track an order with its order number and phone number",
                    description: "Public. The order number plus the phone number used at checkout are the only credentials: a wrong number and an unknown order answer the same 404, and the payload never contains the customer name, the full phone number or the street address.",
                    operationId: "trackMaxxOrder",
                    security: [{ publishableKey: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["display_id", "phone_number"],
                                    properties: {
                                        display_id: { type: "string", example: "MAXX-20261130-0001" },
                                        phone_number: { type: "string", example: "+959123456789", description: "Spaces, dashes and parentheses are ignored" },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        "200": {
                            description: "Masked tracking view of the order",
                            content: {
                                "application/json": {
                                    schema: { type: "object", properties: { order: { $ref: "#/components/schemas/TrackedOrder" } } },
                                },
                            },
                        },
                        "400": { description: "Missing fields or invalid phone number", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "404": { description: "No order with that number and phone number", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/orders/{id}": {
                get: {
                    summary: "Read one of the signed-in customer's orders",
                    description: "`:id` accepts the internal id or the `MAXX-` order number. An order that belongs to another customer answers 404, identical to a missing one.",
                    operationId: "getMyMaxxOrder",
                    security: [{ publishableKey: [], customerBearer: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, schema: { type: "string" }, description: "Order id or MAXX- order number" },
                    ],
                    responses: {
                        "200": {
                            description: "Order detail including address, dispatch details and timeline",
                            content: {
                                "application/json": {
                                    schema: { type: "object", properties: { order: { $ref: "#/components/schemas/OrderDetail" } } },
                                },
                            },
                        },
                        "400": { description: "Empty id", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "401": { description: "No customer session", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "404": { description: "Order not found for this customer", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/pricing": {
                get: {
                    summary: "Check quantity-based variant tier pricing",
                    operationId: "getQuantityPriceTier",
                    security: [{ publishableKey: [] }],
                    parameters: [
                        { name: "variant_id", in: "query", required: true, schema: { type: "string" } },
                        { name: "quantity", in: "query", required: true, schema: { type: "integer", minimum: 1, maximum: 100000 } },
                    ],
                    responses: {
                        "200": {
                            description: "Matched tier, if any",
                            content: { "application/json": { schema: { type: "object", properties: { variant_id: { type: "string" }, quantity: { type: "integer" }, currency_code: { type: "string", example: "mmk" }, tier_applied: { type: "boolean" }, unit_price_mmk: { type: "number", nullable: true }, tier: { type: "object", nullable: true } } } } },
                        },
                        "400": { description: "Missing or invalid query parameters", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/admin/maxx/motorcycle-brands": {
                get: {
                    summary: "List motorcycle brands",
                    operationId: "listMaxxMotorcycleBrands",
                    security: [{ adminBearer: [] }],
                    responses: { "200": { description: "Brand records" } },
                },
                post: {
                    summary: "Create a motorcycle brand",
                    operationId: "createMaxxMotorcycleBrand",
                    security: [{ adminBearer: [] }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name", "slug"], properties: { name: { type: "string" }, slug: { type: "string" }, name_my: { type: "string" }, name_en: { type: "string" }, sort_order: { type: "integer" } } } } } },
                    responses: { "201": { description: "Brand created" }, "400": { description: "Invalid brand data" } },
                },
            },
            "/admin/maxx/motorcycle-models": {
                get: {
                    summary: "List motorcycle models; optionally filter by brand_id",
                    operationId: "listMaxxMotorcycleModels",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "brand_id", in: "query", schema: { type: "string" } }],
                    responses: { "200": { description: "Model records" } },
                },
                post: {
                    summary: "Create a model under a motorcycle brand",
                    operationId: "createMaxxMotorcycleModel",
                    security: [{ adminBearer: [] }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["brand_id", "name"], properties: { brand_id: { type: "string" }, name: { type: "string" }, name_my: { type: "string" }, name_en: { type: "string" }, model_year: { type: "integer" }, trim: { type: "string" }, variant: { type: "string" }, metadata: { type: "object" } } } } } },
                    responses: { "201": { description: "Model created" }, "404": { description: "Brand not found" } },
                },
            },
            "/admin/maxx/compatibilities": {
                get: {
                    summary: "List product-to-motorcycle compatibility mappings",
                    operationId: "listMaxxCompatibilities",
                    security: [{ adminBearer: [] }],
                    parameters: ["product_id", "variant_id", "brand_id", "model_id"].map((name) => ({ name, in: "query", schema: { type: "string" } })),
                    responses: { "200": { description: "Compatibility records" } },
                },
                post: {
                    summary: "Map a product or variant to a motorcycle brand/model",
                    operationId: "createMaxxCompatibility",
                    security: [{ adminBearer: [] }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["product_id", "brand_id"], properties: { product_id: { type: "string" }, variant_id: { type: "string" }, brand_id: { type: "string" }, model_id: { type: "string" }, year_from: { type: "integer" }, year_to: { type: "integer" }, variant: { type: "string" }, is_guaranteed: { type: "boolean", default: false } } } } } },
                    responses: { "201": { description: "Compatibility mapping created" }, "400": { description: "Invalid mapping data" }, "404": { description: "Product or brand not found" } },
                },
            },
            "/store/maxx/auth/otp/send": {
                post: {
                    summary: "Send a one-time code by SMS to a phone number",
                    operationId: "sendMaxxPhoneOtp",
                    security: [{ publishableKey: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["phone"],
                                    properties: {
                                        phone: { type: "string", example: "+959123456789", description: "E.164 phone number; spaces, dashes and parentheses are stripped" },
                                        purpose: { type: "string", enum: ["login", "guest_order", "account_recovery"], default: "login" },
                                        device_id: { type: "string", maxLength: 128 },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        "201": {
                            description: "Challenge created and the SMS code handed to the provider",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            challenge: {
                                                type: "object",
                                                properties: {
                                                    id: { type: "string" },
                                                    phone_number: { type: "string" },
                                                    purpose: { type: "string" },
                                                    attempts: { type: "integer" },
                                                    max_attempts: { type: "integer" },
                                                    expires_at: { type: "string", format: "date-time" },
                                                },
                                            },
                                            expires_in_seconds: { type: "integer", example: 600 },
                                            resend_after_seconds: { type: "integer", example: 60 },
                                        },
                                    },
                                },
                            },
                        },
                        "400": { description: "Invalid phone number or purpose, resend cooldown still active, or hourly send limit reached", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "500": { description: "SMS provider not configured or unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/auth/otp/verify": {
                post: {
                    summary: "Verify the SMS code, sign the customer in and merge their guest cart",
                    description: "Verifies the code with the SMS provider and, for the `login` and `account_recovery` purposes, returns a customer JWT. Send it back as `Authorization: Bearer <token>` on customer routes such as `GET /store/customers/me`. The `guest_order` purpose only proves the number and returns `token: null`.",
                    operationId: "verifyMaxxPhoneOtp",
                    security: [{ publishableKey: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["challenge_id", "phone", "code"],
                                    properties: {
                                        challenge_id: { type: "string", description: "challenge.id returned by the send endpoint" },
                                        phone: { type: "string", example: "+959123456789" },
                                        code: { type: "string", pattern: "^\\d{4,10}$" },
                                        email: {
                                            type: "string",
                                            format: "email",
                                            description: "Optional. Links the verified phone to this existing customer, or sets it on the customer created on first sign-in.",
                                        },
                                        cart_id: {
                                            type: "string",
                                            description: "Optional guest cart to hand over to the customer. A stale or completed cart never fails the sign-in.",
                                        },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        "200": {
                            description: "Code verified, challenge consumed and, for account purposes, a customer token issued",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            verified: { type: "boolean", example: true },
                                            challenge: {
                                                type: "object",
                                                properties: {
                                                    challenge_id: { type: "string" },
                                                    phone_number: { type: "string" },
                                                    purpose: { type: "string" },
                                                    verified_at: { type: "string", format: "date-time" },
                                                },
                                            },
                                            customer_id: { type: "string", nullable: true, example: "cus_123" },
                                            token: {
                                                type: "string",
                                                nullable: true,
                                                description: "Customer JWT for `Authorization: Bearer`. Null for the `guest_order` purpose.",
                                            },
                                            token_type: { type: "string", nullable: true, example: "Bearer" },
                                            cart_transferred: {
                                                type: "boolean",
                                                nullable: true,
                                                description: "Null when no cart_id was sent, false when the transfer failed.",
                                            },
                                        },
                                    },
                                },
                            },
                        },
                        "400": { description: "Invalid, expired or already verified code, invalid email, or invalid cart ID", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "404": { description: "Challenge not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "500": { description: "SMS provider not configured or unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    },
                },
            },
            "/store/maxx/checkout": {
                post: {
                    summary: "Turn the signed-in customer's cart into a MaxX order",
                    description: "Requires a customer JWT whose phone number was SMS verified. Send `x-idempotency-key` (or `idempotency_key` in the body); a repeated key returns the order already created with `replayed: true` and HTTP 200 instead of creating a second one. Stock is held for the order when `STOCK_RESERVATION_ENABLED=true`.",
                    operationId: "createMaxxOrder",
                    security: [{ publishableKey: [], customerBearer: [] }],
                    parameters: [
                        {
                            name: "x-idempotency-key",
                            in: "header",
                            schema: { type: "string", minLength: 8, maxLength: 128 },
                            description: "Client-generated key that makes the submit safe to retry",
                        },
                    ],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["cart_id"],
                                    properties: {
                                        cart_id: { type: "string", description: "Open cart owned by the signed-in customer" },
                                        customer_name: { type: "string", maxLength: 120 },
                                        phone_number: {
                                            type: "string",
                                            example: "+959123456789",
                                            description: "Optional. Must match the verified number or the request fails with PHONE_NUMBER_NOT_VERIFIED.",
                                        },
                                        region: { type: "string", example: "yangon" },
                                        township: { type: "string" },
                                        delivery_preference: { type: "string", enum: ["delivery", "pickup"] },
                                        voucher_code: { type: "string" },
                                        note: { type: "string", maxLength: 500 },
                                        idempotency_key: { type: "string", description: "Accepted as an alternative to the header" },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        "201": {
                            description: "Order created",
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            order: { type: "object", description: "Public order projection; no internal metadata or actor ids" },
                                            replayed: { type: "boolean", example: false },
                                        },
                                    },
                                },
                            },
                        },
                        "200": { description: "Same idempotency key replayed; body is identical to the 201 response with `replayed: true`" },
                        "400": { description: "MAXX_CART_ID_REQUIRED, MAXX_INVALID_IDEMPOTENCY_KEY or invalid delivery data", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "401": { description: "CUSTOMER_AUTH_REQUIRED", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "404": { description: "MAXX_CART_NOT_FOUND", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                        "409": {
                            description: "PHONE_VERIFICATION_REQUIRED, PHONE_NUMBER_NOT_VERIFIED, MAXX_CART_ALREADY_COMPLETED, MAXX_CART_OWNERSHIP_MISMATCH, MAXX_CART_CURRENCY_NOT_SUPPORTED, VOUCHER_NOT_FOUND, VOUCHER_USAGE_LIMIT_REACHED or MAXX_OUT_OF_STOCK",
                            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
                        },
                    },
                },
            },
            "/store/orders/{order_id}/viber-handoff": {
                get: {
                    summary: "Get read-only Viber handoff details for an existing order",
                    operationId: "getViberHandoff",
                    security: [{ publishableKey: [] }],
                    parameters: [{ name: "order_id", in: "path", required: true, schema: { type: "string" } }],
                    responses: { "200": { description: "Handoff link, support contact and hours" }, "404": { description: "Order not found" } },
                },
            },
            "/store/orders/{order_id}/after-sales": {
                post: {
                    summary: "Submit an authenticated customer after-sales case",
                    operationId: "submitAfterSalesCase",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "order_id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["case_type"], properties: { case_type: { type: "string", enum: ["wrong_item", "damaged_item", "missing_item", "undelivered", "return_request"] }, item_references: { type: "array", items: { type: "object" } }, notes: { type: "string" }, photo_urls: { type: "array", items: { type: "string" } } } } } } },
                    responses: { "201": { description: "After-sales case created" }, "401": { description: "Customer authentication required" }, "404": { description: "Order not found" } },
                },
            },
            "/store/orders/{order_id}/cancel": {
                post: {
                    summary: "Cancel an unpaid order owned by the authenticated customer",
                    operationId: "cancelCustomerMaxxOrder",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "order_id", in: "path", required: true, schema: { type: "string" } }],
                    responses: { "200": { description: "Order cancelled" }, "401": { description: "Customer authentication required" }, "409": { description: "Order cannot be cancelled" } },
                },
            },
            "/admin/maxx/orders/{id}/confirm-details": {
                post: {
                    summary: "Confirm delivery details and send payment instructions",
                    operationId: "confirmMaxxOrderDetails",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["customer_agreed", "agreement_note", "delivery_details", "delivery_fee_mmk"], properties: { customer_agreed: { type: "boolean", enum: [true] }, agreement_note: { type: "string" }, delivery_details: { type: "object" }, delivery_fee_mmk: { type: "number", minimum: 0 } } } } } },
                    responses: { "200": { description: "Order moved to awaiting payment" }, "400": { description: "Invalid or incomplete confirmation" }, "403": { description: "Staff role not configured or not allowed" } },
                },
            },
            "/admin/maxx/orders/{id}/payment-proof": {
                post: {
                    summary: "Attach payment evidence without marking payment as paid",
                    operationId: "submitMaxxPaymentProof",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["media", "claimed_amount_mmk"], properties: { media: { type: "array", items: { type: "string" } }, claimed_amount_mmk: { type: "number" }, payer_note: { type: "string" } } } } } },
                    responses: { "200": { description: "Evidence added; payment awaits verification" } },
                },
            },
            "/admin/maxx/orders/{id}/verify-payment": {
                post: {
                    summary: "Verify or reject payment evidence",
                    operationId: "verifyMaxxPayment",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["decision", "received_amount_mmk", "payment_method_id"], properties: { decision: { type: "string", enum: ["approve", "reject", "partial", "overpaid", "disputed"] }, received_amount_mmk: { type: "number" }, payment_method_id: { type: "string" }, transaction_reference: { type: "string" }, paid_at: { type: "string", format: "date-time" }, verification_note: { type: "string" } } } } } },
                    responses: { "200": { description: "Payment decision recorded" }, "409": { description: "Payment amount mismatch" } },
                },
            },
            "/admin/maxx/orders/{id}/resolve-refund": {
                post: {
                    summary: "Record completion or failure of a manually processed refund",
                    operationId: "resolveMaxxRefund",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["decision"], properties: { decision: { type: "string", enum: ["refunded", "refund_failed"] }, refund_amount_mmk: { type: "number" }, refund_method: { type: "string" }, refund_reference: { type: "string" }, refund_reason: { type: "string" } } } } } },
                    responses: { "200": { description: "Refund result recorded" }, "409": { description: "No refund is pending" } },
                },
            },
            "/admin/maxx/orders/{id}/fulfillment-stage": {
                post: {
                    summary: "Advance paid order through preparing and packed stages",
                    operationId: "setMaxxFulfillmentStage",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["stage"], properties: { stage: { type: "string", enum: ["preparing", "packed"] } } } } } },
                    responses: { "200": { description: "Fulfillment stage updated" }, "409": { description: "Payment required or invalid transition" } },
                },
            },
            "/admin/maxx/orders/{id}/dispatch": {
                post: {
                    summary: "Record carrier handoff and dispatch details",
                    operationId: "dispatchMaxxOrder",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["dispatch_details"], properties: { dispatch_details: { type: "object" } } } } } },
                    responses: { "200": { description: "Order dispatched" }, "409": { description: "Order is unpaid or not packed" } },
                },
            },
            "/admin/maxx/orders/{id}/delivery-status": {
                post: {
                    summary: "Update delivery tracking status",
                    operationId: "updateMaxxDeliveryStatus",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["delivery_status"], properties: { delivery_status: { type: "string", enum: ["in_transit", "arrived_at_gate", "ready_for_collection", "delivered", "delivered_collected", "failed", "completed"] }, details: { type: "object" } } } } } },
                    responses: { "200": { description: "Delivery status updated" } },
                },
            },
            "/admin/maxx/orders/{id}/cancel": {
                post: {
                    summary: "Cancel an unpaid order with a required reason",
                    operationId: "cancelMaxxOrder",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["cancel_reason"], properties: { cancel_reason: { type: "string", enum: ["no_stock", "no_payment", "no_customer_response", "customer_requested", "other"] } } } } } },
                    responses: { "200": { description: "Order cancelled" }, "409": { description: "Order cannot be cancelled" } },
                },
            },
            "/admin/maxx/orders/{id}/packing-slip-data": {
                get: {
                    summary: "Get structured packing slip data",
                    operationId: "getMaxxPackingSlipData",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    responses: { "200": { description: "Packing slip data" }, "404": { description: "Order not found" } },
                },
            },
            "/admin/maxx/after-sales/{id}/resolve": {
                post: {
                    summary: "Approve or reject an after-sales case",
                    operationId: "resolveMaxxAfterSalesCase",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["decision"], properties: { decision: { type: "string", enum: ["approve", "reject"] }, note: { type: "string" }, restock: { type: "boolean" }, refund_amount_mmk: { type: "number" }, refund_method: { type: "string" }, refund_reference: { type: "string" } } } } } },
                    responses: { "200": { description: "Case resolved" }, "404": { description: "Case not found" } },
                },
            },
            "/admin/maxx/reports": {
                get: {
                    summary: "Order lifecycle and paid sales overview",
                    operationId: "getMaxxReportSummary",
                    security: [{ adminBearer: [] }],
                    parameters: [{ name: "from", in: "query", schema: { type: "string", format: "date-time" } }, { name: "to", in: "query", schema: { type: "string", format: "date-time" } }],
                    responses: { "200": { description: "Counts and sales totals" } },
                },
            },
            "/admin/maxx/reports/orders-csv": {
                get: {
                    summary: "Download orders report as CSV",
                    operationId: "exportMaxxOrdersCsv",
                    security: [{ adminBearer: [] }],
                    responses: {
                        "200": {
                            description: "CSV file",
                            content: { "text/csv": { schema: { type: "string" } } },
                        },
                    },
                },
            },
        },
    });
}
