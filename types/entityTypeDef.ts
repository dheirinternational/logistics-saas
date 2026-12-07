import { Timestamp } from "next/dist/server/lib/cache-handlers/types"
import { ShippingType } from "./miscallaneous"
import { IncomingPackageStatus, PackageStatus, ProductStatus, ShipmentStatus } from "./statusTypes"

export type User = {
    id: string // unique
    first_name: string
    last_name: string
    email: string // unique
    role: string
    phone: string // unique
    profile_img: string
    created_at: string
}

export type Admin = {
    id: string // u
    user_id: string // Fk -> Users(id)
}

export type Staff = {
    id: string // unique
    user_id: string // FK -> Users(id)
    position: string | null
    // department_id: string | null
    status: null
}

export type Customer = {
    id: string
    user_id: string // FK -> Users(id)
    code: string // unique e.g KRC2530 
}

export type Shipment = {
    id: number // unique
    tracking_number: string // unique
    customer_code: string // FK -> Customer(code)
    origin_warehouse_id: string // FK -> Warehouse(id)
    destination_warehouse_id: string  // FK -> Warehouse(id) 
    status: ShipmentStatus
    channel: ShippingType
    shipping_note?: string
    shipment_note?: string
    total_cost: number
    total_weight?: number
    total_weight_unit?: "kg" | "cbm"
    total_pieces?: number
    loading_date?: string
    expected_arrival_date?: string
    effective_loading_date?: string | null
    effective_expected_arrival_date?: string | null
    air_gz_weight?: number
    air_gz_weight_unit?: "kg" | "cbm" | string
    air_gz_cost?: number
    air_gz_pieces?: number
    air_gz_loading_date?: string
    air_gz_expected_arrival_date?: string
    air_hk_weight?: number
    air_hk_weight_unit?: "kg" | "cbm" | string
    air_hk_cost?: number
    air_hk_pieces?: number
    air_hk_loading_date?: string
    air_hk_expected_arrival_date?: string
    sea_weight?: number
    sea_weight_unit?: "kg" | "cbm" | string
    sea_cost?: number
    sea_pieces?: number
    sea_loading_date?: string
    sea_expected_arrival_date?: string
    pricing_breakdown?: unknown
    payment_time: "before" | "after"
    paid_for: boolean
    auto_status?: boolean
    created_at: string
    updated_at?: string | null
    status_updated_at?: string | null
    arrived_at?: string | null
    user_id: number // FK -> Users(id)
    images?: ShipmentImage[]
    admin_reply?: string
}

export type Warehouse = {
    id: number  // unique
    name: string 
    recipient_name: null | string
    phone: null | string
    country: string
    province? : string | null
    city: string
    district?: string | null
    street: string | null
    building: string | null 
    postal_code: string 
    created_at: string
    capacity: string
    manager_id: number  // (FK -> staff)
    type: "air" | "sea" | "local"
}

export type Address = {
    id: number  // unique
    user_id: number  // Fk -> Users(id)
    country: string
    state : string 
    city: string
    street: string 
    postal_code: string 
    created_at: string
}

export type Payment = {
    id: string // unique
    shipment_tracking_number: string // (FK -> Shipments(tracking_number))
    user_id: number // (FK -> users(id))
    customer_code: string  // (Fk -> Customers(id))
    amount: number
    channel: string
    status: "pending" | "failed" | "paid" | "awaiting_confirmation"
    transaction_ref: string
    fees: number    
    paid_at: string
    created_at: string
}

// export type StaffAssignment = {
//     id: string
//     staff_id: string  // Fk -> Staffs(id)
//     shipment_id: string  // Fk -> Shipments(id)
//     role: string
//     assigned_at: string
// }


export type IncomingPackage = {
    id: number // u
    user_id: number 
    customer_code: string  // Fk -> Customer(code)
    incoming_tracking_number: string
    warehouse_id: string
    status: IncomingPackageStatus
    declared_item_name: string
    declared_item_quantity: number
    declared_item_weight: number 
    declared_item_weight_unit?: "kg" | "cbm"
    created_at: string
    customer_note: string
}



export type Package = {
    id: number // unique
    incoming_package_id: string  // FK -> IncomingPackage(id)
    package_name: string
    user_id: number  // Fk -> Users(id)
    customer_code: string // Fk -> Customers(code)
    warehouse_id: number // Fk -> Warehouses(id)
    weight: number
    weight_unit?: "kg" | "cbm"
    amount: number
    condition: "good" | "damaged"
    status: PackageStatus
    received_at: string
    stored_at: string
    created_at: string
}

