"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Job = { id: string; provider_job_id: number; job_type: "parse" | "diff"; file_name: string | null; status: string; created_at: string };
type Props = { businessId: string };
const supported = ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx";
const messageOf = (e: unknown) => e instanceof Error ? e.message : "NanoDoc request failed. Please try again.";

export default function NanoDocPanel({ businessId }: Props) {
  const [db] = useState(() => createClient());
  const [jobs, setJobs] = useState<Job[]>([]);
  const [parseFile, setParseFile] = useState<File | null>(null);
  const [leftFile, setLeftFile] = useState<File | null>(null);
  const [rightFile, setRightFile] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<unknown>(null);

  const loadJobs = useCallback(async () => {
    const { data, error: queryError } = await db.from("nanodoc_document_jobs")
      .select("id,provider_job_id,job_type,file_name,status,created_at")
      .eq("business_id", businessId).order("created_at", { ascending: false }).limit(20);
    if (queryError) throw queryError;
    setJobs((data ?? []) as Job[]);
  }, [businessId, db]);

  useEffect(() => {
    setJobs([]); setResult(null); setError(""); setNotice("");
    void loadJobs().catch((e) => setError(messageOf(e)));
  }, [loadJobs]);

  async function request(action: string, values: Record<string, string | number> = {}, files?: Record<string, File>) {
    const form = new FormData();
    form.append("action", action); form.append("businessId", businessId);
    Object.entries(values).forEach(([key, value]) => form.append(key, String(value)));
    if (files) Object.entries(files).forEach(([key, file]) => form.append(key, file, file.name));
    const { data: { session } } = await db.auth.getSession();
    if (!session?.access_token) throw new Error("Your session has expired. Please log in again.");
    const response = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + "/functions/v1/nanodoc-documents", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.access_token, apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" },
      body: form,
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok) {
      const payload = type.includes("application/json") ? await response.json().catch(() => ({})) : { error: await response.text() };
      throw new Error(payload.error || payload.message || "Request failed (" + response.status + ").");
    }
    if (type.includes("application/zip") || type.includes("application/octet-stream")) return response.blob();
    return type.includes("application/json") ? response.json() : response.text();
  }

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label); setError(""); setNotice(""); setResult(null);
    try { await task(); } catch (e) { setError(messageOf(e)); } finally { setBusy(""); }
  }
  const fileChanged = (setter: (file: File | null) => void) => (event: ChangeEvent<HTMLInputElement>) => setter(event.target.files?.[0] ?? null);

  function uploadParse() {
    if (!parseFile) { setError("Choose a document first."); return; }
    void run("parse", async () => {
      const response = await request("parse_upload", {}, { file: parseFile }) as { job_id?: number; status?: string };
      await loadJobs(); setNotice("Document submitted. Job #" + (response.job_id ?? "created") + " — " + (response.status ?? "queued") + "."); setParseFile(null);
    });
  }
  function uploadDiff() {
    if (!leftFile || !rightFile) { setError("Choose both PDF files to compare."); return; }
    void run("diff", async () => {
      const response = await request("diff_upload", {}, { left: leftFile, right: rightFile }) as { job_id?: number; status?: string };
      await loadJobs(); setNotice("Comparison submitted. Job #" + (response.job_id ?? "created") + " — " + (response.status ?? "queued") + "."); setLeftFile(null); setRightFile(null);
    });
  }
  function checkStatus(job: Job) {
    void run("status", async () => {
      const response = await request(job.job_type === "parse" ? "parse_status" : "diff_status", { jobId: job.provider_job_id, wait_seconds: 5 });
      setResult(response); await loadJobs();
      const status = response && typeof response === "object" ? String((response as Record<string, unknown>).status ?? "updated") : "updated";
      setNotice("Job #" + job.provider_job_id + ": " + status + ".");
    });
  }
  function getResult(job: Job) {
    void run("result", async () => {
      const response = await request(job.job_type === "parse" ? "parse_result" : "diff_result", { jobId: job.provider_job_id });
      if (response instanceof Blob) {
        const url = URL.createObjectURL(response); const anchor = document.createElement("a");
        anchor.href = url; anchor.download = "nanodoc-parse-" + job.provider_job_id + ".zip";
        document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
        setNotice("Parsed document ZIP downloaded.");
      } else { setResult(response); setNotice("Comparison result loaded below."); }
    });
  }
  function removeJob(job: Job) {
    void run("delete", async () => {
      await request(job.job_type === "parse" ? "parse_delete" : "diff_delete", { jobId: job.provider_job_id });
      await loadJobs(); setNotice("Job #" + job.provider_job_id + " deleted.");
    });
  }

  return <section className="nanodoc-panel" aria-labelledby="nanodoc-title">
    <div className="nanodoc-heading"><div><span className="nanodoc-eyebrow">DOCUMENT TOOLS</span><h3 id="nanodoc-title">NanoDoc</h3><p>Extract information from business documents and compare PDF versions.</p></div><span className="nanodoc-mark">ND</span></div>
    <div className="nanodoc-upload-card"><strong>Parse a document</strong><p>PDF, images, Word, Excel or PowerPoint files.</p><input type="file" accept={supported} onChange={fileChanged(setParseFile)} /><button type="button" onClick={uploadParse} disabled={!parseFile || !!busy}>{busy === "parse" ? "Uploading…" : "Upload and extract"}</button></div>
    <div className="nanodoc-upload-card"><strong>Compare two PDF files</strong><p>Upload an earlier and a newer version to identify changes.</p><label>Earlier PDF<input type="file" accept=".pdf,application/pdf" onChange={fileChanged(setLeftFile)} /></label><label>Newer PDF<input type="file" accept=".pdf,application/pdf" onChange={fileChanged(setRightFile)} /></label><button type="button" onClick={uploadDiff} disabled={!leftFile || !rightFile || !!busy}>{busy === "diff" ? "Submitting…" : "Compare PDFs"}</button></div>
    <div className="nanodoc-jobs-heading"><strong>Recent document jobs</strong><button type="button" onClick={() => void run("refresh", loadJobs)} disabled={!!busy}>Refresh</button></div>
    {jobs.length === 0 ? <p className="nanodoc-empty">No document jobs for this business yet.</p> : <div className="nanodoc-jobs">{jobs.map(job => <article className="nanodoc-job" key={job.id}>
      <div className="nanodoc-job-info"><strong>{job.file_name || (job.job_type === "diff" ? "PDF comparison" : "Document")}</strong><span>{job.job_type === "diff" ? "PDF comparison" : "Document extraction"} · Job #{job.provider_job_id}</span><small>{job.status} · {new Date(job.created_at).toLocaleString()}</small></div>
      <div className="nanodoc-job-actions"><button type="button" onClick={() => checkStatus(job)} disabled={!!busy}>Check status</button><button type="button" onClick={() => getResult(job)} disabled={!!busy}>{job.job_type === "parse" ? "Download ZIP" : "View result"}</button><button type="button" className="nanodoc-delete" onClick={() => removeJob(job)} disabled={!!busy}>Delete</button></div>
    </article>)}</div>}
    {error && <p className="nanodoc-error" role="alert">{error}</p>}{notice && <p className="nanodoc-notice" role="status">{notice}</p>}
    {result !== null && <div className="nanodoc-result"><strong>Latest response</strong><pre>{JSON.stringify(result, null, 2)}</pre></div>}
    <small className="nanodoc-footnote">Files and job history are scoped to the selected business and your signed-in account.</small>
  </section>;
}
