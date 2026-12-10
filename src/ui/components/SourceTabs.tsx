import { Button } from "@heroui/react";

import { SOURCES } from "../../catalogue/sources";
import type { CatalogueSourceId } from "../../catalogue/types";

/** Switches which catalogue the browse screen searches. Splice is the default. */
export default function SourceTabs({ value, onChange }: {
  value: CatalogueSourceId;
  onChange: (source: CatalogueSourceId) => void;
}) {
  return (
    <nav aria-label="Catalogue source" className="flex items-center gap-2">
      <span className="text-sm text-muted me-1">Catalogue</span>
      {SOURCES.map(source =>
        <Button key={source.id}
          size="sm"
          variant={source.id === value ? "primary" : "outline"}
          aria-current={source.id === value ? "page" : undefined}
          onClick={() => onChange(source.id)}
        >{source.label}</Button>)}
    </nav>
  );
}
