import type { TablerIcon } from "@tabler/icons-react"
import {
  IconBox,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCalculator,
  IconCash,
  IconCurrencyNaira,
  IconGift,
  IconLayoutDashboard,
  IconLayoutGrid,
  IconMail,
  IconMapPin,
  IconPackage,
  IconPhotoVideo,
  IconShoppingCart,
  IconClipboardList,
  IconTruck,
  IconUser,
  IconUsers,
} from "@tabler/icons-react"

export type NavLink = {
  name: string
  path: string
  icon: TablerIcon
}

export const navLinks: NavLink[] = [
  {
    name: "Dashboard",
    path: "/admin",
    icon: IconLayoutDashboard,
  },
  {
    name: "Shipments",
    path: "/admin/shipments",
    icon: IconTruck,
  },
  {
    name: "Packages",
    path: "/admin/packages",
    icon: IconPackage,
  },
  {
    name: "Inventory",
    path: "/admin/inventory",
    icon: IconBox,
  },
  {
    name: "Procurement",
    path: "/admin/procurement",
    icon: IconClipboardList,
  },
  {
    name: "Users",
    path: "/admin/users",
    icon: IconUsers,
  },
  {
    name: "Warehouses",
    path: "/admin/warehouses",
    icon: IconBuildingWarehouse,
  },
  {
    name: "Marketplace",
    path: "/admin/marketplace",
    icon: IconBuildingStore,
  },
  {
    name: "Shop catalog",
    path: "/admin/shop_catalog",
    icon: IconLayoutGrid,
  },
  {
    name: "Media",
    path: "/admin/media",
    icon: IconPhotoVideo,
  },
  {
    name: "Orders",
    path: "/admin/orders",
    icon: IconShoppingCart,
  },
  {
    name: "Payment confirmations",
    path: "/admin/payments/confirmations",
    icon: IconCash,
  },
  {
    name: "Payment Summary",
    path: "/admin/payments/summary",
    icon: IconCurrencyNaira,
  },
  {
    name: "Loyalty & Rewards",
    path: "/admin/loyalty",
    icon: IconGift,
  },
  {
    name: "Delivery Zones",
    path: "/admin/delivery_zones",
    icon: IconMapPin,
  },
  {
    name: "Shipping Quote",
    path: "/admin/quote",
    icon: IconCalculator,
  },
  {
    name: "Pricing List",
    path: "/admin/pricing_list",
    icon: IconCurrencyNaira,
  },
  {
    name: "Inbox",
    path: "/admin/inbox",
    icon: IconMail,
  },
  {
    name: "Profile",
    path: "/admin/profile",
    icon: IconUser,
  },
]
