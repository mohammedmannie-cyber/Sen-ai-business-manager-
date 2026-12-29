"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Product = { id: string; name: string; description: string; price: number; currency_code: string; image_url: string | null; is_active: boolean };
type Profile = { store_description: string | null; address: string | null; city: string | null; phone: string | null; currency_code: string; store_enabled: boolean };
export default function StoreManager({ businessId, onClose }: { businessId: string; onClose?: () => void }) {
  const db = createClient();
  const [profile, setProfile] = useState<Profile>({ store_description: "", address: "", city: "", phone: "", currency_code: "XOF", store_enabled: true });
  const [photo, setPhoto] = useState("");
  const [cameraMode, setCameraMode] = useState<"profile" | "verification" | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("pending_verification");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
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
      db.from("businesses").select("name,profile_image_url,shop_verification_status").eq("id", businessId).single()
    ]);
    if (p.error || prods.error || b.error) { setError(p.error?.message || prods.error?.message || b.error?.message || "Could not load shop."); return; }
    if (p.data) { setProfile(p.data as Profile); setProfileSaved(true); setEditingProfile(false); }
    setProducts((prods.data || []) as Product[]);
    setPhoto(b.data?.profile_image_url || "");
    setVerificationStatus(b.data?.shop_verification_status || "pending_verification");
    setShopName(b.data?.name || "");
  }
  useEffect(() => { void load(); }, [businessId]);
  useEffect(() => () => { streamRef.current?.getTracks().forEach(track => track.stop()); }, []);
  async function startCamera(mode: "profile" | "verification") {
    setCameraError("");
    setCameraMode(mode);
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError("Camera access is not available in this browser. Use HTTPS and allow camera access."); return; }
    try {
      streamRef.current?.getTracks().forEach(track => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } } });
      streamRef.current = stream;
      setCameraMode(mode);
      window.setTimeout(() => { if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play(); } }, 50);
    } catch { setCameraError("Camera permission is required. Gallery uploads are not accepted for shop photos."); }
  }
  function closeCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraMode(null);
  }
  async function captureCameraPhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) { setCameraError("Camera is not ready. Please try again."); return; }
    setBusy(true); setCameraError(""); setNotice("");
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1600 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Camera capture failed.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const capturedAt = new Date().toISOString();
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not process camera photo.")), "image/jpeg", 0.88));
      if (cameraMode === "profile") {
        const imageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read camera photo."));
          reader.onerror = () => reject(new Error("Could not read camera photo."));
          reader.readAsDataURL(blob);
        });
        const { data, error: invokeError } = await db.functions.invoke("shop-verification", { body: { action: "profile", business_id: businessId, image_base64: imageBase64 } });
        if (invokeError) {
          let detail: any = null; try { detail = await invokeError.context?.json?.(); } catch {}
          throw new Error(detail?.error || invokeError.message || "Could not save shop profile photo.");
        }
        if (data?.error || !data?.profile_image_url) throw new Error(String(data?.error || "Could not save shop profile photo."));
        setPhoto(data.profile_image_url);
        setNotice("Shop profile picture saved from the camera.");
        closeCamera();
        return;
      }
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation) { reject(new Error("Location permission is required for shop verification.")); return; }
        navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Could not get your GPS location. Enable location access and try again.")), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
      });
      if (position.coords.accuracy > 50) throw new Error("GPS accuracy is too low. Move outdoors and retry until accuracy is 50 metres or better.");
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read camera photo."));
        reader.onerror = () => reject(new Error("Could not read camera photo."));
        reader.readAsDataURL(blob);
      });
      const { data, error: invokeError } = await db.functions.invoke("shop-verification", { body: {
        action: "submit", business_id: businessId, image_base64: base64,
        latitude: position.coords.latitude, longitude: position.coords.longitude,
        accuracy_m: position.coords.accuracy, captured_at: capturedAt
      }});
      if (invokeError) {
        let detail: any = null; try { detail = await invokeError.context?.json?.(); } catch {}
        throw new Error(detail?.error || invokeError.message || "Verification could not be submitted.");
      }
      if (data?.error) throw new Error(String(data.error));
      setVerificationStatus("pending_verification");
      setNotice("Verification photo submitted. Your shop is pending review.");
      closeCamera();
      await load();
    } catch (e) { setCameraError(e instanceof Error ? e.message : "Camera verification failed."); }
    finally { setBusy(false); }
  }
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
      <div style={{display:"grid",gap:8}}><b>Shop profile picture</b><p style={{margin:0,fontSize:13,color:"#667085"}}>Take a new storefront photo with your phone camera. Gallery uploads are disabled for this photo.</p><button type="button" onClick={()=>void startCamera("profile")} disabled={busy}>📷 Take shop profile photo</button>{photo && <img src={photo} alt="Shop profile preview" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: 16 }} />}</div><div style={{display:"grid",gap:8,padding:12,border:"1px solid #e5eaf2",borderRadius:12}}><b>Shop location verification</b><small>Status: {verificationStatus.replaceAll("_"," ")}</small><p style={{margin:0,fontSize:13,color:"#667085"}}>Take a separate fresh camera photo at the shop. GPS accuracy must be 50 metres or better.</p><button type="button" onClick={()=>void startCamera("verification")} disabled={busy}>📍 Capture verification photo</button></div>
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
    {cameraMode && <div role="dialog" aria-modal="true" aria-label="Camera capture" style={{position:"fixed",inset:0,zIndex:3000,background:"#000e",display:"grid",placeItems:"center",padding:16}}><div style={{width:"min(520px,100%)",background:"#fff",color:"#101828",borderRadius:16,padding:14,display:"grid",gap:10}}><b>{cameraMode === "profile" ? "Take shop profile picture" : "Take shop verification photo"}</b><video ref={videoRef} autoPlay playsInline muted style={{width:"100%",maxHeight:"60vh",background:"#111",borderRadius:12,objectFit:"cover"}}/><small>Camera capture only. Do not leave this screen while taking the photo.</small>{cameraError && <p role="alert" style={{color:"#b42318",margin:0}}>{cameraError}</p>}<div style={{display:"flex",gap:8}}><button type="button" onClick={closeCamera} disabled={busy}>Cancel</button><button type="button" className="sen-primary" onClick={()=>void captureCameraPhoto()} disabled={busy}>{busy ? "Capturing…" : "Capture photo"}</button></div></div></div>}
    {notice && <p className="sen-message" role="status">{notice}</p>}{error && <p className="sen-error" role="alert">{error}</p>}
  </div>;
}
