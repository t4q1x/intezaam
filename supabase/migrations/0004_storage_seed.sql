-- INTEZAAM: storage buckets + demo catalog
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('catalog', 'catalog', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('vendor-portfolios', 'vendor-portfolios', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp']),
  ('customer-uploads', 'customer-uploads', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('documents', 'documents', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- public catalog images: anyone reads, admins write
create policy "catalog read" on storage.objects for select to anon, authenticated using (bucket_id = 'catalog');
create policy "catalog admin write" on storage.objects for insert to authenticated with check (bucket_id = 'catalog' and public.is_admin());
create policy "catalog admin update" on storage.objects for update to authenticated using (bucket_id = 'catalog' and public.is_admin());
create policy "catalog admin delete" on storage.objects for delete to authenticated using (bucket_id = 'catalog' and public.is_admin());

-- vendor portfolios: folder = vendor id
create policy "portfolio read" on storage.objects for select to anon, authenticated using (bucket_id = 'vendor-portfolios');
create policy "portfolio write" on storage.objects for insert to authenticated with check (
  bucket_id = 'vendor-portfolios' and (public.is_admin() or exists (
    select 1 from public.vendors v where v.user_id = auth.uid() and v.id::text = (storage.foldername(name))[1])));
create policy "portfolio delete" on storage.objects for delete to authenticated using (
  bucket_id = 'vendor-portfolios' and (public.is_admin() or exists (
    select 1 from public.vendors v where v.user_id = auth.uid() and v.id::text = (storage.foldername(name))[1])));

-- avatars: folder = user id
create policy "avatars read" on storage.objects for select to anon, authenticated using (bucket_id = 'avatars');
create policy "avatars write" on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars update" on storage.objects for update to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- private customer reference images: owner, admins, and vendors assigned to that order
create policy "customer uploads insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'customer-uploads' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "customer uploads read" on storage.objects for select to authenticated using (
  bucket_id = 'customer-uploads' and (
    (storage.foldername(name))[1] = auth.uid()::text or public.is_admin()
    or exists (select 1 from public.custom_requirements cr where cr.reference_image_path = name and public.can_view_event(cr.event_id))));
create policy "customer uploads delete" on storage.objects for delete to authenticated using (
  bucket_id = 'customer-uploads' and (storage.foldername(name))[1] = auth.uid()::text);

-- private documents (payment proofs): owner + admins
create policy "documents insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "documents read" on storage.objects for select to authenticated using (
  bucket_id = 'documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- demo catalog (prices in PKR, edit freely from the admin panel) ----------
insert into public.event_categories (slug, name, urdu_name, description, image_url, starting_price, sort_order) values
 ('nikkah', 'Nikkah', 'نکاح', 'Graceful Nikkah setups with floral stages, seating and catering.', 'https://images.unsplash.com/photo-1469371670807-013ccf25f16a?w=1000&q=70&auto=format&fit=crop', 150000, 1),
 ('wedding', 'Wedding (Shadi)', 'شادی', 'Complete Baraat and Walima arrangements: stage, lighting, furniture and food.', 'https://images.unsplash.com/photo-1606216794074-735e91aa2c92?w=1000&q=70&auto=format&fit=crop', 450000, 2),
 ('mehndi', 'Mehndi', 'مہندی', 'Colourful Mehndi nights with fairy lights, floor seating and dhol.', 'https://images.unsplash.com/photo-1595407753234-0882f1e77954?w=1000&q=70&auto=format&fit=crop', 180000, 3),
 ('dholki', 'Dholki', 'ڈھولکی', 'Cosy Dholki evenings at home with lights, gaddas and chai.', 'https://images.unsplash.com/photo-1527529482837-4698179dc6ce?w=1000&q=70&auto=format&fit=crop', 60000, 4),
 ('mangni', 'Mangni / Engagement', 'منگنی', 'Elegant engagement ceremonies with backdrops and dinner.', 'https://images.unsplash.com/photo-1532712938310-34cb3982ef74?w=1000&q=70&auto=format&fit=crop', 120000, 5),
 ('birthday', 'Birthday', 'سالگرہ', 'Themed birthday parties for kids and adults.', 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=1000&q=70&auto=format&fit=crop', 40000, 6),
 ('dawat', 'Dawat', 'دعوت', 'Family dinners and get-togethers with full catering service.', 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=1000&q=70&auto=format&fit=crop', 50000, 7),
 ('funeral', 'Funeral & Condolence', 'تعزیت', 'Respectful arrangements for Quran Khwani, condolence gatherings and food.', null, 30000, 8),
 ('custom', 'Custom Event', 'خصوصی تقریب', 'Corporate dinners, Aqiqah, Milad or anything else — tell us what you need.', 'https://images.unsplash.com/photo-1470753937643-efeb931202a9?w=1000&q=70&auto=format&fit=crop', null, 9);

insert into public.service_categories (slug, name, description, icon, sort_order) values
 ('furniture', 'Furniture & Seating', 'Chairs, tables, sofas and VIP seating', 'armchair', 1),
 ('decoration', 'Stage & Decoration', 'Stages, florals, backdrops and themes', 'flower', 2),
 ('lighting', 'Lighting & Equipment', 'Lights, sound systems and generators', 'lightbulb', 3),
 ('flooring', 'Flooring & Carpets', 'Carpets, rugs and flooring', 'layout-grid', 4),
 ('catering', 'Catering & Food', 'Menus, dishes, desserts and drinks', 'utensils', 5),
 ('additional', 'Additional Services', 'Photography, staff, transport and more', 'sparkles', 6);

with c as (select slug, id from public.service_categories),
img as (select 'https://images.unsplash.com/photo-' as p, '?w=800&q=70&auto=format&fit=crop' as s)
insert into public.services (category_id, name, description, image_url, unit_price, pricing_unit, subcategory, meal_types, sort_order)
select c.id, v.name, v.descr, case when v.img is null then null else img.p || v.img || img.s end, v.price, v.unit::public.pricing_unit, v.sub, v.meals, v.ord
from (values
 -- furniture
 ('furniture','Chairs (cushioned)','Standard cushioned banquet chairs with covers','1540575467063-178a50c2df87',150,'per_item',null,'{}'::text[],1),
 ('furniture','Round tables','8-seater round tables with cloth','1464366400600-7168b8af9bc3',1200,'per_item',null,'{}',2),
 ('furniture','Dining tables (rectangular)','Buffet / dining tables with linen','1519225421980-715cb0215aed',1500,'per_item',null,'{}',3),
 ('furniture','Sofa set (5-seater)','Elegant sofa set for guests or family','1464366400600-7168b8af9bc3',6000,'per_item',null,'{}',4),
 ('furniture','VIP seating set','Premium sofas with side tables for VIP guests','1519225421980-715cb0215aed',9000,'per_item',null,'{}',5),
 ('furniture','Stage seating (bride & groom)','Royal couch for the stage','1523438885200-e635ba2c371e',12000,'per_item',null,'{}',6),
 ('furniture','Floor seating (gaddas & cushions)','Traditional floor seating for Mehndi/Dholki, per set of 10','1527529482837-4698179dc6ce',3500,'per_item',null,'{}',7),
 -- decoration
 ('decoration','Wedding stage','Full wedding stage with backdrop, florals and lights','1523438885200-e635ba2c371e',85000,'package',null,'{}',1),
 ('decoration','Nikkah stage','Elegant white & gold Nikkah stage','1469371670807-013ccf25f16a',45000,'package',null,'{}',2),
 ('decoration','Birthday backdrop','Themed backdrop with balloons and name board','1530103862676-de8c9debad1d',15000,'package',null,'{}',3),
 ('decoration','Fresh floral decoration','Fresh flower arrangements (roses, lilies, motia)','1511795409834-ef04bbd61622',35000,'package',null,'{}',4),
 ('decoration','Artificial flowers decoration','Reusable artificial floral decor','1469371670807-013ccf25f16a',18000,'package',null,'{}',5),
 ('decoration','Entrance decoration','Floral entrance arch and walkway','1469371670807-013ccf25f16a',25000,'package',null,'{}',6),
 ('decoration','Table centrepieces','Candle & flower centrepiece per table','1511795409834-ef04bbd61622',1500,'per_item',null,'{}',7),
 ('decoration','Customised theme','Full custom theme designed with you','1595407753234-0882f1e77954',60000,'package',null,'{}',8),
 -- lighting
 ('lighting','Fairy lights','Warm fairy light strings, per 10 strands','1527529482837-4698179dc6ce',2500,'per_item',null,'{}',1),
 ('lighting','LED decoration lights','LED par lights / uplighting, per light','1492684223066-81342ee5ff30',1800,'per_item',null,'{}',2),
 ('lighting','Spotlights','Stage spotlights, per light','1533174072545-7a4b6ad7a6c3',3000,'per_item',null,'{}',3),
 ('lighting','Sound system','Speakers, mixer and operator for the event','1505236858219-8359eb29e329',15000,'package',null,'{}',4),
 ('lighting','Wireless microphones','Per microphone','1505236858219-8359eb29e329',1500,'per_item',null,'{}',5),
 ('lighting','Generator (20 kVA)','Backup generator with fuel, per hour','1533174072545-7a4b6ad7a6c3',4000,'per_hour',null,'{}',6),
 -- flooring
 ('flooring','Red carpet','Red carpet runner, per 10 ft','1595407753234-0882f1e77954',2000,'per_item',null,'{}',1),
 ('flooring','Standard carpet','Standard carpet, per sq ft','1464366400600-7168b8af9bc3',12,'per_sqft',null,'{}',2),
 ('flooring','Luxury carpet','Premium patterned carpet, per sq ft','1519225421980-715cb0215aed',25,'per_sqft',null,'{}',3),
 ('flooring','Wooden flooring / dance floor','Raised wooden floor, per sq ft','1492684223066-81342ee5ff30',60,'per_sqft',null,'{}',4),
 -- catering: packages
 ('catering','Traditional dinner package','Chicken Biryani, Chicken Qorma, Naan, Raita, Salad, Kheer & soft drinks','1555244162-803834f70033',1200,'per_person','package','{dinner,lunch,traditional}',1),
 ('catering','Premium Pakistani package','Mutton Pulao, Chicken Karahi, BBQ, Naan, Raita, Salad, Gulab Jamun & drinks','1585937421612-70a008356fbe',1900,'per_person','package','{dinner,lunch,traditional}',2),
 ('catering','Hi-tea package','Samosas, sandwiches, patties, cake, tea & coffee','1563245372-f21724e3856d',850,'per_person','package','{hi_tea}',3),
 ('catering','Breakfast / Nashta package','Halwa puri, chanay, aloo bhujia, lassi & tea','1565557623262-b51c2513a641',650,'per_person','package','{breakfast,brunch}',4),
 ('catering','Fast food package','Zinger burger, fries, nuggets & soft drink','1568901346375-23c9450c58cd',900,'per_person','package','{fast_food}',5),
 -- catering: Pakistani dishes
 ('catering','Chicken Biryani','Aromatic dum biryani','1603133872878-684f208fb84b',380,'per_person','pakistani','{lunch,dinner,traditional,brunch}',10),
 ('catering','Mutton Pulao','Yakhni pulao with tender mutton','1603133872878-684f208fb84b',550,'per_person','pakistani','{lunch,dinner,traditional}',11),
 ('catering','Chicken Karahi','Classic karahi with fresh tomatoes','1585937421612-70a008356fbe',420,'per_person','pakistani','{lunch,dinner,traditional}',12),
 ('catering','Mutton Karahi','Rich mutton karahi','1585937421612-70a008356fbe',650,'per_person','pakistani','{lunch,dinner,traditional}',13),
 ('catering','Chicken Qorma','Shahi chicken qorma','1585937421612-70a008356fbe',380,'per_person','pakistani','{lunch,dinner,traditional}',14),
 ('catering','Beef Nihari','Slow-cooked nihari with garnish','1565557623262-b51c2513a641',450,'per_person','pakistani','{breakfast,brunch,lunch,dinner,traditional}',15),
 ('catering','BBQ platter','Tikka, malai boti and kebabs','1599487488170-d11ec9c172f0',700,'per_person','pakistani','{dinner,traditional}',16),
 ('catering','Seekh Kebabs','Charcoal grilled seekh kebabs','1599487488170-d11ec9c172f0',320,'per_person','pakistani','{lunch,dinner,hi_tea,traditional}',17),
 ('catering','Chicken Tikka','Charcoal chicken tikka','1599487488170-d11ec9c172f0',350,'per_person','pakistani','{lunch,dinner,traditional}',18),
 ('catering','Raita','Mint & cucumber raita','1561043433-aaf687c4cf04',40,'per_person','pakistani','{lunch,dinner,traditional}',19),
 ('catering','Salad','Fresh garden salad','1561043433-aaf687c4cf04',60,'per_person','pakistani','{lunch,dinner,traditional,brunch}',20),
 ('catering','Naan / Roti','Fresh tandoori naan','1565557623262-b51c2513a641',50,'per_person','pakistani','{breakfast,brunch,lunch,dinner,traditional}',21),
 -- catering: fast food
 ('catering','Zinger Burger','Crispy zinger burger','1568901346375-23c9450c58cd',450,'per_person','fast_food','{fast_food,lunch,hi_tea}',30),
 ('catering','Pizza (slice serving)','2 slices per guest','1513104890138-7c749659a591',400,'per_person','fast_food','{fast_food,lunch,dinner,hi_tea}',31),
 ('catering','Club Sandwiches','Club sandwich serving','1563245372-f21724e3856d',250,'per_person','fast_food','{fast_food,hi_tea,brunch,breakfast}',32),
 ('catering','Fries','Seasoned fries','1568901346375-23c9450c58cd',150,'per_person','fast_food','{fast_food,hi_tea}',33),
 ('catering','Nuggets','Chicken nuggets serving','1568901346375-23c9450c58cd',220,'per_person','fast_food','{fast_food,hi_tea}',34),
 -- catering: desserts
 ('catering','Kheer','Traditional rice kheer','1551024601-bec78aea704b',120,'per_person','desserts','{lunch,dinner,traditional,hi_tea}',40),
 ('catering','Gulab Jamun','2 pieces per guest','1551024601-bec78aea704b',100,'per_person','desserts','{lunch,dinner,traditional,hi_tea}',41),
 ('catering','Ice Cream','Two flavours','1551024601-bec78aea704b',150,'per_person','desserts','{lunch,dinner,fast_food,hi_tea}',42),
 ('catering','Celebration Cake','Custom cake, per pound','1551024601-bec78aea704b',1800,'per_item','desserts','{hi_tea,dinner,lunch,fast_food}',43),
 -- catering: drinks
 ('catering','Soft drinks','Assorted 345ml','1544145945-f90425340c7e',80,'per_person','drinks','{lunch,dinner,fast_food,hi_tea,traditional,brunch}',50),
 ('catering','Fresh juices','Seasonal fresh juice','1544145945-f90425340c7e',150,'per_person','drinks','{breakfast,brunch,lunch,dinner,hi_tea}',51),
 ('catering','Mineral water','Small bottles','1544145945-f90425340c7e',40,'per_person','drinks','{breakfast,brunch,lunch,dinner,fast_food,hi_tea,traditional}',52),
 ('catering','Tea (Doodh patti)','Kashmiri or doodh patti','1497032628192-86f99bcd76bc',60,'per_person','drinks','{breakfast,brunch,hi_tea}',53),
 ('catering','Coffee','Fresh coffee station','1497032628192-86f99bcd76bc',120,'per_person','drinks','{breakfast,brunch,hi_tea,dinner}',54),
 -- additional
 ('additional','Photography','Professional photographer, full event','1606216794074-735e91aa2c92',35000,'package',null,'{}',1),
 ('additional','Videography & highlights','Cinematic video with highlights reel','1606216794074-735e91aa2c92',55000,'package',null,'{}',2),
 ('additional','Waiters & serving staff','Uniformed waiter, per person for the event','1555244162-803834f70033',2500,'per_item',null,'{}',3),
 ('additional','Dhol player','Traditional dhol for Mehndi/Baraat, per hour','1505236858219-8359eb29e329',5000,'per_hour',null,'{}',4),
 ('additional','Valet parking','Valet team for the event','1600093463592-8e36ae95ef56',15000,'package',null,'{}',5),
 ('additional','Quran Khwani arrangement','Seating, sipara set & arrangement for gatherings','1464366400600-7168b8af9bc3',12000,'package',null,'{}',6)
) as v(cat, name, descr, img, price, unit, sub, meals, ord)
join c on c.slug = v.cat cross join img;

-- demo vendors (clearly flagged is_demo; link a login by signing up as a vendor with the same email)
insert into public.vendors (business_name, description, city, phone, email, specialties, status, is_demo) values
 ('Noor Decor & Events (Demo)', 'Stages, florals and themed decor for weddings and Nikkah.', 'Lahore', '+92 300 0000001', 'demo.noor@intezaam.test', '{decoration,lighting,flooring}', 'approved', true),
 ('Dastarkhwan Caterers (Demo)', 'Traditional Pakistani catering for 50 to 1500 guests.', 'Lahore', '+92 300 0000002', 'demo.dastarkhwan@intezaam.test', '{catering}', 'approved', true),
 ('Shahi Tent & Furniture (Demo)', 'Furniture, tents, carpets and complete hall setups.', 'Lahore', '+92 300 0000003', 'demo.shahi@intezaam.test', '{furniture,flooring,lighting}', 'approved', true),
 ('Rang Mahal Planners (Demo)', 'Full-service planners for Mehndi, Dholki and birthdays.', 'Lahore', '+92 300 0000004', 'demo.rangmahal@intezaam.test', '{decoration,catering,additional}', 'approved', true);

insert into public.vendor_portfolio (vendor_id, image_url, caption, sort_order)
select v.id, 'https://images.unsplash.com/photo-' || p.img || '?w=800&q=70&auto=format&fit=crop', p.caption, p.ord
from public.vendors v join (values
 ('Noor Decor & Events (Demo)', '1523438885200-e635ba2c371e', 'Floral stage (sample)', 1),
 ('Noor Decor & Events (Demo)', '1469371670807-013ccf25f16a', 'Nikkah aisle (sample)', 2),
 ('Dastarkhwan Caterers (Demo)', '1555244162-803834f70033', 'Buffet setup (sample)', 1),
 ('Dastarkhwan Caterers (Demo)', '1599487488170-d11ec9c172f0', 'Live BBQ (sample)', 2),
 ('Shahi Tent & Furniture (Demo)', '1464366400600-7168b8af9bc3', 'Banquet hall setup (sample)', 1),
 ('Shahi Tent & Furniture (Demo)', '1519225421980-715cb0215aed', 'Dining layout (sample)', 2),
 ('Rang Mahal Planners (Demo)', '1595407753234-0882f1e77954', 'Mehndi night (sample)', 1),
 ('Rang Mahal Planners (Demo)', '1530103862676-de8c9debad1d', 'Birthday party (sample)', 2)
) as p(vendor, img, caption, ord) on p.vendor = v.business_name;
