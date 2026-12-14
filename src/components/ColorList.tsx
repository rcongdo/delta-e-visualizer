import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { GAMUT_STATUS_LABELS } from "../gamut/classify";
import type { GamutResult } from "../gamut/types";
import type { ResolvedColor } from "../types";
import { arrangeColors, type SortDirection, type SortKey, type StatusFilter } from "./colorListModel";

type ColorListProps = {
  colors: ResolvedColor[];
  selectedId: string | null;
  sampleId: string | null;
  gamutResults: Map<string, GamutResult> | null;
  onSelectStandard: (id: string) => void;
  onSelectSample: (id: string) => void;
};

const sortOptions: Array<{ value: SortKey; label: string; needsGamut?: boolean }> = [
  { value: "name", label: "Name" },
  { value: "deltaE", label: "Achievable ΔE", needsGamut: true },
  { value: "l", label: "L*" },
  { value: "chroma", label: "Chroma" },
  { value: "hue", label: "Hue" },
];

const statusFilters: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "in", label: "In gamut" },
  { value: "within", label: "Within tol" },
  { value: "out", label: "Out" },
];

export default function ColorList({ colors, selectedId, sampleId, gamutResults, onSelectStandard, onSelectSample }: ColorListProps) {
  const [librarySelectionId, setLibrarySelectionId] = useState<string | null>(null);
  const librarySelection = colors.find((color) => color.id === librarySelectionId) ?? null;
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [direction, setDirection] = useState<SortDirection>("asc");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const hasGamut = gamutResults !== null;
  const shownSortKey = !hasGamut && sortKey === "deltaE" ? "name" : sortKey;

  const visibleColors = useMemo(
    () => arrangeColors(colors, { query, sortKey, direction, statusFilter }, gamutResults),
    [colors, direction, gamutResults, query, sortKey, statusFilter],
  );

  return (
    <section className="panel-section color-list-section" aria-labelledby="color-list-heading">
      <div className="section-heading-row">
        <h2 id="color-list-heading">Color Library</h2>
        <span>{visibleColors.length}</span>
      </div>
      <p className="library-hint">Choose a color below, then load it as the Standard or Sample.</p>
      <label className="search-field">
        <Search aria-hidden="true" size={15} />
        <input
          type="search"
          placeholder="Search colors"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      <div className="list-controls">
        <label className="field">
          <span>Sort</span>
          <select value={shownSortKey} onChange={(event) => setSortKey(event.currentTarget.value as SortKey)}>
            {sortOptions
              .filter((option) => hasGamut || !option.needsGamut)
              .map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          className="icon-button"
          aria-label={direction === "asc" ? "Sort descending" : "Sort ascending"}
          title={direction === "asc" ? "Ascending" : "Descending"}
          onClick={() => setDirection(direction === "asc" ? "desc" : "asc")}
        >
          {direction === "asc" ? <ArrowUpNarrowWide size={15} /> : <ArrowDownWideNarrow size={15} />}
        </button>
      </div>
      {hasGamut && (
        <div className="status-chips" role="group" aria-label="Filter by gamut status">
          {statusFilters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              className={`status-chip${filter.value !== "all" ? ` status-${filter.value}` : ""}${
                statusFilter === filter.value ? " is-active" : ""
              }`}
              aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      )}
      <div className="library-detail" aria-live="polite">
        {librarySelection ? (
          <>
            <div className="library-detail-color">
              <span className="library-detail-swatch" style={{ backgroundColor: librarySelection.displayRgb }} />
              <span><strong>{librarySelection.name}</strong><small>L* {librarySelection.lab.l.toFixed(2)} · a* {librarySelection.lab.a.toFixed(2)} · b* {librarySelection.lab.b.toFixed(2)}</small></span>
            </div>
            <div className="library-detail-actions">
              <button type="button" aria-label={`Load ${librarySelection.name} as standard`} onClick={() => onSelectStandard(librarySelection.id)}>{selectedId === librarySelection.id ? "Loaded as Standard" : "Load as Standard"}</button>
              <button type="button" aria-label={`Load ${librarySelection.name} as sample`} onClick={() => onSelectSample(librarySelection.id)}>{sampleId === librarySelection.id ? "Loaded as Sample" : "Load as Sample"}</button>
            </div>
          </>
        ) : <p>Select a color below to see its details and load it.</p>}
      </div>
      <div className="color-list" role="list" aria-label="Color Library">
        {visibleColors.map((color) => {
          const selected = color.id === librarySelectionId;
          const result = gamutResults?.get(color.id);
          return (
            <div key={color.id} role="listitem">
              <button type="button" className={`color-row${selected ? " is-selected" : ""}`} aria-label={`View ${color.name}`} aria-pressed={selected} onClick={() => setLibrarySelectionId(color.id)}>
                <span className="color-swatch" style={{ background: color.displayRgb }} />
                <span className="color-row-main"><strong>{color.name}</strong><small>L {color.lab.l.toFixed(1)} · a {color.lab.a.toFixed(1)} · b {color.lab.b.toFixed(1)}</small></span>
                {result && <span className={`delta-badge status-${result.status}`} title={`ΔE to profile gamut: ${GAMUT_STATUS_LABELS[result.status]}`}>ΔE gamut {result.achievableDeltaE.toFixed(2)}</span>}
              </button>
            </div>
          );
        })}
        {visibleColors.length === 0 && <p className="empty-list">{colors.length === 0 ? "Import a CxF file to add colors to the library." : "No colors match your search or filter."}</p>}
      </div>
    </section>
  );
}
