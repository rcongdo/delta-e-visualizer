import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findClosestMatches } from "./color/closestMatches";
import { labToCssRgb } from "./color/lab";
import { deltaE } from "./color/deltaE";
import { parseCxf } from "./cxf/parseCxf";
import ColorList from "./components/ColorList";
import CxfImportButton from "./components/CxfImportButton";
import ControlsPanel from "./components/ControlsPanel";
import GamutPanel, { type PointColorMode } from "./components/GamutPanel";
import LabScene from "./components/LabScene";
import { GAMUT_STATUS_COLORS, computeGamutResults, countGamutStatuses } from "./gamut/classify";
import { useGamutProfile } from "./gamut/useGamutProfile";
import type { DeltaEFormula, ImportResult, LabColor } from "./types";

const emptyImportResult: ImportResult = { colors: [], unresolved: [], errors: [] };
const devFixtureStorageKey = "__labVisualizerCxf";
const devFixtureHashPrefix = "#cxf=";

export default function App() {
  const [importResult, setImportResult] = useState<ImportResult>({ colors: [], unresolved: [], errors: [] });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [formula, setFormula] = useState<DeltaEFormula>("ciede2000");
  const [tolerance, setTolerance] = useState(2);
  const [manualLabInputs, setManualLabInputs] = useState({ l: "", a: "", b: "" });
  const [standardInputs, setStandardInputs] = useState({ l: "", a: "", b: "" });
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [showShell, setShowShell] = useState(true);
  const [pointMode, setPointMode] = useState<PointColorMode>("actual");
  const uploadSequenceRef = useRef(0);

  const selectedColor = useMemo(
    () => importResult.colors.find((color) => color.id === selectedId) ?? null,
    [importResult.colors, selectedId],
  );
  const standardLab = useMemo<LabColor | null>(() => {
    const lab = { l: Number(standardInputs.l), a: Number(standardInputs.a), b: Number(standardInputs.b) };
    return Object.values(standardInputs).every((value) => value.trim() !== "") &&
      Object.values(lab).every(Number.isFinite) ? lab : null;
  }, [standardInputs]);
  const manualLab = useMemo<LabColor | null>(() => {
    const lab = {
      l: Number(manualLabInputs.l),
      a: Number(manualLabInputs.a),
      b: Number(manualLabInputs.b),
    };

    return Object.values(manualLabInputs).every((value) => value.trim() !== "") &&
      Number.isFinite(lab.l) &&
      Number.isFinite(lab.a) &&
      Number.isFinite(lab.b)
      ? lab
      : null;
  }, [manualLabInputs]);
  // Include the editable colors in profile calculations, even when they do not come from the library.
  const comparisonColors = useMemo(() => {
    const existing = new Set(importResult.colors.map((color) => color.id));
    const makeColor = (name: string, lab: LabColor | null) => {
      if (!lab) return null;
      let id = `__comparison_${name}_${lab.l}_${lab.a}_${lab.b}`;
      while (existing.has(id)) id += "_";
      existing.add(id);
      return { id, name, lab, displayRgb: labToCssRgb(lab), source: "lab" as const };
    };
    return { standard: makeColor("standard", standardLab), sample: makeColor("sample", manualLab) };
  }, [importResult.colors, standardLab, manualLab]);
  const profileColors = useMemo(() => [
    ...importResult.colors,
    ...[comparisonColors.standard, comparisonColors.sample].filter((color) => color !== null),
  ], [importResult.colors, comparisonColors]);
  const gamut = useGamutProfile(profileColors);
  const comparisonResult = useMemo(() => {
    if (!standardLab || !manualLab) {
      return null;
    }

    const value = deltaE(formula, manualLab, standardLab);
    return {
      value,
      inTolerance: value <= tolerance,
    };
  }, [formula, manualLab, standardLab, tolerance]);
  const closestMatches = useMemo(
    () => (manualLab && importResult.colors.length > 0 ? findClosestMatches(importResult.colors, manualLab, formula, 3) : null),
    [formula, importResult.colors, manualLab],
  );
  const gamutResults = useMemo(
    () =>
      gamut.reproductions ? computeGamutResults(importResult.colors, gamut.reproductions, formula, tolerance) : null,
    [formula, gamut.reproductions, importResult.colors, tolerance],
  );
  const gamutCounts = useMemo(() => (gamutResults ? countGamutStatuses(gamutResults) : null), [gamutResults]);
  const pointColors = useMemo(
    () =>
      pointMode === "gamut" && gamutResults
        ? new Map([...gamutResults].map(([id, result]) => [id, GAMUT_STATUS_COLORS[result.status]]))
        : null,
    [gamutResults, pointMode],
  );
  const comparisonGamut = useMemo(() => gamut.reproductions
    ? computeGamutResults(profileColors, gamut.reproductions, formula, tolerance) : null,
    [profileColors, gamut.reproductions, formula, tolerance]);
  const selectedGamut = (comparisonColors.standard && comparisonGamut?.get(comparisonColors.standard.id)) || null;
  const sampleGamut = (comparisonColors.sample && comparisonGamut?.get(comparisonColors.sample.id)) || null;

  const applyImportedText = (text: string) => {
    const result = parseCxf(text);
    setImportResult(result);
    setSelectedId(result.colors[0]?.id ?? null);
    const first = result.colors[0];
    setStandardInputs(first ? { l: String(first.lab.l), a: String(first.lab.a), b: String(first.lab.b) } : { l: "", a: "", b: "" });
    setSampleId(null);
  };

  const selectStandard = useCallback((id: string) => {
    const color = importResult.colors.find((candidate) => candidate.id === id);
    if (!color) return;
    setSelectedId(id);
    setStandardInputs({ l: String(color.lab.l), a: String(color.lab.a), b: String(color.lab.b) });
  }, [importResult.colors]);

  const selectSample = useCallback((id: string) => {
    const color = importResult.colors.find((candidate) => candidate.id === id);
    if (!color) return;
    setSampleId(id);
    setManualLabInputs({ l: String(color.lab.l), a: String(color.lab.a), b: String(color.lab.b) });
  }, [importResult.colors]);

  useEffect(() => {
    if (window.location.hash.startsWith(devFixtureHashPrefix)) {
      try {
        applyImportedText(decodeURIComponent(window.location.hash.slice(devFixtureHashPrefix.length)));
      } catch {
        setImportResult({ colors: [], unresolved: [], errors: ["Unable to decode CxF data from the URL fragment."] });
      }
    }
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    window.__loadLabVisualizerCxf = applyImportedText;
    const storedFixture = window.localStorage.getItem(devFixtureStorageKey);
    if (storedFixture) {
      window.localStorage.removeItem(devFixtureStorageKey);
      applyImportedText(storedFixture);
    }
    return () => {
      delete window.__loadLabVisualizerCxf;
    };
  }, []);

  const handleFileUpload = async (file: File | null) => {
    const uploadSequence = uploadSequenceRef.current + 1;
    uploadSequenceRef.current = uploadSequence;

    if (!file) {
      setImportResult(emptyImportResult);
      setImportFileName(null);
      setSelectedId(null);
      setStandardInputs({ l: "", a: "", b: "" });
      setSampleId(null);
      return;
    }

    try {
      const text = await file.text();
      if (uploadSequence !== uploadSequenceRef.current) {
        return;
      }
      applyImportedText(text);
      setImportFileName(file.name);
    } catch (error) {
      if (uploadSequence !== uploadSequenceRef.current) {
        return;
      }
      setImportResult({
        colors: [],
        unresolved: [],
        errors: [error instanceof Error ? error.message : "Unable to read file"],
      });
      setImportFileName(null);
      setSelectedId(null);
      setStandardInputs({ l: "", a: "", b: "" });
      setSampleId(null);
    }
  };

  return (
    <main className="app-shell">
      <section className="scene-panel" aria-label="3D Lab color space">
        <LabScene
          colors={importResult.colors}
          comparisonLab={manualLab}
          standardLab={standardLab}
          selectedId={selectedId}
          formula={formula}
          tolerance={tolerance}
          pointColors={pointColors}
          shell={gamut.shell}
          showShell={showShell}
          reproducedLab={selectedGamut?.reproducedLab ?? null}
          onSelect={selectStandard}
        />
        <div className="scene-toolbar">
          <CxfImportButton fileName={importFileName} error={importResult.colors.length === 0 && importResult.errors.length > 0 ? importResult.errors.join(" ") : null} onFileUpload={handleFileUpload} />
            <GamutPanel
              selection={gamut.selection}
              pendingSelection={gamut.pendingSelection}
              error={gamut.error}
              info={gamut.info}
              counts={gamutCounts}
              showShell={showShell}
              pointMode={pointMode}
              onSelectPreset={gamut.selectPreset}
              onUploadProfile={gamut.uploadProfile}
              onShowShellChange={setShowShell}
              onPointModeChange={setPointMode}
            />
        </div>
      </section>
      <aside className="tool-panel" aria-label="Color standard controls">
        <ControlsPanel
          importResult={importResult}
          selectedColor={selectedColor}
          standardInputs={standardInputs}
          sampleColor={importResult.colors.find((color) => color.id === sampleId) ?? null}
          formula={formula}
          tolerance={tolerance}
          manualLabInputs={manualLabInputs}
          comparisonResult={comparisonResult}
          closestMatches={closestMatches}
          selectedGamut={selectedGamut}
          sampleGamut={sampleGamut}
          standardLab={standardLab}
          sampleLab={manualLab}
          gamutColorSpace={gamut.info?.colorSpace ?? null}
          gamutProfileKey={gamut.info ? `${gamut.info.name}:${JSON.stringify(gamut.selection)}` : null}
          deviceChannelNames={gamut.info?.channelNames ?? null}
          onFormulaChange={setFormula}
          onStandardChange={(inputs) => { setStandardInputs(inputs); setSelectedId(null); }}
          onManualLabChange={(inputs) => { setManualLabInputs(inputs); setSampleId(null); }}
          onSelectColor={selectStandard}
          onToleranceChange={setTolerance}
        />
        <ColorList
          colors={importResult.colors}
          selectedId={selectedId}
          sampleId={sampleId}
          gamutResults={gamutResults}
          onSelectStandard={selectStandard}
          onSelectSample={selectSample}
        />
      </aside>
    </main>
  );
}
