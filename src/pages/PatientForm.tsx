import { useState } from "react";
import { uid } from "../lib/storage";
import type { Patient, Sex } from "../lib/types";

interface Props {
  initial?: Patient;
  onSave: (p: Patient) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function PatientForm({ initial, onSave, onCancel, onDelete }: Props) {
  const [p, setP] = useState<Patient>(
    initial ?? { id: uid(), name: "", sex: "female", createdAt: new Date().toISOString().slice(0, 10) },
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Patient>(k: K, v: Patient[K]) => setP((x) => ({ ...x, [k]: v }));
  const valid = p.name.trim().length > 0;
  return (
    <form
      className="panel stack"
      style={{ maxWidth: 720 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ ...p, name: p.name.trim() });
      }}
    >
      <h1>{initial ? "Edit patient" : "New patient"}</h1>
      <div className="formgrid">
        <label className="field">
          <span>Name</span>
          <input required value={p.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="field">
          <span>Record number</span>
          <input value={p.recordNo ?? ""} onChange={(e) => set("recordNo", e.target.value)} />
        </label>
        <label className="field">
          <span>Sex</span>
          <select value={p.sex} onChange={(e) => set("sex", e.target.value as Sex)}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label className="field">
          <span>Date of birth</span>
          <input type="date" value={p.dob ?? ""} onChange={(e) => set("dob", e.target.value || undefined)} />
        </label>
        <label className="field">
          <span>Age today, if no date of birth</span>
          <input
            type="number"
            min={3}
            max={90}
            step={0.5}
            value={p.ageAtCreation ?? ""}
            onChange={(e) => set("ageAtCreation", e.target.value === "" ? undefined : +e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        <span>Chief complaint</span>
        <input value={p.chiefComplaint ?? ""} onChange={(e) => set("chiefComplaint", e.target.value)} />
      </label>
      <label className="field">
        <span>Medical and dental history</span>
        <textarea value={p.medicalHistory ?? ""} onChange={(e) => set("medicalHistory", e.target.value)} />
      </label>
      <div className="row">
        <button type="submit" className="primary" disabled={!valid}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {onDelete && !confirmDelete && (
          <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>Delete patient</button>
        )}
        {onDelete && confirmDelete && (
          <>
            <span className="error small">Delete this patient and all visits? This cannot be undone.</span>
            <button type="button" className="danger" onClick={onDelete}>Yes, delete</button>
            <button type="button" onClick={() => setConfirmDelete(false)}>Keep</button>
          </>
        )}
      </div>
    </form>
  );
}
