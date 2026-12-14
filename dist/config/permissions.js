"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHOP_ROLES = exports.ROLE_PERMISSIONS = exports.PERMISSIONS = void 0;
exports.resolvePermissions = resolvePermissions;
exports.hasPermission = hasPermission;
exports.PERMISSIONS = [
    'pos.use',
    'products.view', 'products.create', 'products.update', 'products.delete',
    'inventory.view', 'inventory.adjust', 'inventory.transfer',
    'barcodes.view', 'barcodes.manage',
    'sales.view', 'sales.create', 'sales.refund', 'sales.discount.override',
    'customers.view', 'customers.create', 'customers.update',
    'suppliers.view', 'suppliers.create', 'suppliers.update',
    'purchases.view', 'purchases.create', 'purchases.receive',
    'promotions.view', 'promotions.manage',
    'employees.view', 'employees.create', 'employees.update',
    'branches.view', 'branches.create', 'branches.update',
    'reports.view',
    'settings.view', 'settings.update',
    'billing.view', 'billing.submit',
    'audit.view',
];
const ALL = [...exports.PERMISSIONS];
exports.ROLE_PERMISSIONS = {
    SUPER_ADMIN: ALL,
    TENANT_OWNER: ALL,
    STORE_MANAGER: [
        'pos.use',
        'products.view', 'products.create', 'products.update',
        'inventory.view', 'inventory.adjust', 'inventory.transfer',
        'barcodes.view', 'barcodes.manage',
        'sales.view', 'sales.create', 'sales.refund',
        'customers.view', 'customers.create', 'customers.update',
        'suppliers.view', 'suppliers.create', 'suppliers.update',
        'purchases.view', 'purchases.create', 'purchases.receive',
        'promotions.view', 'promotions.manage',
        'employees.view', 'employees.create', 'employees.update',
        'branches.view', 'branches.update',
        'reports.view',
        'settings.view',
        'billing.view',
        'audit.view',
    ],
    CASHIER: [
        'pos.use',
        'products.view',
        'inventory.view',
        'sales.view', 'sales.create',
        'customers.view', 'customers.create',
        'billing.view',
    ],
    INVENTORY_CLERK: [
        'products.view', 'products.create', 'products.update',
        'inventory.view', 'inventory.adjust', 'inventory.transfer',
        'barcodes.view', 'barcodes.manage',
        'suppliers.view', 'suppliers.create', 'suppliers.update',
        'purchases.view', 'purchases.create', 'purchases.receive',
        'reports.view',
        'billing.view',
    ],
};
exports.SHOP_ROLES = ['TENANT_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_CLERK'];
function resolvePermissions(role, overrides = []) {
    const base = role === 'TENANT_OWNER' || role === 'SUPER_ADMIN' ? ALL : (exports.ROLE_PERMISSIONS[role] || []);
    const validOverrides = overrides.filter((p) => exports.PERMISSIONS.includes(p));
    // Overrides can only add permissions that exist and never remove owner rights.
    return Array.from(new Set([...base, ...validOverrides]));
}
function hasPermission(granted, permission) {
    return !!granted && granted.includes(permission);
}
