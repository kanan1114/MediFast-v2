import React, { useEffect, useState } from "react";
import api from "../api";
import Modal from "./Modal";

// Prescription files need the login token, so they are fetched as a blob instead of linked directly.
export default function PrescriptionViewer({ id, mime, name, onClose }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    api.get(`/prescriptions/${id}/file`, { responseType: "blob" })
      .then(r => { if (!cancelled) { objectUrl = URL.createObjectURL(r.data); setUrl(objectUrl); } })
      .catch(() => !cancelled && setError("Could not load this file."));
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);

  return (
    <Modal title={name || `Prescription #${id}`} onClose={onClose} wide>
      {error && <div className="notice notice-bad">{error}</div>}
      {!url && !error && <div className="skeleton" style={{ height: 320, borderRadius: 12 }} />}
      {url && (mime === "application/pdf"
        ? <iframe title="Prescription PDF" src={url} className="rx-frame" />
        : <img src={url} alt="Uploaded prescription" className="rx-image" />)}
    </Modal>
  );
}
