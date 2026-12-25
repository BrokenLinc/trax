import * as THREE from 'three';

import {
  poiDistanceM,
  poiStage,
  type PointOfInterest,
  type PoiParams,
} from '../world/pointsOfInterest.ts';
import type { SpriteAnchor } from './spriteLayer.ts';

export interface PoiFrame {
  points: readonly PointOfInterest[];
  playerRow: number;
  playerX: number;
  anchor: SpriteAnchor;
  /** World root the road-local points hang from: it carries the road skew. */
  root: THREE.Matrix4;
  camera: THREE.Camera;
  /** View size in CSS pixels. */
  width: number;
  height: number;
}

interface Marker {
  el: HTMLElement;
  label: HTMLElement;
  text: string;
}

const STYLE_ID = 'mode7-poi-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // The inner parts fade; the marker itself moves every frame and must not lag.
  style.textContent = `
    .mode7-pois {
      position: absolute;
      inset: 0;
      z-index: 4;
      overflow: hidden;
      pointer-events: none;
    }
    .mode7-poi {
      position: absolute;
      left: 0;
      top: 0;
      will-change: transform;
    }
    .mode7-poi i, .mode7-poi span {
      position: absolute;
      opacity: 0;
      transition: opacity 0.3s;
    }
    .mode7-poi i {
      box-sizing: border-box;
      width: 12px;
      height: 12px;
      left: -6px;
      top: -6px;
      border: 2px solid rgba(20, 16, 12, 0.8);
      border-radius: 50%;
      background: #ffd98a;
    }
    .mode7-poi span {
      bottom: 10px;
      transform: translateX(-50%);
      white-space: nowrap;
      color: #fff3d6;
      font: 700 14px ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-shadow: 0 0 3px #14100c, 0 1px 2px #14100c, 0 0 1px #14100c;
    }
    .mode7-poi[data-stage='dot'] i,
    .mode7-poi[data-stage='distance'] i,
    .mode7-poi[data-stage='distance'] span {
      opacity: 1;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Markers over points of interest, drawn on top of the frame so trees, hills
 * and darkness never hide them. They are page elements rather than scene
 * sprites: that is what makes them see-through-everything, keeps the digits
 * sharp above the pixel pass, and keeps them out of the top-down inset.
 */
export class PoiOverlay {
  private readonly el: HTMLElement;
  private readonly markers = new Map<string, Marker>();
  private readonly pos = new THREE.Vector3();

  constructor(
    parent: HTMLElement,
    private readonly params: PoiParams,
  ) {
    ensureStyle();
    this.el = document.createElement('div');
    this.el.className = 'mode7-pois';
    parent.appendChild(this.el);
  }

  /** Call after the main pass, while the camera and root matrices are this frame's. */
  update(frame: PoiFrame): void {
    const seen = new Set<string>();
    const { rowSpacing } = frame.anchor.getParams();
    for (const poi of frame.points) {
      const centreX = frame.anchor.worldXAtRow(poi.row);
      if (centreX === null) continue;
      this.pos.set(centreX + poi.localX, poi.y, -poi.row * rowSpacing).applyMatrix4(frame.root);
      this.pos.applyMatrix4(frame.camera.matrixWorldInverse);
      // Behind the camera a projection would mirror the point back on screen.
      if (this.pos.z >= 0) continue;
      this.pos.applyMatrix4(frame.camera.projectionMatrix);
      if (Math.abs(this.pos.x) > 1 || Math.abs(this.pos.y) > 1) continue;

      seen.add(poi.id);
      const marker = this.markers.get(poi.id) ?? this.addMarker(poi.id);
      const x = (this.pos.x * 0.5 + 0.5) * frame.width;
      const y = (0.5 - this.pos.y * 0.5) * frame.height;
      marker.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const distance = poiDistanceM(poi, frame.playerRow, frame.playerX, rowSpacing);
      const stage = poiStage(distance, this.params);
      if (marker.el.dataset['stage'] !== stage) marker.el.dataset['stage'] = stage;
      const text = `${Math.round(distance)} m`;
      if (stage === 'distance' && text !== marker.text) {
        marker.text = text;
        marker.label.textContent = text;
      }
    }
    for (const [id, marker] of this.markers) {
      if (seen.has(id)) continue;
      marker.el.remove();
      this.markers.delete(id);
    }
  }

  destroy(): void {
    this.el.remove();
    this.markers.clear();
  }

  private addMarker(id: string): Marker {
    const el = document.createElement('div');
    el.className = 'mode7-poi';
    const label = document.createElement('span');
    el.append(document.createElement('i'), label);
    this.el.appendChild(el);
    const marker: Marker = { el, label, text: '' };
    this.markers.set(id, marker);
    return marker;
  }
}
