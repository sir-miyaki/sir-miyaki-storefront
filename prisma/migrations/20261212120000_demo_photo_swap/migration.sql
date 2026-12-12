-- Data only: swap the three demo product photos that showed the wrong item.
-- Each UPDATE touches a row only while it still holds the old photo, so a
-- store owner's own photo is never overwritten and re-running is harmless.

UPDATE "Product" SET "image" = 'https://images.unsplash.com/photo-1766575696324-5b65330f23c2?w=700&q=80'
  WHERE "id" = 'p2' AND "image" = 'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=700&q=80';
UPDATE "Product" SET "hoverImage" = 'https://images.unsplash.com/photo-1511794322962-129ddbd0af38?w=700&q=80'
  WHERE "id" = 'p2' AND "hoverImage" = 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=700&q=80';

UPDATE "Product" SET "image" = 'https://images.unsplash.com/photo-1773747310662-e7cc9e681226?w=700&q=80'
  WHERE "id" = 'p5' AND "image" = 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=700&q=80';
UPDATE "Product" SET "hoverImage" = 'https://images.unsplash.com/photo-1574201635302-388dd92a4c3f?w=700&q=80'
  WHERE "id" = 'p5' AND "hoverImage" = 'https://images.unsplash.com/photo-1620012253295-c15cc3e65df4?w=700&q=80';

UPDATE "Product" SET "image" = 'https://images.unsplash.com/photo-1543610892-0b1f7e6d8ac1?w=700&q=80'
  WHERE "id" = 'p6' AND "image" = 'https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80';
UPDATE "Product" SET "hoverImage" = 'https://images.unsplash.com/photo-1611587475726-51e2958c96fc?w=700&q=80'
  WHERE "id" = 'p6' AND "hoverImage" = 'https://images.unsplash.com/photo-1517941823-815bea90d291?w=700&q=80';
