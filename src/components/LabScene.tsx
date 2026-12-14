import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { labToSrgb } from "../color/lab";
import type { GamutShell } from "../gamut/types";
import { buildToleranceSurface } from "../tolerance/surface";
import type { DeltaEFormula, LabColor, ResolvedColor } from "../types";
import { labToSceneVector } from "./labSceneCoordinates";

type LabSceneProps = {
  colors: ResolvedColor[];
  comparisonLab: LabColor | null;
  standardLab: LabColor | null;
  selectedId: string | null;
  formula: DeltaEFormula;
  tolerance: number;
  /** Status colors by color id; null shows each point's own color. */
  pointColors: Map<string, string> | null;
  shell: GamutShell | null;
  showShell: boolean;
  /** Where the selected color lands after the profile round trip. */
  reproducedLab: LabColor | null;
  onSelect: (id: string) => void;
};

type SceneState = {
  camera: THREE.PerspectiveCamera;
  comparisonMesh: THREE.Mesh;
  customStandardMesh: THREE.Mesh;
  controls: OrbitControls;
  frameId: number;
  pointsGroup: THREE.Group;
  pointMeshes: THREE.Mesh[];
  raycaster: THREE.Raycaster;
  renderer: THREE.WebGLRenderer;
  reproductionLine: THREE.Line;
  reproductionMarker: THREE.Mesh;
  scene: THREE.Scene;
  shellMesh: THREE.Mesh | null;
  target: THREE.Vector3;
  toleranceMesh: THREE.Mesh | null;
};

const axisLength = 145;
const pointGeometry = new THREE.SphereGeometry(0.336, 16, 10);
const comparisonGeometry = new THREE.SphereGeometry(0.504, 18, 12);
const reproductionGeometry = new THREE.SphereGeometry(0.49, 12, 8);

function labToThreeColor(lab: LabColor) {
  const rgb = labToSrgb(lab);
  return new THREE.Color().setRGB(rgb.r, rgb.g, rgb.b, THREE.SRGBColorSpace);
}

function createAxis(start: THREE.Vector3, end: THREE.Vector3, color: number) {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([start, end]),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 }),
  );
}

function createAxisLabel(text: string, position: THREE.Vector3, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = "700 30px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 5;
  context.strokeStyle = "rgba(16, 21, 18, 0.86)";
  context.strokeText(text, canvas.width / 2, canvas.height / 2);
  context.fillStyle = color;
  context.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    }),
  );
  sprite.position.copy(position);
  sprite.scale.set(18, 9, 1);
  return sprite;
}

function disposeMaterial(material: THREE.Material | THREE.Material[]) {
  const materials = Array.isArray(material) ? material : [material];
  materials.forEach((entry) => {
    if ("map" in entry && entry.map instanceof THREE.Texture) {
      entry.map.dispose();
    }
    entry.dispose();
  });
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.GridHelper) {
      child.geometry.dispose();
      disposeMaterial(child.material);
    } else if (child instanceof THREE.Sprite) {
      disposeMaterial(child.material);
    }
  });
}

