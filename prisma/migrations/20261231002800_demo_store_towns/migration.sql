-- Step 16: the towns the HD, PT and PH footers draw ("© 2026 Kgosi demo:
-- Home decor · Johannesburg", "… Pet supplies · Midrand", "… Phone
-- accessories · Sandton"). Only where no town is set, so an owner's own is kept.
UPDATE "Store" SET "town" = 'Johannesburg' WHERE "slug" = 'kgosi-demo-home-decor' AND "town" = '';
UPDATE "Store" SET "town" = 'Midrand' WHERE "slug" = 'kgosi-demo-pet-supplies' AND "town" = '';
UPDATE "Store" SET "town" = 'Sandton' WHERE "slug" = 'kgosi-demo-phone-accessories' AND "town" = '';
