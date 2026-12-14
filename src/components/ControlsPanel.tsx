import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { labToCssRgb } from "../color/lab";
import { GAMUT_STATUS_COLORS, GAMUT_STATUS_LABELS } from "../gamut/classify";
import type { ColorMatch } from "../color/closestMatches";
import { formatDeviceValues } from "../gamut/format";
import type { GamutResult } from "../gamut/types";
import type { DeltaEFormula, ImportResult, LabColor, ResolvedColor } from "../types";

type ControlsPanelProps = {
  importResult: ImportResult;
  selectedColor: ResolvedColor | null;
  sampleColor: ResolvedColor | null;
  standardInputs: { l: string; a: string; b: string };
  formula: DeltaEFormula;
  tolerance: number;
  manualLabInputs: { l: string; a: string; b: string };
  comparisonResult: { value: number; inTolerance: boolean } | null;
  closestMatches: ColorMatch[] | null;
  selectedGamut: GamutResult | null;
  sampleGamut: GamutResult | null;
  standardLab: LabColor | null;
  sampleLab: LabColor | null;
  gamutColorSpace: string | null;
  gamutProfileKey: string | null;
  deviceChannelNames: string[] | null;
  onFormulaChange: (formula: DeltaEFormula) => void;
  onStandardChange: (inputs: { l: string; a: string; b: string }) => void;
  onManualLabChange: (inputs: { l: string; a: string; b: string }) => void;
  onToleranceChange: (tolerance: number) => void;
  onSelectColor: (id: string) => void;
};

const formulaOptions: Array<{ value: DeltaEFormula; label: string }> = [
  { value: "cie76", label: "CIE76" },
  { value: "cie94", label: "CIE94" },
  { value: "ciede2000", label: "CIEDE2000" },
  { value: "cmc", label: "CMC" },
];

const formatLab = (value: number) => value.toFixed(2);

