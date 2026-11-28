import { memo } from "react";
import { SpliceSamplePack } from "../../splice/api";
import { packDetails } from "../packDetails";

function PackCard({ pack, onOpen, onDownload, downloading, downloadDisabled, eager = false }: {
  pack: SpliceSamplePack;
  onOpen: (pack: SpliceSamplePack) => void;
  onDownload: (pack: SpliceSamplePack) => void;
  downloading: boolean;
  downloadDisabled: boolean;
  eager?: boolean;
}) {
  return (
    <div className="rounded-2xl overflow-hidden bg-surface-secondary">
    <button type="button" onClick={() => onOpen(pack)}
      aria-label={`Open pack ${pack.name}`}
      className="group w-full text-left rounded-2xl overflow-hidden bg-surface-secondary cursor-pointer
                 transition-colors hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-accent">
      <img src={pack.files.find(file => file.asset_file_type_slug == "cover_image")?.url || "/img/missing-cover.png"}
        alt={`${pack.name} artwork`} draggable={false}
        width={400} height={400} loading={eager ? "eager" : "lazy"} decoding="async"
        fetchPriority={eager ? "high" : "auto"}
        onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = "/img/missing-cover.png"; }}
        className="aspect-square w-full object-cover" />
      <div className="p-4 space-y-1">
        <h2 className="font-medium line-clamp-2">{pack.name}</h2>
        <p className="text-sm text-muted line-clamp-1">{packDetails(pack) || "View samples"}</p>
      </div>
    </button>
    <button type="button" disabled={downloadDisabled} onClick={() => onDownload(pack)}
      aria-label={`Download pack ${pack.name}`}
      className="w-full px-4 py-3 text-sm text-left cursor-pointer hover:bg-surface-tertiary disabled:opacity-50 disabled:cursor-wait">
      {downloading ? "Downloading…" : "Download whole pack"}
    </button>
    </div>
  );
}

export default memo(PackCard);
