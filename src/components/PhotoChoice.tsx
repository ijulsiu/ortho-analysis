import { useImageUrl } from "../hooks";
import { IMAGE_KIND_LABEL, type ImageRef } from "../lib/types";

export function PhotoChoice({ img, onPick }: { img: ImageRef; onPick: () => void }) {
  const url = useImageUrl(img.id);
  return (
    <button type="button" className="thumb-pick" onClick={onPick}>
      {url ? <img src={url} alt="" /> : <span className="muted small">Loading</span>}
      <span className="small">{img.name}</span>
      <span className="small muted">{IMAGE_KIND_LABEL[img.kind]}</span>
    </button>
  );
}
