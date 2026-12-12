-- ============================================================
-- OmniRetail POS · Multi-Branch & Barcode Enhancements
-- ============================================================

-- Ensure branches for demo tenant
INSERT INTO branches (id, tenant_id, name) VALUES
  ('22222222-2222-2222-2222-222222222223', '11111111-1111-1111-1111-111111111111', 'Airport Kiosk'),
  ('22222222-2222-2222-2222-222222222224', '11111111-1111-1111-1111-111111111111', 'Mall Outlet')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

-- Ensure inventory levels for all products across all branches
-- 1. Airport Kiosk
INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
SELECT 
  p.tenant_id,
  p.id,
  '22222222-2222-2222-2222-222222222223'::uuid,
  CASE 
    WHEN p.sku = 'PS5-001'    THEN 4
    WHEN p.sku = 'IPH-16P'    THEN 3
    WHEN p.sku = 'DJK-M-BLK'  THEN 6
    WHEN p.sku = 'GME-TRD-01' THEN 1
    WHEN p.sku = 'BND-GAMER'  THEN 2
    WHEN p.sku = 'DEP-MUG-04' THEN 30
    WHEN p.sku = 'AIR-PRO2'   THEN 0  -- Out of stock at Airport Kiosk for testing
    WHEN p.sku = 'DJK-XL-IND' THEN 1
    WHEN p.sku = 'COKE-500'   THEN 45
    ELSE 10
  END,
  CASE WHEN p.sku = 'DEP-MUG-04' THEN 10 ELSE 2 END
FROM products p
WHERE p.tenant_id = '11111111-1111-1111-1111-111111111111'
ON CONFLICT (product_id, branch_id) DO UPDATE 
SET qty_on_hand = EXCLUDED.qty_on_hand, reorder_threshold = EXCLUDED.reorder_threshold;

-- 2. Mall Outlet
INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
SELECT 
  p.tenant_id,
  p.id,
  '22222222-2222-2222-2222-222222222224'::uuid,
  CASE 
    WHEN p.sku = 'PS5-001'    THEN 8
    WHEN p.sku = 'IPH-16P'    THEN 5
    WHEN p.sku = 'DJK-M-BLK'  THEN 20
    WHEN p.sku = 'GME-TRD-01' THEN 0  -- Out of stock at Mall Outlet for testing
    WHEN p.sku = 'BND-GAMER'  THEN 4
    WHEN p.sku = 'DEP-MUG-04' THEN 40
    WHEN p.sku = 'AIR-PRO2'   THEN 8
    WHEN p.sku = 'DJK-XL-IND' THEN 5
    WHEN p.sku = 'COKE-500'   THEN 80
    ELSE 15
  END,
  CASE WHEN p.sku = 'DEP-MUG-04' THEN 10 ELSE 3 END
FROM products p
WHERE p.tenant_id = '11111111-1111-1111-1111-111111111111'
ON CONFLICT (product_id, branch_id) DO UPDATE 
SET qty_on_hand = EXCLUDED.qty_on_hand, reorder_threshold = EXCLUDED.reorder_threshold;

-- Update barcode_assigned_at for products where it was NULL
UPDATE products 
SET barcode_assigned_at = COALESCE(barcode_assigned_at, created_at, NOW())
WHERE barcode IS NOT NULL AND barcode_assigned_at IS NULL;