function makeToleranceGeometry(center: LabColor, formula: DeltaEFormula, tolerance: number) {
  const surface = buildToleranceSurface({ center, formula, tolerance, rings: 18, segments: 36 });
  const positions = new Float32Array(surface.vertices.length * 3);

  surface.vertices.forEach((vertex, index) => {
    const offset = index * 3;
    const position = labToSceneVector(vertex);
    positions[offset] = position.x;
    positions[offset + 1] = position.y;
    positions[offset + 2] = position.z;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(surface.indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeShellGeometry(shell: GamutShell) {
  const positions = new Float32Array(shell.positions.length);
  const colors = new Float32Array(shell.positions.length);

  for (let offset = 0; offset < shell.positions.length; offset += 3) {
    const lab = { l: shell.positions[offset], a: shell.positions[offset + 1], b: shell.positions[offset + 2] };
    const position = labToSceneVector(lab);
    const color = labToThreeColor(lab);
    positions[offset] = position.x;
    positions[offset + 1] = position.y;
    positions[offset + 2] = position.z;
    colors[offset] = color.r;
    colors[offset + 1] = color.g;
    colors[offset + 2] = color.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(shell.indices, 1));
  return geometry;
}

export default function LabScene({
  colors,
  comparisonLab,
  standardLab,
  selectedId,
  formula,
  tolerance,
  pointColors,
  shell,
  showShell,
  reproducedLab,
  onSelect,
}: LabSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<SceneState | null>(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!mountRef.current) {
      return;
    }

    const mount = mountRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101512);
    scene.add(new THREE.AmbientLight(0xffffff, 1.4));

    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 1000);
    camera.position.set(155, 118, 210);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 50, 0);
    controls.minDistance = 60;
    controls.maxDistance = 420;

    const axes = new THREE.Group();
    axes.add(createAxis(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 105, 0), 0xded9ca));
    axes.add(createAxis(new THREE.Vector3(-axisLength, 50, 0), new THREE.Vector3(axisLength, 50, 0), 0xe46d4f));
    axes.add(createAxis(new THREE.Vector3(0, 50, -axisLength), new THREE.Vector3(0, 50, axisLength), 0x4d8ee5));
    axes.add(createAxisLabel("L*", new THREE.Vector3(0, 112, 0), "#f5f1e7"));
    axes.add(createAxisLabel("a*", labToSceneVector({ l: 50, a: axisLength + 14, b: 0 }), "#ff876b"));
    axes.add(createAxisLabel("b*", new THREE.Vector3(0, 50, axisLength + 14), "#72a8ff"));
    scene.add(axes);

    const grid = new THREE.GridHelper(290, 10, 0x2e3b30, 0x263026);
    grid.position.y = 0;
    scene.add(grid);

    const pointsGroup = new THREE.Group();
    scene.add(pointsGroup);

    const customStandardMesh = new THREE.Mesh(
      pointGeometry.clone(),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    customStandardMesh.scale.setScalar(2.2);
    customStandardMesh.visible = false;
    scene.add(customStandardMesh);

    const comparisonMesh = new THREE.Mesh(
      comparisonGeometry.clone(),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      }),
    );
    comparisonMesh.visible = false;
    scene.add(comparisonMesh);

    const reproductionLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }),
    );
    reproductionLine.visible = false;
    scene.add(reproductionLine);

    const reproductionMarker = new THREE.Mesh(
      reproductionGeometry.clone(),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true }),
    );
    reproductionMarker.visible = false;
    scene.add(reproductionMarker);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const target = new THREE.Vector3(0, 50, 0);

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const handleClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(stateRef.current?.pointMeshes ?? [], false)[0];

      if (hit?.object.userData.colorId) {
        onSelectRef.current(hit.object.userData.colorId as string);
      }
    };

    renderer.domElement.addEventListener("click", handleClick);
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();

    const animate = () => {
      controls.target.lerp(target, 0.08);
      controls.update();
      renderer.render(scene, camera);
      const state = stateRef.current;
      if (state) {
        state.frameId = window.requestAnimationFrame(animate);
      }
    };

    stateRef.current = {
      camera,
      comparisonMesh,
      customStandardMesh,
      controls,
      frameId: window.requestAnimationFrame(animate),
      pointsGroup,
      pointMeshes: [],
      raycaster,
      renderer,
      reproductionLine,
      reproductionMarker,
      scene,
      shellMesh: null,
      target,
      toleranceMesh: null,
    };

    return () => {
      const state = stateRef.current;
      if (state) {
        window.cancelAnimationFrame(state.frameId);
        state.controls.dispose();
        state.renderer.domElement.removeEventListener("click", handleClick);
        disposeObject(state.scene);
        state.renderer.dispose();
      }
      observer.disconnect();
      mount.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    state.pointMeshes.forEach((mesh) => {
      state.pointsGroup.remove(mesh);
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => material.dispose());
    });

    state.pointMeshes = colors.map((color) => {
      const pointColor = labToThreeColor(color.lab);
      const material = new THREE.MeshBasicMaterial({
        color: pointColor,
      });
      const mesh = new THREE.Mesh(pointGeometry.clone(), material);
      mesh.position.copy(labToSceneVector(color.lab));
      mesh.userData.colorId = color.id;
      state.pointsGroup.add(mesh);
      return mesh;
    });
  }, [colors]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    state.pointMeshes.forEach((mesh) => {
      const selected = mesh.userData.colorId === selectedId;
      mesh.scale.setScalar(selected ? 2.2 : 1);
    });

    state.customStandardMesh.visible = Boolean(standardLab && !selectedId);
    if (standardLab && !selectedId) {
      state.customStandardMesh.position.copy(labToSceneVector(standardLab));
      (state.customStandardMesh.material as THREE.MeshBasicMaterial).color.copy(labToThreeColor(standardLab));
    }

    if (!standardLab) {
      state.target.set(0, 50, 0);
      if (state.toleranceMesh) {
        state.scene.remove(state.toleranceMesh);
        disposeObject(state.toleranceMesh);
        state.toleranceMesh = null;
      }
      return;
    }

    const selectedPoint = labToSceneVector(standardLab);
    state.target.copy(selectedPoint);

    if (state.toleranceMesh) {
      state.scene.remove(state.toleranceMesh);
      disposeObject(state.toleranceMesh);
    }

    const mesh = new THREE.Mesh(
      makeToleranceGeometry(standardLab, formula, tolerance),
      new THREE.MeshStandardMaterial({
        color: labToThreeColor(standardLab),
        opacity: 0.58,
        transparent: true,
        wireframe: true,
        roughness: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    state.toleranceMesh = mesh;
    state.scene.add(mesh);
  }, [formula, standardLab, selectedId, tolerance]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    if (!comparisonLab) {
      state.comparisonMesh.visible = false;
      return;
    }

    state.comparisonMesh.visible = true;
    state.comparisonMesh.position.copy(labToSceneVector(comparisonLab));
  }, [comparisonLab]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    const labById = new Map(colors.map((color) => [color.id, color.lab]));
    state.pointMeshes.forEach((mesh) => {
      const id = mesh.userData.colorId as string;
      const material = mesh.material as THREE.MeshBasicMaterial;
      const statusColor = pointColors?.get(id);
      const lab = labById.get(id);

      if (statusColor) {
        material.color.set(statusColor);
      } else if (lab) {
        material.color.copy(labToThreeColor(lab));
      }
    });
  }, [colors, pointColors]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    if (state.shellMesh) {
      state.scene.remove(state.shellMesh);
      disposeObject(state.shellMesh);
      state.shellMesh = null;
    }
    if (!shell) {
      return;
    }

    const mesh = new THREE.Mesh(
      makeShellGeometry(shell),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.renderOrder = -1;
    state.shellMesh = mesh;
    state.scene.add(mesh);
  }, [shell]);

  useEffect(() => {
    const mesh = stateRef.current?.shellMesh;
    if (mesh) {
      mesh.visible = showShell;
    }
  }, [shell, showShell]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) {
      return;
    }

    if (!standardLab || !reproducedLab) {
      state.reproductionLine.visible = false;
      state.reproductionMarker.visible = false;
      return;
    }

    const from = labToSceneVector(standardLab);
    const to = labToSceneVector(reproducedLab);
    const linePositions = state.reproductionLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    linePositions.setXYZ(0, from.x, from.y, from.z);
    linePositions.setXYZ(1, to.x, to.y, to.z);
    linePositions.needsUpdate = true;
    state.reproductionLine.geometry.computeBoundingSphere();
    state.reproductionLine.visible = true;

    state.reproductionMarker.position.copy(to);
    (state.reproductionMarker.material as THREE.MeshBasicMaterial).color.copy(labToThreeColor(reproducedLab));
    state.reproductionMarker.visible = true;
  }, [reproducedLab, standardLab]);

  return (
    <div className="lab-scene" ref={mountRef}>
      <div className="scene-legend" aria-hidden="true">
        <span>L* up</span>
        <span>a* red</span>
        <span>b* blue</span>
      </div>
      {colors.length === 0 && !standardLab && (
        <div className="empty-scene">
          <span className="scene-kicker">L*a*b*</span>
          <strong>Enter a standard or import a CxF file</strong>
        </div>
      )}
    </div>
  );
}
