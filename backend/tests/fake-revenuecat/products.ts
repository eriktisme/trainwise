/** By the store's identifier, as webhooks and the SDK name them; the REST API uses `id`. */
export const PRODUCTS = {
  'trainwise.monthly': { id: 'prodmonthly', days: 30, price: 13.99 },
  'trainwise.yearly': { id: 'prodyearly', days: 365, price: 139.99 },
} as const

export type Product = keyof typeof PRODUCTS
