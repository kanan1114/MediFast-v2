import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { UploadCloud, FileText, X, Eye, ImageIcon, FileX2, FileCheck2, Clock } from "lucide-react";
import api, { errMsg } from "../api";
import { RxBadge } from "../components/StatusBadge";
import PrescriptionViewer from "../components/PrescriptionViewer";
import EmptyState from "../components/EmptyState";
import { useToast } from "../components/Toast";
import { useCart } from "../context/CartContext";
import { timeAgo, shortDate } from "../utils/format";

// Must match the server limit (4 MB, because Vercel rejects request bodies over 4.5 MB).
const MAX = 4 * 1024 * 1024;
const OK_TYPES = ["image/jpeg", "image/png", "application/pdf"];

export default function Prescription() {
  const toast = useToast();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(null);
  const [history, setHistory] = useState(null);
  const [viewing, setViewing] = useState(null);
  const cart = useCart();
  const [pharmacies, setPharmacies] = useState([]);
  // Default to the pharmacy in the cart, since that is where the student will order from.
  const [pharmacyId, setPharmacyId] = useState(cart.pharmacy?.id ?? "");

  useEffect(() => {
    api.get("/pharmacies").then(r => {
      setPharmacies(r.data.pharmacies);
      setPharmacyId(id => id || r.data.pharmacies[0]?.pharmacy_id || "");
    }).catch(() => setPharmacies([]));
  }, []);

  const load = useCallback(() => {
    api.get("/prescriptions").then(r => setHistory(r.data.prescriptions)).catch(() => setHistory([]));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (file && file.type.startsWith("image/")) {
      const u = URL.createObjectURL(file);
      setPreview(u);
      return () => URL.revokeObjectURL(u);
    }
    setPreview(null);
  }, [file]);

  const pick = f => {
    setError("");
    if (!f) return;
    if (!OK_TYPES.includes(f.type)) return setError("That file type isn't supported. Use a JPG, PNG or PDF.");
    if (f.size > MAX) return setError(`That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is 4 MB.`);
    setFile(f);
  };

  const clear = () => { setFile(null); setError(""); if (input.current) input.current.value = ""; };

  const submit = async e => {
    e.preventDefault();
    if (!file) return;
    if (!pharmacyId) return setError("Choose the pharmacy that should review this prescription.");
    const fd = new FormData();
    fd.append("pharmacyId", String(pharmacyId));
    fd.append("prescription", file);
    if (note.trim()) fd.append("note", note.trim());
    setProgress(0);
    try {
      await api.post("/prescriptions", fd, { onUploadProgress: ev => ev.total && setProgress(Math.round((ev.loaded / ev.total) * 100)) });
      toast.success("Prescription uploaded. A pharmacist will review it soon.");
      clear(); setNote(""); load();
    } catch (err) {
      setError(errMsg(err, "Upload failed. Try again."));
    } finally {
      setProgress(null);
    }
  };

  const uploading = progress !== null;

  return (
    <div className="container page">
      <div className="page-head">
        <h1>Prescriptions</h1>
        <p>Upload a clear photo or PDF of your prescription. A pharmacist checks it, and once it is verified you can order prescription medicines.</p>
      </div>

      <div className="two-col rx-layout">
        <form className="panel" onSubmit={submit}>
          <h2>Upload a prescription</h2>
          {!file ? (
            <div
              className={`dropzone ${drag ? "is-drag" : ""}`}
              onDragOver={e => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
            >
              <UploadCloud size={34} />
              <p><b>Drag a file here</b> or</p>
              <button type="button" className="btn btn-quiet" onClick={() => input.current?.click()}>Choose a file</button>
              <small>JPG, PNG or PDF, up to 4 MB</small>
            </div>
          ) : (
            <div className="file-preview">
              {preview ? <img src={preview} alt="Selected prescription" /> : <div className="pdf-thumb"><FileText size={40} /><span>PDF</span></div>}
              <div className="file-meta">
                <b>{file.name}</b>
                <small>{(file.size / 1024).toFixed(0)} KB</small>
              </div>
              <button type="button" className="icon-btn" onClick={clear} disabled={uploading} aria-label="Remove file"><X size={18} /></button>
            </div>
          )}
          <input ref={input} type="file" hidden accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" onChange={e => pick(e.target.files?.[0])} />

          <label className="field">Send to pharmacy
            <select value={pharmacyId} onChange={e => setPharmacyId(Number(e.target.value))} required>
              {pharmacies.map(p => <option key={p.pharmacy_id} value={p.pharmacy_id}>{p.name}</option>)}
            </select>
            <small className="muted">Only this pharmacy can see the file, and you can use it only for orders from them.</small>
          </label>

          <label className="field">Note for the pharmacist (optional)
            <textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="For example: needed for a 5 day course" />
          </label>

          {error && <div className="notice notice-bad" role="alert">{error}</div>}
          {uploading && <div className="progress" aria-label={`Uploading ${progress}%`}><span style={{ width: `${progress}%` }} /></div>}
          <button className="btn btn-primary btn-block" disabled={!file || uploading}>{uploading ? `Uploading ${progress}%` : "Upload prescription"}</button>
        </form>

        <aside className="panel tips">
          <h2>For a quick approval</h2>
          <ul>
            <li>The doctor's name, date and the medicines should be readable.</li>
            <li>Take the photo in good light, with all four corners in the frame.</li>
            <li>Use a prescription that is recent and made out in your name.</li>
          </ul>
          <p className="muted small">A verified prescription can be chosen at checkout for orders from the same pharmacy, for 30 days. Only you and that pharmacy's staff can open the file.</p>
        </aside>
      </div>

      <h2 className="h2-gap">Your uploads</h2>
      {history === null ? <div className="skeleton" style={{ height: 80, borderRadius: 14 }} /> : history.length ? (
        <div className="stack">
          {history.map(p => (
            <div className="rx-row" key={p.prescription_id}>
              <span className={`rx-ico rx-${p.verification_status.toLowerCase()}`}>
                {p.verification_status === "VERIFIED" ? <FileCheck2 size={22} /> : p.verification_status === "REJECTED" ? <FileX2 size={22} /> : <Clock size={22} />}
              </span>
              <div className="rx-main">
                <b>{p.original_name || `Prescription #${p.prescription_id}`}</b>
                <small>
                  {p.pharmacy_name} · Uploaded {timeAgo(p.uploaded_at)}
                  {p.verification_status === "VERIFIED" && (p.expired ? " · Expired" : ` · Valid until ${shortDate(p.valid_until)}`)}
                </small>
                {p.verification_status === "REJECTED" && p.reject_reason && <p className="reject-reason">Reason: {p.reject_reason}</p>}
              </div>
              <RxBadge status={p.verification_status} />
              <button className="icon-btn" onClick={() => setViewing(p)} aria-label="View file"><Eye size={18} /></button>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={ImageIcon} title="No uploads yet">Your prescriptions and their review status will show up here. <Link to="/search">Browse medicines</Link></EmptyState>
      )}

      {viewing && <PrescriptionViewer id={viewing.prescription_id} mime={viewing.mime_type} name={viewing.original_name} onClose={() => setViewing(null)} />}
    </div>
  );
}
