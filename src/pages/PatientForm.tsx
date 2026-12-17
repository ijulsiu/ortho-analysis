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
      <h1>{initial ? "Ubah data pasien" : "Pasien baru"}</h1>
      <div className="formgrid">
        <label className="field">
          <span>Nama</span>
          <input required value={p.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="field">
          <span>Nomor rekam medis</span>
          <input value={p.recordNo ?? ""} onChange={(e) => set("recordNo", e.target.value)} />
        </label>
        <label className="field">
          <span>Jenis kelamin</span>
          <select value={p.sex} onChange={(e) => set("sex", e.target.value as Sex)}>
            <option value="female">Perempuan</option>
            <option value="male">Laki-laki</option>
          </select>
        </label>
        <label className="field">
          <span>Tanggal lahir</span>
          <input type="date" value={p.dob ?? ""} onChange={(e) => set("dob", e.target.value || undefined)} />
        </label>
        <label className="field">
          <span>Usia sekarang, bila tanggal lahir tidak diketahui</span>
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
        <span>Keluhan utama</span>
        <input value={p.chiefComplaint ?? ""} onChange={(e) => set("chiefComplaint", e.target.value)} />
      </label>
      <label className="field">
        <span>Riwayat medis dan dental</span>
        <textarea value={p.medicalHistory ?? ""} onChange={(e) => set("medicalHistory", e.target.value)} />
      </label>
      <div className="row">
        <button type="submit" className="primary" disabled={!valid}>Simpan</button>
        <button type="button" onClick={onCancel}>Batal</button>
        {onDelete && !confirmDelete && (
          <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>Hapus pasien</button>
        )}
        {onDelete && confirmDelete && (
          <>
            <span className="error small">Hapus pasien ini beserta semua kunjungannya? Tindakan ini tidak bisa dibatalkan.</span>
            <button type="button" className="danger" onClick={onDelete}>Ya, hapus</button>
            <button type="button" onClick={() => setConfirmDelete(false)}>Jangan</button>
          </>
        )}
      </div>
    </form>
  );
}
