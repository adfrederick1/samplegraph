import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";

import { useDragToDAW } from "../hooks/useDragToDAW";
import { computeEdgeRadius, nodeColor } from "../lib/palette";
import type {
  ClusterLabel,
  ColorBy,
  ColorContext,
  GraphData,
  GraphLink,
  GraphNode,
  LayoutMode,
} from "../types";

const sphereGeoSmall = new THREE.SphereGeometry(2, 20, 14);
const sphereGeoBig = new THREE.SphereGeometry(3.5, 20, 14);

function applyNodeHighlight(mesh: THREE.Mesh, playing: boolean, selected: boolean): void {
  if (playing) {
    mesh.scale.setScalar(1.4);
    (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.7;
  } else if (selected) {
    mesh.scale.setScalar(1.15);
    (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55;
  } else {
    mesh.scale.setScalar(1);
    (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35;
  }
}

interface Props {
  graphData: GraphData;
  colorBy: ColorBy;
  onHover: (node: GraphNode | null) => void;
  onNodeClick: (node: GraphNode, event: MouseEvent) => void;
  playingId: number | null;
  clusterLabels: ClusterLabel[];
  selectedIds: Set<number>;
  suppressClickRef: RefObject<boolean>;
  onSamplesDragged?: (sampleIds: number[]) => void;
  colorContext?: ColorContext;
  layoutMode?: LayoutMode;
}

export function ForceGraphView({
  graphData,
  colorBy,
  onHover,
  onNodeClick,
  playingId,
  clusterLabels,
  selectedIds,
  suppressClickRef,
  onSamplesDragged,
  colorContext,
  layoutMode = "force",
}: Props) {
  const ref = useRef<ForceGraphMethods<GraphNode, object> | undefined>(undefined);
  const labelsRef = useRef<THREE.Group | null>(null);
  const meshMap = useRef<Map<number, THREE.Mesh>>(new Map());

  const selectedKey = useMemo(
    () => [...selectedIds].sort((a, b) => a - b).join(","),
    [selectedIds],
  );

  const { onNodeDrag, onNodeDragEnd } = useDragToDAW({
    selectedIds,
    nodes: graphData.nodes,
    suppressClickRef,
    onSamplesDragged,
  });

  const edgeRadius = useMemo(
    () => computeEdgeRadius(graphData.links.length, graphData.nodes.length),
    [graphData],
  );

  const isSimilarityLink = useCallback((link: object) => {
    const l = link as GraphLink;
    return l.reasons?.includes("similarity") ?? false;
  }, []);

  const makeNode = useCallback(
    (node: object) => {
      const n = node as GraphNode;
      const color = nodeColor(n, colorBy, colorContext);
      const geo = n.type === "loop" ? sphereGeoBig : sphereGeoSmall;
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        metalness: 0.05,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(geo, mat);
      meshMap.current.set(n.id, mesh);
      return mesh;
    },
    [colorBy, colorContext],
  );

  useEffect(() => {
    for (const [id, mesh] of meshMap.current) {
      applyNodeHighlight(mesh, id === playingId, selectedIds.has(id));
    }
  }, [playingId, selectedKey, selectedIds]);

  // Scene setup
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const scene = g.scene();
    if (!scene.getObjectByName("sg-ambient")) {
      const amb = new THREE.AmbientLight(0x444466, 1.5);
      amb.name = "sg-ambient";
      scene.add(amb);
      const dl = new THREE.DirectionalLight(0xffffff, 0.7);
      dl.position.set(100, 200, 100);
      scene.add(dl);
      scene.add(new THREE.PointLight(0x4466aa, 1.0, 600));
    }
    setTimeout(() => {
      g.cameraPosition({ x: 300, y: 150, z: 300 }, { x: 0, y: 0, z: 0 }, 2000);
    }, 300);
  }, []);

  // Cluster labels as floating 3D text sprites
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const scene = g.scene();

    if (labelsRef.current) {
      scene.remove(labelsRef.current);
      labelsRef.current = null;
    }

    if (clusterLabels.length === 0) return;

    const timer = setTimeout(() => {
      const group = new THREE.Group();
      group.name = "sg-cluster-labels";

      for (const cl of clusterLabels) {
        let cx = 0,
          cy = 0,
          cz = 0,
          count = 0;
        for (const nodeId of cl.nodeIds) {
          const n = graphData.nodes.find((nd) => nd.id === nodeId) as
            | (GraphNode & { x?: number; y?: number; z?: number })
            | undefined;
          if (n && n.x !== undefined) {
            cx += n.x;
            cy += n.y ?? 0;
            cz += n.z ?? 0;
            count++;
          }
        }
        if (count === 0) continue;
        cx /= count;
        cy /= count;
        cz /= count;

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;
        const text = cl.label;
        const fontSize = 28;
        ctx.font = `600 ${fontSize}px -apple-system, sans-serif`;
        const metrics = ctx.measureText(text);
        canvas.width = Math.ceil(metrics.width) + 16;
        canvas.height = fontSize + 12;
        ctx.font = `600 ${fontSize}px -apple-system, sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillText(text, 8, fontSize);

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        const mat = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(cx, cy + 15, cz);
        const spriteScale = canvas.width / canvas.height;
        sprite.scale.set(spriteScale * 12, 12, 1);
        group.add(sprite);
      }

      scene.add(group);
      labelsRef.current = group;
    }, 4000);

    return () => clearTimeout(timer);
  }, [clusterLabels, graphData.nodes]);

  return (
    <ForceGraph3D
      ref={ref}
      width={typeof window !== "undefined" ? window.innerWidth : 1400}
      height={typeof window !== "undefined" ? window.innerHeight : 900}
      graphData={graphData}
      backgroundColor="#0a0a12"
      showNavInfo={false}
      linkColor={(link) => {
        if (isSimilarityLink(link)) return "#ffe9a8";
        return layoutMode === "projection"
          ? "rgba(255,255,255,0.06)"
          : "rgba(255,255,255,0.12)";
      }}
      linkOpacity={0.35}
      linkWidth={(link) => (isSimilarityLink(link) ? edgeRadius * 2.5 : edgeRadius)}
      linkDirectionalParticles={(link) => (isSimilarityLink(link) ? 5 : 0)}
      linkDirectionalParticleWidth={(link) => (isSimilarityLink(link) ? 2.5 : 0)}
      linkDirectionalParticleColor={() => "#fff6cc"}
      d3AlphaDecay={0.025}
      d3VelocityDecay={0.35}
      warmupTicks={300}
      cooldownTicks={0}
      cooldownTime={0}
      enableNodeDrag={true}
      onNodeDrag={(node) => onNodeDrag(node)}
      onNodeDragEnd={(node) => onNodeDragEnd(node)}
      onNodeHover={(node) => onHover((node as GraphNode | null) ?? null)}
      onNodeClick={(node, event) => onNodeClick(node as GraphNode, event)}
      nodeThreeObject={makeNode}
    />
  );
}
