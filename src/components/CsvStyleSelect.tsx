import type { CsvStyle } from "../lib/export";

export function CsvStyleSelect({ value, onChange }: { value: CsvStyle; onChange: (s: CsvStyle) => void }) {
  return (
    <select aria-label="Format CSV" title="Pilih sesuai pengaturan wilayah Excel Anda" value={value} onChange={(e) => onChange(e.target.value as CsvStyle)}>
      <option value="id">CSV Excel Indonesia (; dan koma desimal)</option>
      <option value="intl">CSV internasional (, dan titik desimal)</option>
    </select>
  );
}