export default function ControlsPanel({
  importResult,
  selectedColor,
  sampleColor,
  standardInputs,
  formula,
  tolerance,
  manualLabInputs,
  comparisonResult,
  closestMatches,
  selectedGamut,
  sampleGamut,
  standardLab,
  sampleLab,
  gamutColorSpace,
  gamutProfileKey,
  deviceChannelNames,
  onFormulaChange,
  onStandardChange,
  onManualLabChange,
  onToleranceChange,
  onSelectColor,
}: ControlsPanelProps) {
  const [lastMatches, setLastMatches] = useState<{ space: string | null; standard: GamutResult | null; sample: GamutResult | null }>({ space: null, standard: null, sample: null });
  useEffect(() => {
    if (!gamutProfileKey) {
      setLastMatches({ space: null, standard: null, sample: null });
    } else {
      setLastMatches((previous) => ({
        space: gamutProfileKey,
        standard: selectedGamut ?? (previous.space === gamutProfileKey ? previous.standard : null),
        sample: sampleGamut ?? (previous.space === gamutProfileKey ? previous.sample : null),
      }));
    }
  }, [gamutProfileKey, selectedGamut, sampleGamut]);
  const standardDisplay = selectedGamut ?? (lastMatches.space === gamutProfileKey ? lastMatches.standard : null);
  const sampleDisplay = sampleGamut ?? (lastMatches.space === gamutProfileKey ? lastMatches.sample : null);
  return (
    <>
      <header className="panel-header">
        <p className="eyebrow">Browser-only workspace</p>
        <h1>Lab Visualizer</h1>
      </header>

      {(importResult.unresolved.length > 0 || importResult.errors.length > 0) && (
        <section className="panel-section import-issues" aria-label="CxF import issues" role="status">
          {importResult.errors.map((error) => <p key={error} className="issue issue-error">{error}</p>)}
          {importResult.unresolved.map((color) => (
            <p key={`${color.path ?? color.name}-${color.reason}`} className="issue"><strong>{color.name}</strong>: {color.reason}</p>
          ))}
        </section>
      )}

      <section className="panel-section color-card standard-card" aria-labelledby="selected-heading">
        <h2 id="selected-heading">Standard Color</h2>
        <p className="muted">{selectedColor ? selectedColor.name : "Custom standard"}</p>
        <div className="manual-lab-grid">
          {(["l", "a", "b"] as const).map((channel) => (
            <label key={channel} className="field">
              <span>{channel === "l" ? "L*" : `${channel}*`}</span>
              <input aria-label={`Standard ${channel === "l" ? "L*" : `${channel}*`}`} type="number" step="0.01"
                value={standardInputs[channel]}
                onChange={(event) => onStandardChange({ ...standardInputs, [channel]: event.currentTarget.value })} />
            </label>
          ))}
        </div>
        <p className="delta-label">ΔE to Sample: {comparisonResult ? comparisonResult.value.toFixed(2) : "—"}</p>
            {gamutColorSpace && standardLab && (standardDisplay ? (
              <div className="gamut-detail" aria-busy={!selectedGamut}>
                <i className="status-dot" style={{ background: GAMUT_STATUS_COLORS[standardDisplay.status] }} />
                <strong>ΔE to {gamutColorSpace?.trim().toUpperCase() === "CMYK" ? "CMYK gamut" : "profile gamut"}: {standardDisplay.achievableDeltaE.toFixed(2)}</strong>
                <span>{GAMUT_STATUS_LABELS[standardDisplay.status]}</span>
                {deviceChannelNames && (
                  <small>{formatDeviceValues(deviceChannelNames, standardDisplay.deviceValues)}</small>
                )}
              </div>
            ) : <div className="gamut-detail gamut-updating">Updating profile match…</div>)}
      </section>

      <section className="panel-section color-card sample-card" aria-labelledby="manual-lab-heading">
        <h2 id="manual-lab-heading">Sample Color</h2>
        <p className="muted">{sampleColor ? sampleColor.name : "Custom sample"}</p>
        <div className="manual-lab-grid">
          {(["l", "a", "b"] as const).map((channel) => (
            <label key={channel} className="field">
              <span>{channel === "l" ? "L*" : `${channel}*`}</span>
              <input
                aria-label={`Sample ${channel === "l" ? "L*" : `${channel}*`}`}
                type="number"
                step="0.01"
                value={manualLabInputs[channel]}
                onChange={(event) =>
                  onManualLabChange({
                    ...manualLabInputs,
                    [channel]: event.currentTarget.value,
                  })
                }
              />
            </label>
          ))}
        </div>
        <div
          className={`comparison-result${
            comparisonResult ? (comparisonResult.inTolerance ? " is-pass" : " is-fail") : ""
          }`}
        >
          {comparisonResult ? (
            <>
              <span className="comparison-icon" aria-hidden="true">
                {comparisonResult.inTolerance ? <Check size={16} /> : <X size={16} />}
              </span>
              <strong>ΔE to Standard: {comparisonResult.value.toFixed(2)}</strong>
              <span>{comparisonResult.inTolerance ? "In tolerance" : "Out of tolerance"}</span>
            </>
          ) : (
            <span className="muted">ΔE to Standard: —</span>
          )}
        </div>
        {gamutColorSpace && sampleLab && (sampleDisplay ? (
          <div className="gamut-detail" aria-busy={!sampleGamut}>
            <i className="status-dot" style={{ background: GAMUT_STATUS_COLORS[sampleDisplay.status] }} />
            <strong>ΔE to {gamutColorSpace?.trim().toUpperCase() === "CMYK" ? "CMYK gamut" : "profile gamut"}: {sampleDisplay.achievableDeltaE.toFixed(2)}</strong>
            <span>{GAMUT_STATUS_LABELS[sampleDisplay.status]}</span>
            {deviceChannelNames && <small>{formatDeviceValues(deviceChannelNames, sampleDisplay.deviceValues)}</small>}
          </div>
        ) : <div className="gamut-detail gamut-updating">Updating profile match…</div>)}
        {closestMatches && closestMatches.length > 0 && (
          <div className="closest-matches">
            <h3 id="closest-matches-heading">Closest matches to sample</h3>
            <ol aria-labelledby="closest-matches-heading">
              {closestMatches.map((match, index) => {
                const inTolerance = match.deltaE <= tolerance;
                const isSelected = match.color.id === selectedColor?.id;
                return (
                  <li key={match.color.id}>
                    <button
                      type="button"
                      className={`match-row${isSelected ? " is-selected" : ""}`}
                      aria-pressed={isSelected}
                      title={`L* ${formatLab(match.color.lab.l)}  a* ${formatLab(match.color.lab.a)}  b* ${formatLab(
                        match.color.lab.b,
                      )}`}
                      onClick={() => onSelectColor(match.color.id)}
                    >
                      <span className="match-rank">{index + 1}</span>
                      <span className="color-swatch" style={{ background: match.color.displayRgb }} />
                      <strong>{match.color.name}</strong>
                      <span className={`match-delta${inTolerance ? " is-pass" : " is-fail"}`}>
                        ΔE {match.deltaE.toFixed(2)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>

      <section className="panel-section swatch-comparison" aria-labelledby="swatches-heading">
        <h2 id="swatches-heading">Color comparison</h2>
        <p className="swatch-note">Screen colors are sRGB approximations.</p>
        <div className="swatch-grid">
          {([
            { label: "Standard", lab: standardLab },
            { label: "Standard profile match", lab: selectedGamut?.reproducedLab ?? (standardLab && gamutProfileKey && lastMatches.space === gamutProfileKey ? lastMatches.standard?.reproducedLab : null), updating: Boolean(standardLab && gamutColorSpace && !selectedGamut) },
            { label: "Sample", lab: sampleLab },
            { label: "Sample profile match", lab: sampleGamut?.reproducedLab ?? (sampleLab && gamutProfileKey && lastMatches.space === gamutProfileKey ? lastMatches.sample?.reproducedLab : null), updating: Boolean(sampleLab && gamutColorSpace && !sampleGamut) },
          ]).map(({ label, lab, updating }) => (
            <div className="swatch-cell" key={label}>
              <span className={`comparison-swatch${lab ? "" : " is-empty"}`} style={lab ? { backgroundColor: labToCssRgb(lab) } : undefined} aria-hidden="true" />
              <strong>{label}</strong>
              {updating ? <small>Updating…</small> : !lab && <small>{label.includes("match") ? "Select a profile and enter a color" : "Enter Lab values"}</small>}
            </div>
          ))}
        </div>
      </section>

      <section className="panel-section" aria-labelledby="tolerance-heading">
        <h2 id="tolerance-heading">Tolerance</h2>
        <div className="tolerance-controls">
          <label className="field">
            <span>Formula</span>
            <select value={formula} onChange={(event) => onFormulaChange(event.currentTarget.value as DeltaEFormula)}>
              {formulaOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Delta E</span>
            <input
              min="0"
              step="0.1"
              type="number"
              value={tolerance}
              onChange={(event) => onToleranceChange(Number(event.currentTarget.value) || 0)}
            />
          </label>
        </div>
      </section>

    </>
  );
}
