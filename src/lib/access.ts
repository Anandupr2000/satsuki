import type { Access, FieldAccess } from 'payload'

// Staff = people in the `users` collection (they use /admin).
// Customers = shoppers in the `customers` collection (they use the storefront only).
// `Boolean(req.user)` is NOT a staff check once shoppers can log in, so always use these.
export const isStaffUser = (user: any): boolean => !!user && user.collection === 'users'
export const isAdminUser = (user: any): boolean => isStaffUser(user) && (user.role ?? 'admin') === 'admin'
export const isCustomerUser = (user: any): boolean => !!user && user.collection === 'customers'

export const staffOnly: Access = ({ req }) => isStaffUser(req.user)
export const adminOnly: Access = ({ req }) => isAdminUser(req.user)
export const staffField: FieldAccess = ({ req }) => isStaffUser(req.user)

// Short names used by the collection files (Orders.ts and others). Same rules as staffOnly / adminOnly:
// staff = people in the `users` collection, admin = staff whose role is admin (or has no role yet).
// Shoppers (the `customers` collection) never pass either check.
export const isStaff: Access = staffOnly
export const isAdmin: Access = adminOnly