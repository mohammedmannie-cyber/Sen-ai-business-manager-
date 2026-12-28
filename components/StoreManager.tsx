"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Product = { id: string; name: string; description: string; price: number; currency_code: string; image_url: string | null; is_active: boolean };
type Profile = { store_description: string | null; address: string | null; city: string | null; phone: string | null; currency_code: string; store_enabled: boolean };
export default function StoreManager({ businessId, onClose }: { businessId: string; onClose?: () => void }) {
  const db = createClient();
  const [profile, setProfile] = useState<Profile>({ store_description: "", address: "", city: "", phone: "", currency_code: "XOF", store_enabled: true });
  const [photo, setPhoto] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const [editingProfile, setEditingProfile] = useState(true);
  const [shopName, setShopName] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState({ name: "", description: "", price: "", currency_code: "XOF", image_url: "", image_urls: [] as string[] });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function load() {
    setError("");
    const [p, prods, b] = await Promise.all([
      db.from("business_profiles").select("store_description,address,city,phone,currency_code,store_enabled").eq("business_id", businessId).maybeSingle(),
      db.from("business_products").select("id,name,description,price,currency_code,image_url,is_active").eq("business_id", businessId).order("created_at", { ascending: false }),
      db.from("businesses").select("name,profile_image_url").eq("id", businessId).single()
    ]);
    if (p.error || prods.error || b.error) { setError(p.error?.message || prods.error?.message || b.error?.message || "Could not load shop."); return; }
    if (p.data) { setProfile(p.data as Profile); setProfileSaved(true); setEditingProfile(false); }
    setProducts((prods.data || []) as Product[]);
    setPhoto(b.data?.profile_image_url || "");
    setShopName(b.data?.name || "");
  }
  useEffect(() => { void load(); }, [businessId]);
  async function uploadImage(file: File, purpose: "shop" | "product") {
    setBusy(true); setNotice(""); setError("");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG, or WEBP image.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");
      const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      const path = `${businessId}/${purpose}-${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await db.storage.from("sen-ai-shop-images").upload(path, file, { contentType: file.type, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data } = db.storage.from("sen-ai-shop-images").getPublicUrl(path);
      if (purpose === "shop") setPhoto(data.publicUrl);
      else setDraft(current => ({ ...current, image_url: current.image_url || data.publicUrl, image_urls: [...current.image_urls, data.publicUrl].slice(0, 10) }));
      setNotice(purpose === "shop" ? "Profile photo uploaded. Tap Save shop profile." : "Product photo uploaded. Add this product to save its photo gallery.");
    } catch (e) { setError(e instanceof Error ? e.message : "Image upload failed."); }
    finally { setBusy(false); }
  }
  async function uploadProductPhotos(files: FileList | null) {
    if (!files?.length) return;
    if (draft.image_urls.length + files.length > 10) { setError("Each product can have up to 10 photos."); return; }
    for (const file of Array.from(files)) await uploadImage(file, "product");
  }
  async function saveProfile(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(""); setError("");
    try {
      const { error: profileError } = await db.from("business_profiles").upsert({ business_id: businessId, store_description: profile.store_description, address: profile.address, city: profile.city, phone: profile.phone, currency_code: profile.currency_code.toUpperCase(), store_enabled: profile.store_enabled }, { onConflict: "business_id" });
      if (profileError) throw profileError;
      const { error: photoError } = await db.from("businesses").update({ name: shopName.trim(), profile_image_url: photo.trim() || null }).eq("id", businessId);
      if (!shopName.trim()) throw new Error("Enter your shop name.");
      if (photoError) throw photoError;
      setProfileSaved(true);
      setEditingProfile(false);
      setNotice("Shop profile saved. You can now add products.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save profile."); }
    finally { setBusy(false); }
  }
  async function addProduct(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(""); setError("");
    try {
      const price = Number(draft.price);
      if (!draft.name.trim() || !Number.isFinite(price) || price < 0) throw new Error("Enter a product name and a valid price.");
      const { error: insertError } = await db.from("business_products").insert({ business_id: businessId, name: draft.name.trim(), description: draft.description.trim(), price, currency_code: draft.currency_code.toUpperCase(), image_url: draft.image_url.trim() || null, image_urls: draft.image_urls, is_active: true });
      if (insertError) throw insertError;
      setDraft({ name: "", description: "", price: "", currency_code: profile.currency_code || "XOF", image_url: "", image_urls: [] });
      await load(); setNotice("Product added to your shop.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add product."); }
    finally { setBusy(false); }
  }
  async function toggleProduct(item: Product) {
    const { error: updateError } = await db.from("business_products").update({ is_active: !item.is_active }).eq("id", item.id).eq("business_id", businessId);
    if (updateError) setError(updateError.message); else { await load(); setNotice(item.is_active ? "Product hidden from customers." : "Product made available."); }
  }
  async function removeProduct(item: Product) {
    if (!window.confirm("Remove this product from your shop?")) return;
    const { error: deleteError } = await db.from("business_products").delete().eq("id", item.id).eq("business_id", businessId);
    if (deleteError) setError(deleteError.message); else { await load(); setNotice("Product removed."); }
  }
  return <div className="sen-card">
    <h2>Shop profile & products</h2><p>Manage the public shop profile and the products customers can find in Browse shops.</p>
    {editingProfile ? <>
    <form onSubmit={saveProfile} style={{ display: "grid", gap: 10 }}>
      <label>Shop name<input required maxLength={160} value={shopName} onChange={e => setShopName(e.target.value)} placeholder="Enter your shop name" /></label>
      <label>Shop description<textarea value={profile.store_description || ""} onChange={e => setProfile({ ...profile, store_description: e.target.value })} maxLength={1200} placeholder="Describe your shop" /></label>
      <label>Upload shop profile image (JPG, PNG, WEBP · max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) void uploadImage(file, "shop"); }} /></label>{photo && <img src={photo} alt="Shop profile preview" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: 16 }} />}
      <label>Address<input value={profile.address || ""} onChange={e => setProfile({ ...profile, address: e.target.value })} maxLength={300} /></label>
      <label>City<input value={profile.city || ""} onChange={e => setProfile({ ...profile, city: e.target.value })} maxLength={100} /></label>
      <label>Phone<input value={profile.phone || ""} onChange={e => setProfile({ ...profile, phone: e.target.value })} maxLength={30} /></label>
      <label>Currency (ISO code)<input value={profile.currency_code} onChange={e => setProfile({ ...profile, currency_code: e.target.value.toUpperCase() })} maxLength={3} minLength={3} required /></label>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={profile.store_enabled} onChange={e => setProfile({ ...profile, store_enabled: e.target.checked })} /> Shop is open to customers</label>
      <button className="sen-primary" disabled={busy}>{busy ? "Saving…" : "Save shop profile"}</button>
    </form>

    </> : <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><p>Shop profile saved to your account.</p><button type="button" onClick={()=>setEditingProfile(true)}>Edit profile</button><button type="button" onClick={onClose}>Close settings</button></div>}
    {profileSaved ? <><hr/><h3>Add product one by one</h3><p>Enter each product name and its own price, then tap Add product to save it separately.</p>
    <form onSubmit={addProduct} style={{ display: "grid", gap: 10 }}>
      <input required maxLength={160} placeholder="Product name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/>
      <textarea maxLength={1000} placeholder="Product description" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/>
      <label>Product price<input required type="number" min="0" step="0.01" placeholder="Enter this product’s price" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })}/></label>
      <label>Product currency<input required maxLength={3} minLength={3} placeholder="Currency (XOF)" value={draft.currency_code} onChange={e => setDraft({ ...draft, currency_code: e.target.value.toUpperCase() })}/></label>
      <label>Upload product photos (up to 10 · each max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { void uploadProductPhotos(e.target.files); e.currentTarget.value = ""; }}/></label>{draft.image_urls.map((url,index) => <img key={url} src={url} alt={`Product photo ${index+1}`} style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 12, marginRight: 6 }}/>) }
      <button className="sen-primary" disabled={busy}>{busy ? "Saving…" : "Add product"}</button>
    </form>
    <hr/><h3>Your products ({products.length})</h3>
    {products.length === 0 ? <p>No products added yet. Add your first product above.</p> : products.map(item => <div key={item.id} className="sen-row" style={{ gap: 10, alignItems: "center" }}>
      {item.image_url && <img src={item.image_url} alt="" style={{ width: 54, height: 54, objectFit: "cover", borderRadius: 8 }}/>}
      <div style={{ flex: 1, minWidth: 0 }}><b>{item.name}</b><small style={{ display: "block" }}>{item.price} {item.currency_code} · {item.is_active ? "Available" : "Hidden"}</small><small>{item.description}</small></div>
      <button type="button" onClick={() => void toggleProduct(item)}>{item.is_active ? "Hide" : "Show"}</button><button type="button" onClick={() => void removeProduct(item)}>Delete</button>
    </div>)}
    </> : <p>Save your shop profile first to unlock adding products.</p>}
    {notice && <p className="sen-message" role="status">{notice}</p>}{error && <p className="sen-error" role="alert">{error}</p>}
  </div>;
}
