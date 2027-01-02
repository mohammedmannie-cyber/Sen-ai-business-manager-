create or replace function public.get_customer_shop(business_id_input uuid)
returns table(
  business_id uuid, business_name text, business_type text, store_description text,
  address text, city text, country text, phone text, profile_image_url text,
  currency_code text, map_latitude double precision, map_longitude double precision,
  products jsonb
)
language sql stable security definer set search_path = ''
as $function$
  select b.id,b.name,b.business_type,bp.store_description,bp.address,bp.city,b.country,
         bp.phone,b.profile_image_url,coalesce(bp.currency_code,'XOF'),
         bp.map_latitude,bp.map_longitude,
         coalesce((
           select jsonb_agg(jsonb_build_object(
             'id',p.id,'name',p.name,'description',p.description,'price',p.price,
             'currency_code',p.currency_code,'image_url',p.image_url,'image_urls',p.image_urls,
             'track_inventory',p.track_inventory,
             'stock_quantity',case when p.track_inventory then p.stock_quantity else null end,
             'low_stock_threshold',case when p.track_inventory then p.low_stock_threshold else null end
           ) order by p.created_at desc)
           from public.business_products p
           where p.business_id=b.id and p.is_active=true
         ),'[]'::jsonb)
  from public.businesses b
  left join public.business_profiles bp on bp.business_id=b.id
  where b.id=business_id_input
    and (bp.business_id is null or bp.store_enabled=true)
    and exists(select 1 from public.business_products p where p.business_id=b.id and p.is_active=true)
  limit 1;
$function$;

create or replace function public.create_customer_shop_order_with_inventory(
  p_business_id uuid, p_owner_id uuid, p_customer_user_id uuid, p_customer_email text,
  p_customer_name text, p_customer_phone text, p_delivery_address text, p_customer_note text,
  p_total_amount numeric, p_currency_code text, p_items jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product public.business_products%rowtype;
  v_product_id uuid;
  v_quantity integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 40 then
    raise exception 'Cart is invalid.';
  end if;

  insert into public.business_orders (
    business_id, owner_id, customer_user_id, customer_email, customer_name,
    customer_phone, delivery_address, customer_note, status, total_amount, currency_code, source
  ) values (
    p_business_id, p_owner_id, p_customer_user_id, p_customer_email, p_customer_name,
    p_customer_phone, nullif(p_delivery_address,''), nullif(p_customer_note,''),
    'pending', p_total_amount, p_currency_code, 'shop'
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity is null or v_quantity < 1 or v_quantity > 99 then
      raise exception 'Cart contains invalid product quantities.';
    end if;

    select * into v_product
    from public.business_products
    where id = v_product_id and business_id = p_business_id and is_active = true
    for update;
    if not found then raise exception 'A product is no longer available. Please refresh the shop.'; end if;

    if v_product.track_inventory then
      if v_product.stock_quantity < v_quantity then
        raise exception 'INSUFFICIENT_STOCK: % has only % unit(s) left.', v_product.name, v_product.stock_quantity;
      end if;
      update public.business_products
      set stock_quantity = stock_quantity - v_quantity, updated_at = now()
      where id = v_product.id and business_id = p_business_id;
    end if;

    insert into public.business_order_items (
      order_id, product_id, product_name, unit_price, quantity, line_total, image_url
    ) values (
      v_order_id, v_product.id, v_product.name, v_product.price, v_quantity,
      v_product.price * v_quantity, v_product.image_url
    );
  end loop;
  return v_order_id;
end;
$function$;

revoke all on function public.create_customer_shop_order_with_inventory(uuid,uuid,uuid,text,text,text,text,text,numeric,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_customer_shop_order_with_inventory(uuid,uuid,uuid,text,text,text,text,text,numeric,text,jsonb) to service_role;
