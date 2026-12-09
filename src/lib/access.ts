import type { Access, FieldAccess } from 'payload'
import { staffIdentity } from './rbac/identity'

// Staff = people in the `users` collection (they use /admin).
// Customers = shoppers in the `customers` collection (they use the storefront only).
// `Boolean(req.user)` is NOT a staff check once shoppers can log in, so always use these.
// Staff must be an ACTIVE `users` account with a known role. An inactive or role-less account has no authority,
// and a missing role is no longer treated as admin (RBAC B02). Legacy `admin` still means Super Admin, `finance` Finance Manager.
// Finer permissions come from lib/rbac/engine.ts (`can`); these two helpers stay as the coarse gates until B06 replaces them.
export const isStaffUser = (user: any): boolean => staffIdentity(user) !== null
export const isAdminUser = (user: any): boolean => staffIdentity(user)?.role === 'superAdmin'
export const isCustomerUser = (user: any): boolean => !!user && user.collection === 'customers'

export const staffOnly: Access = ({ req }) => isStaffUser(req.user)
export const adminOnly: Access = ({ req }) => isAdminUser(req.user)
export const staffField: FieldAccess = ({ req }) => isStaffUser(req.user)

// Short names used by the collection files (Orders.ts and others). Same rules as staffOnly / adminOnly:
// staff = people in the `users` collection, admin = staff whose role is admin (or has no role yet).
// Shoppers (the `customers` collection) never pass either check.
export const isStaff: Access = staffOnly
export const isAdmin: Access = adminOnly