export type ShippingRequest = {
    id: string // u
    user_id: number  // Fk -> Users(id)
    customer_code: string //  Fk -> Customers(code)
    package_ids: string[]
    channel: ShippingType
    status: "pending" | "vetted" | "rejected" | "accepted"
    wrapping: "bubble" | "normal"
    created_at: string
    payment_time: "before" | "after"
    shipping_note: string
    total_weight: number
    total_weight_unit?: "kg" | "cbm"
    total_pieces?: number
    loading_date?: string
    expected_arrival_date?: string
    effective_loading_date?: string | null
    effective_expected_arrival_date?: string | null
    air_gz_weight?: number
    air_gz_weight_unit?: "kg" | "cbm" | string
    air_gz_cost?: number
    air_gz_pieces?: number
    air_gz_loading_date?: string
    air_gz_expected_arrival_date?: string
    air_hk_weight?: number
    air_hk_weight_unit?: "kg" | "cbm" | string
    air_hk_cost?: number
    air_hk_pieces?: number
    air_hk_loading_date?: string
    air_hk_expected_arrival_date?: string
    sea_weight?: number
    sea_weight_unit?: "kg" | "cbm" | string
    sea_cost?: number
    sea_pieces?: number
    sea_loading_date?: string
    sea_expected_arrival_date?: string
    pricing_breakdown?: unknown
    total_price?: number
    customer_note: string
    packaging: string
    rejection_note?: string
    admin_reply?: string
    packages?: {
        id: number
        incoming_package_id: string
        package_name: string
        weight: number
        weight_unit: string
        status: string
    }[]
}


export type PackageImage = {
    id: number // unique
    package_id: number // (FK -> Packages)
    image_url: string // unique
    alt_text: string
    created_at: string
}

export type ShipmentImage = {
    id: number // unique
    shipment_id: number // (FK -> Shipments)
    image_url: string // unique
    alt_text: string
    created_at: string
}

// Processed means it's been converted to processed







// DEAL WITH THIS LATER

export type TrackingEvent = {
    id: string // unique
    shipment_id: string // (Fk -> shipment)
    status: string
    location: string
    timestamp: string
    notes: string
}

export type Carrier = {
    id: string
    name: string
    contact_info: string
    tracking_api: string
}

export type PricingRule = {
    id: string // unique
    base_price: number
    price_per_kg: number
    price_per_km: number
    region: string
    carrier_id: string // (FK -> shipment)
}


export type Notification = {
    id: string // unique
    user_id: string // (Fk -> User)
    title: string
    message: string
    is_read: boolean
    type: string
    link?: string
    created_at: string
}

// export type ActivityLog = {
//     id: string // unique
//     user_id: string // (FK -> User)
//     action: string
//     entity: string
//     entity_id: string
//     time_stamp: string
// }

export type Country = {
    id: string // unique
    iso: string // unique 
    name: string 
    created_at: Timestamp
}

export type Product = {
    id: number // unique
    name: string
    description: string
    category_id: number
    price: number
    discount_price?: number
    discount_min_qty?: number | null
    /** @deprecated No longer edited in admin UI */
    cost_price?: number
    stock_quantity: number
    /** @deprecated No longer edited in admin UI */
    low_stock_threshold?: number
    weight: number
    weight_unit?: "kg" | "cbm"
    status: ProductStatus
    is_featured: boolean
    created_by: string
    updated_by: string
    created_at: string
    updated_at: string
    /** Primary (or first) product image for admin lists */
    cover_image_url?: string | null
    cover_media_type?: "image" | "video" | null
}

export type CartProduct = {
    id: number // unique
    name: string
    price: number
    discount_price: number
    discount_min_qty?: number | null
    quantity: number
    image: string
    amount_to_be_ordered: number
}

export type ProductCategory = {
    id: number, // unique
    name: string,
    description: string,
    created_at: string
}

export type ProductImage = {
    id: number // unique
    product_id: number // (FK -> Proudtc)
    image_url: string // unique
    alt_text: string
    media_type?: "image" | "video"
    is_primary?: boolean
    created_at: string
}



export type Order = {

    id: number // unique
    order_id: string // unique
    user_id: number // FK -> users(id)
    customer_code: string // FK -> customers(id)
    total_price: number
    extra_charges: number
    delivery_fee: number
    destination_address: string
    payment_type: "transfer"
    payment_status?: "pending" | "paid" | "failed" | "awaiting_confirmation" | "abandoned"
    latest_manual_payment_status?: "awaiting_confirmation" | "confirmed" | "rejected" | "superseded" | null
    latest_manual_payment_admin_note?: string | null
    status: "Confirmed" | "preparing" | "shipped" | "delivered" | "cancelled"
    product_ids: string[]
    created_at: string
    updated_at: string
    updated_by: string // Fk -> users(id)
}


export type DeliveryZonePrice = {
    id: number  
    state_id: number
    price: number
}













export type AirPricingTemplate = {
    id: number,
    name: "normal_goods" | "special_goods",
    price: number,
    min_duration: number,
    max_duration: number,
    clearance: number 
    duration_type: "days" | "weeks" | "months"
    rate_unit?: "kg" | "cbm"
} 

export type ExpressPricingTemplate = {
    id: number,
    name: string,
    price: number,
    min_duration: number,
    max_duration: number,
    clearance: number 
    duration_type: "days" | "weeks" | "months"
    rate_unit?: "kg" | "cbm"
}

export type SeaPricingTemplate = {
    id: number,
    name: string,
    price: number,
    min_duration: number,
    max_duration: number,
    clearance: number 
    duration_type: "days" | "weeks" | "months"
    rate_unit?: "kg" | "cbm"
}

export type State = {
    id: number
    name: string
}


export type DeliveryZones = {
    id: number
    state_id: number
    price: number
}


export type Reviews = {
    id: number
    review: string
    name: string
    user_id: number // fk -> users(id)
    rating: number
    created_at: Date
}