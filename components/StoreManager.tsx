"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import ShopLocationMap from "@/components/ShopLocationMap";

type Product = { id: string; name: string; description: string; price: number; currency_code: string; image_url: string | null; is_active: boolean; track_inventory: boolean; stock_quantity: number; low_stock_threshold: number };
type Profile = { store_description: string | null; address: string | null; city: string | null; phone: string | null; currency_code: string; store_enabled: boolean; map_latitude: number | null; map_longitude: number | null };
export default function StoreManager({ businessId, onClose }: { businessId: string; onClose?: () => void }) {
  const db = createClient();
  const [profile, setProfile] = useState<Profile>({ store_description: "", address: "", city: "", phone: "", currency_code: "XOF", store_enabled: true, map_latitude: null, map_longitude: null });
  const [photo, setPhoto] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const [editingProfile, setEditingProfile] = useState(true);
  const [shopName, setShopName] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState({ name: "", description: "", price: "", currency_code: "XOF", image_url: "", image_urls: [] as string[], track_inventory: false, stock_quantity: "0", low_stock_threshold: "5" });
  const [stockEdits, setStockEdits] = useState<Record<string, { quantity: string; threshold: string }>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [profileCameraOpen, setProfileCameraOpen] = useState(false);
  const [verificationCameraOpen, setVerificationCameraOpen] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("pending_verification");
  async function load() {
    setError("");
    const [p, prods, b] = await Promise.all([
      db.from("business_profiles").select("store_description,address,city,phone,currency_code,store_enabled,map_latitude,map_longitude").eq("business_id", businessId).maybeSingle(),
      db.from("business_products").select("id,name,description,price,currency_code,image_url,is_active,track_inventory,stock_quantity,low_stock_threshold").eq("business_id", businessId).order("created_at", { ascending: false }),
      db.from("businesses").select("name,profile_image_url,shop_verification_status").eq("id", businessId).single()
    ]);
    if (p.error || prods.error || b.error) { setError(p.error?.message || prods.error?.message || b.error?.message || "Could not load shop."); return; }
    if (p.data) { setProfile(p.data as Profile); setProfileSaved(true); setEditingProfile(false); }
    setProducts((prods.data || []) as Product[]);
    setStockEdits(Object.fromEntries(((prods.data || []) as Product[]).map(item => [item.id, { quantity: String(item.stock_quantity ?? 0), threshold: String(item.low_stock_threshold ?? 5) }])));
    setPhoto(b.data?.profile_image_url || "");
    setShopName(b.data?.name || "");
    setVerificationStatus(b.data?.shop_verification_status || "pending_verification");
  }
  useEffect(() => { void load(); }, [businessId]);
  async function uploadImage(file: File) {
    setBusy(true); setNotice(""); setError("");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG, or WEBP image.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");
      const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      const path = `${businessId}/product-${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await db.storage.from("sen-ai-shop-images").upload(path, file, { contentType: file.type, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data } = db.storage.from("sen-ai-shop-images").getPublicUrl(path);
      setDraft(current => ({ ...current, image_url: current.image_url || data.publicUrl, image_urls: [...current.image_urls, data.publicUrl].slice(0, 10) }));
      setNotice("Product photo uploaded. Add this product to save its photo gallery.");
    } catch (e) { setError(e instanceof Error ? e.message : "Image upload failed."); }
    finally { setBusy(false); }
  }
  async function uploadProductPhotos(files: FileList | null) {
    if (!files?.length) return;
    if (draft.image_urls.length + files.length > 10) { setError("Each product can have up to 10 photos."); return; }
    for (const file of Array.from(files)) await uploadImage(file);
  }
  async function saveProfile(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(""); setError("");
    try {
      const { error: profileError } = await db.from("business_profiles").upsert({ business_id: businessId, store_description: profile.store_description, address: profile.address, city: profile.city, phone: profile.phone, currency_code: profile.currency_code.toUpperCase(), store_enabled: profile.store_enabled, map_latitude: profile.map_latitude, map_longitude: profile.map_longitude }, { onConflict: "business_id" });
      if (profileError) throw profileError;
      const { error: photoError } = await db.from("businesses").update({ name: shopName.trim() }).eq("id", businessId);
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
      const stockQuantity = Number(draft.stock_quantity);
      const lowStockThreshold = Number(draft.low_stock_threshold);
      if (draft.track_inventory && (!Number.isInteger(stockQuantity) || stockQuantity < 0 || !Number.isInteger(lowStockThreshold) || lowStockThreshold < 0)) throw new Error("Stock quantity and low-stock alert must be whole numbers of zero or more.");
      const { error: insertError } = await db.from("business_products").insert({ business_id: businessId, name: draft.name.trim(), description: draft.description.trim(), price, currency_code: draft.currency_code.toUpperCase(), image_url: draft.image_url.trim() || null, image_urls: draft.image_urls, is_active: true, track_inventory: draft.track_inventory, stock_quantity: draft.track_inventory ? stockQuantity : 0, low_stock_threshold: draft.track_inventory ? lowStockThreshold : 5 });
      if (insertError) throw insertError;
      setDraft({ name: "", description: "", price: "", currency_code: profile.currency_code || "XOF", image_url: "", image_urls: [], track_inventory: false, stock_quantity: "0", low_stock_threshold: "5" });
      await load(); setNotice("Product added to your shop.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add product."); }
    finally { setBusy(false); }
  }
  async function saveStock(item: Product) {
    const values = stockEdits[item.id] || { quantity: String(item.stock_quantity ?? 0), threshold: String(item.low_stock_threshold ?? 5) };
    const quantity = Number(values.quantity);
    const threshold = Number(values.threshold);
    if (!Number.isInteger(quantity) || quantity < 0 || !Number.isInteger(threshold) || threshold < 0) {
      setError("Stock quantity and low-stock alert must be whole numbers of zero or more.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await db.from("business_products").update({ track_inventory: true, stock_quantity: quantity, low_stock_threshold: threshold }).eq("id", item.id).eq("business_id", businessId);
    if (updateError) setError(updateError.message);
    else { await load(); setNotice("Stock quantity and low-stock alert saved."); }
    setBusy(false);
  }
  async function setInventoryTracking(item: Product, enabled: boolean) {
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await db.from("business_products").update({ track_inventory: enabled }).eq("id", item.id).eq("business_id", businessId);
    if (updateError) setError(updateError.message);
    else { await load(); setNotice(enabled ? "Stock tracking enabled. Enter the current quantity." : "Stock tracking disabled; the product remains available in your shop."); }
    setBusy(false);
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
      <label>Shop profile photo — camera capture only (daylight; no paper/printed photos)</label><button type="button" onClick={() => setProfileCameraOpen(v => !v)} disabled={busy}>{profileCameraOpen ? "Close camera" : "Open camera to capture shop photo"}</button>{profileCameraOpen && <CameraCapture onCapture={async (dataUrl, capturedAt) => { setBusy(true); setError(""); setNotice(""); try { const photoBase64 = dataUrl.split(",")[1] || ""; const { data, error: fnError } = await db.functions.invoke("shop-verification", { body: { action: "profile_photo", businessId, photoBase64 } }); if (fnError || data?.error) throw new Error(data?.error || fnError?.message || "Profile photo rejected."); setPhoto(data.photoUrl); setNotice("Shop photo accepted by server and saved."); setProfileCameraOpen(false); } catch (e) { setError(e instanceof Error ? e.message : "Camera photo rejected."); } finally { setBusy(false); } }} />}{photo && <img src={photo} alt="Shop profile preview" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: 16 }} />}
      <label>Address<input value={profile.address || ""} onChange={e => setProfile({ ...profile, address: e.target.value })} maxLength={300} /></label>
      <label>City<input value={profile.city || ""} onChange={e => setProfile({ ...profile, city: e.target.value })} maxLength={100} /></label>
      <section style={{display:"grid",gap:8,marginTop:4}}><h3 style={{margin:"4px 0"}}>Shop location on customer map</h3><p style={{margin:0,fontSize:13,color:"#526079"}}>Choose the exact shop entrance or building. Customers will see this pin on your public shop profile.</p><ShopLocationMap latitude={profile.map_latitude} longitude={profile.map_longitude} selectable onChange={(map_latitude,map_longitude)=>setProfile(current=>({...current,map_latitude,map_longitude}))}/><button type="button" onClick={()=>{if(!navigator.geolocation){setError("GPS is not available on this device.");return;}navigator.geolocation.getCurrentPosition(position=>setProfile(current=>({...current,map_latitude:position.coords.latitude,map_longitude:position.coords.longitude})),()=>setError("Please allow location access or tap the map to choose the shop location."),{enableHighAccuracy:true,timeout:15000});}}>Use my current shop location</button>{profile.map_latitude!==null&&profile.map_longitude!==null?<small>Selected: {profile.map_latitude.toFixed(6)}, {profile.map_longitude.toFixed(6)}</small>:<small>No map pin selected yet. Tap the map to choose one.</small>}</section>
      <label>Phone<input value={profile.phone || ""} onChange={e => setProfile({ ...profile, phone: e.target.value })} maxLength={30} /></label>
      <label>Currency (ISO code)<input value={profile.currency_code} onChange={e => setProfile({ ...profile, currency_code: e.target.value.toUpperCase() })} maxLength={3} minLength={3} required /></label>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={profile.store_enabled} onChange={e => setProfile({ ...profile, store_enabled: e.target.checked })} /> Shop is open to customers</label>
      <button className="sen-primary" disabled={busy}>{busy ? "Saving…" : "Save shop profile"}</button>
    </form>

    </> : <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><p>Shop profile saved to your account.</p><button type="button" onClick={()=>setEditingProfile(true)}>Edit profile</button><button type="button" onClick={onClose}>Close settings</button></div>}
    {profileSaved ? <><hr/><section style={{display:"grid",gap:10}}><h3>Shop GPS verification</h3><p>Capture a fresh daylight storefront photo using the camera and your device GPS. Paper/printed photos and night/dark captures are rejected. Admin approval is required.</p><p><b>Status:</b> {verificationStatus.replaceAll("_"," ")}</p><button type="button" disabled={busy} onClick={() => setVerificationCameraOpen(v => !v)}>{verificationCameraOpen ? "Close verification camera" : "Capture shop photo and GPS for verification"}</button>{verificationCameraOpen && <CameraCapture onCapture={async (dataUrl,capturedAt) => { setBusy(true); setError(""); setNotice(""); try { if (!navigator.geolocation) throw new Error("GPS is not available on this device."); const position = await new Promise<GeolocationPosition>((resolve,reject) => navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0})); const {data,error:fnError}=await db.functions.invoke("shop-verification",{body:{action:"submit",businessId,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracyM:position.coords.accuracy,capturedAt,photoBase64:dataUrl.split(",")[1]||""}}); if(fnError||data?.error) throw new Error(data?.error||fnError?.message||"Verification submission rejected."); setVerificationStatus(data.status||"pending_verification"); setNotice("Shop GPS verification submitted. It is waiting for admin review."); setVerificationCameraOpen(false); } catch(e) { setError(e instanceof Error ? e.message : "Verification failed."); } finally { setBusy(false); } }} />}</section><hr/><h3>Add product one by one</h3><p>Enter each product name and its own price, then tap Add product to save it separately.</p>
    <form onSubmit={addProduct} style={{ display: "grid", gap: 10 }}>
      <input required maxLength={160} placeholder="Product name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/>
      <textarea maxLength={1000} placeholder="Product description" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/>
      <label>Product price<input required type="number" min="0" step="0.01" placeholder="Enter this product’s price" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })}/></label>
      <label>Product currency<input required maxLength={3} minLength={3} placeholder="Currency (XOF)" value={draft.currency_code} onChange={e => setDraft({ ...draft, currency_code: e.target.value.toUpperCase() })}/></label>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={draft.track_inventory} onChange={e => setDraft({ ...draft, track_inventory: e.target.checked })}/> Track stock for this product</label>
      {draft.track_inventory && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
        <label>Starting stock quantity<input type="number" min="0" step="1" required value={draft.stock_quantity} onChange={e => setDraft({ ...draft, stock_quantity: e.target.value })}/></label>
        <label>Low-stock alert at<input type="number" min="0" step="1" required value={draft.low_stock_threshold} onChange={e => setDraft({ ...draft, low_stock_threshold: e.target.value })}/></label>
      </div>}
      <label>Upload product photos (up to 10 · each max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { void uploadProductPhotos(e.target.files); e.currentTarget.value = ""; }}/></label>{draft.image_urls.map((url,index) => <img key={url} src={url} alt={`Product photo ${index+1}`} style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 12, marginRight: 6 }}/>) }
      <button className="sen-primary" disabled={busy}>{busy ? "Saving…" : "Add product"}</button>
    </form>
    <hr/><h3>Your products ({products.length})</h3>
    {products.length === 0 ? <p>No products added yet. Add your first product above.</p> : products.map(item => <div key={item.id} className="sen-row" style={{ gap: 10, alignItems: "center" }}>
      {item.image_url && <img src={item.image_url} alt="" style={{ width: 54, height: 54, objectFit: "cover", borderRadius: 8 }}/>}
      <div style={{ flex: 1, minWidth: 0 }}><b>{item.name}</b><small style={{ display: "block" }}>{item.price} {item.currency_code} · {item.is_active ? "Available" : "Hidden"}</small><small>{item.description}</small>
        {item.track_inventory ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 8, marginTop: 8 }}>
          <label style={{ fontSize: 12 }}>Stock quantity<input aria-label={`Stock quantity for ${item.name}`} type="number" min="0" step="1" value={stockEdits[item.id]?.quantity ?? String(item.stock_quantity)} onChange={e => setStockEdits(current => ({ ...current, [item.id]: { quantity: e.target.value, threshold: current[item.id]?.threshold ?? String(item.low_stock_threshold) } }))}/></label>
          <label style={{ fontSize: 12 }}>Low-stock alert<input aria-label={`Low-stock alert for ${item.name}`} type="number" min="0" step="1" value={stockEdits[item.id]?.threshold ?? String(item.low_stock_threshold)} onChange={e => setStockEdits(current => ({ ...current, [item.id]: { quantity: current[item.id]?.quantity ?? String(item.stock_quantity), threshold: e.target.value } }))}/></label>
          <button type="button" disabled={busy} onClick={() => void saveStock(item)}>Save stock</button>
        </div> : <button type="button" style={{ marginTop: 8 }} disabled={busy} onClick={() => void setInventoryTracking(item, true)}>Enable stock tracking</button>}
        {item.track_inventory && <small style={{ display: "block", marginTop: 4, color: item.stock_quantity <= item.low_stock_threshold ? "#b45309" : "#166534" }}>{item.stock_quantity === 0 ? "Out of stock" : item.stock_quantity <= item.low_stock_threshold ? "Low stock" : "In stock"} · {item.stock_quantity} units</small>}
      </div>
      <button type="button" onClick={() => void toggleProduct(item)}>{item.is_active ? "Hide" : "Show"}</button>{item.track_inventory && <button type="button" disabled={busy} onClick={() => void setInventoryTracking(item, false)}>Stop tracking</button>}<button type="button" onClick={() => void removeProduct(item)}>Delete</button>
    </div>)}
    </> : <p>Save your shop profile first to unlock adding products.</p>}
    {notice && <p className="sen-message" role="status">{notice}</p>}{error && <p className="sen-error" role="alert">{error}</p>}
  </div>;
}


function CameraCapture({ onCapture }: { onCapture: (dataUrl: string, capturedAt: string) => void | Promise<void> }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError,setCameraError] = useState("");
  useEffect(() => { let active=true; void (async()=>{ try { const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false}); if(!active){stream.getTracks().forEach(t=>t.stop());return;} streamRef.current=stream; if(videoRef.current){videoRef.current.srcObject=stream; await videoRef.current.play();} } catch { if(active) setCameraError("Camera permission is required. Please allow camera access and try again."); } })(); return ()=>{active=false;streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;}; },[]);
  function capture(){ const video=videoRef.current; if(!video||video.videoWidth<1||video.videoHeight<1){setCameraError("Camera is not ready yet.");return;} const canvas=document.createElement("canvas"); canvas.width=video.videoWidth;canvas.height=video.videoHeight; const context=canvas.getContext("2d"); if(!context){setCameraError("Could not capture the camera image.");return;} context.drawImage(video,0,0); const dataUrl=canvas.toDataURL("image/jpeg",0.88); void onCapture(dataUrl,new Date().toISOString()); }
  return <div style={{display:"grid",gap:8}}>{cameraError&&<p className="sen-error" role="alert">{cameraError}</p>}<video ref={videoRef} autoPlay playsInline muted style={{width:"100%",maxWidth:520,aspectRatio:"4/3",objectFit:"cover",borderRadius:12,background:"#111"}}/><button type="button" className="sen-primary" onClick={capture}>Capture photo</button><small>Use the live camera view only. Gallery selection is disabled.</small></div>;
}
