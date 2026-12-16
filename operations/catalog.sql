ALTER TABLE products
 ADD COLUMN category text NOT NULL DEFAULT 'Smart Play' CHECK(category IN ('Smart Play','Smart Feed','Smart Care','Smart Connect','Smart Home')),
 ADD COLUMN image_url text NOT NULL DEFAULT '';
