// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./components/LabScene", () => ({ default: () => <div>Scene</div> }));
vi.mock("./gamut/useGamutProfile", () => ({ useGamutProfile: () => ({
  reproductions: null, shell: null, selection: { kind: "none" }, pendingSelection: null,
  error: null, info: null, selectPreset: vi.fn(), uploadProfile: vi.fn(),
}) }));
vi.mock("./components/GamutPanel", () => ({ default: () => <div>Gamut</div> }));

const cxf = `<CxF><ObjectCollection><Object ID="one"><Name>Gray</Name><CIELab><L>60</L><A>0</A><B>0</B></CIELab></Object><Object ID="two"><Name>Warm</Name><CIELab><L>60</L><A>2</A><B>2</B></CIELab></Object></ObjectCollection></CxF>`;
Object.defineProperty(window, "localStorage", { value: { getItem: () => null, removeItem: () => {} }, configurable: true });
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => { if (root) act(() => root?.unmount()); document.body.innerHTML = ""; });

it("loads library colors into either comparison field without overwriting the other", async () => {
  const host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<App />));
  await act(async () => window.__loadLabVisualizerCxf?.(cxf));
  const input = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const click = async (label: string) => { const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`); expect(button).not.toBeNull(); await act(async () => button!.click()); };
  expect(input("Standard L*").value).toBe("60");
  await click("View Warm");
  await click("Load Warm as sample");
  expect(input("Sample a*").value).toBe("2");
  expect(host.textContent).toContain("ΔE to Standard: 3.33");
  await click("Load Warm as standard");
  expect(input("Standard a*").value).toBe("2");
  expect(input("Sample a*").value).toBe("2");
  expect(host.textContent).toContain("ΔE to Standard: 0.00");
  await click("View Gray");
  await click("Load Gray as sample");
  expect(input("Sample a*").value).toBe("0");
  expect(input("Standard a*").value).toBe("2");
  expect(host.textContent).not.toContain("Path");
});
