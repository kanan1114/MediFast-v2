// Small pieces shared by the admin tabs.
import React, { useCallback, useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { useToast } from "../../components/Toast";

// Loads a list from the API and gives back [rows, reload, setRows].
export function useList(url, key, params) {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const qs = JSON.stringify(params || {});
  const reload = useCallback(() => {
    api.get(url, { params: JSON.parse(qs) }).then(r => setRows(r.data[key])).catch(err => { setRows([]); toast.error(errMsg(err)); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key, qs]);
  useEffect(reload, [reload]);
  return [rows, reload, setRows];
}

// Form state plus a submit helper that shows the server's validation message.
export function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (name, value) => setValues(v => ({ ...v, [name]: value }));
  const bind = name => ({
    name,
    value: values[name] ?? "",
    onChange: e => set(name, e.target.type === "checkbox" ? e.target.checked : e.target.value)
  });
  const onSubmit = async e => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try { await submit(values); }
    catch (err) { setError(errMsg(err)); }
    finally { setSaving(false); }
  };
  return { values, set, bind, onSubmit, error, saving };
}

export const ActiveBadge = ({ active }) => (
  <span className={`badge ${active ? "badge-good" : "badge-off"}`}>{active ? "Active" : "Inactive"}</span>
);

export function FormFooter({ error, saving, onCancel, label = "Save" }) {
  return (
    <>
      {error && <div className="notice notice-bad" role="alert">{error}</div>}
      <div className="btn-row">
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={saving}>{saving ? "Saving..." : label}</button>
      </div>
    </>
  );
}

// Sends only the fields that changed, so a PATCH doesn't overwrite anything else.
export function changed(original, values, numeric = []) {
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    const val = numeric.includes(k) ? (v === "" || v == null ? null : Number(v)) : v === "" ? null : v;
    if (val !== (original[k] ?? null)) out[k] = val;
  }
  return out;
}
