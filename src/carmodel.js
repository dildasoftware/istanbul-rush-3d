// Prosedürel 3D araç modelleri.
// Gövde: kesitlerden "loft" (süper-elips kesitler), çamurluklarda gerçek kemer boşlukları.
// Farlar, stoplar, plakalar, şeritler: gövde yüzeyine ışın atılarak (raycast) yapıştırılır.
import { liveReflect, cabinGlass } from './gfx.js';
import * as THREE from 'three';
import { GB, Batch, mtx } from './geom.js';
import { curve, lerp, clamp } from './util.js';
import * as T from './textures.js';
import { wrapShader } from './livery.js';
import { buildOpenings } from './carparts.js';
import { lampLit } from './atmos.js';
import { BIKE_DEFS, buildBike } from './bikes.js';

export const CAR_DEFS = [
  {
    id: 'gt', name: 'Boğaz GT', tag: 'Süper spor', desc: 'Alçak ve geniş. Yüksek hız, güçlü fren, virajda yapışır.',
    L: 4.55, Wd: 1.98, wheelR: 0.35, wheelW: 0.29, axF: 0.2, axR: 0.79,
    paints: ['#b3121b', '#eef0f2', '#0f2a5c', '#f2b705', '#1b1d22', '#11806a'],
    body: {
      top: [[0, 0.52], [0.03, 0.62], [0.08, 0.73], [0.17, 0.87], [0.23, 0.88], [0.3, 0.84], [0.4, 0.88], [0.62, 0.9], [0.75, 0.95], [0.86, 0.95], [0.95, 0.9], [1, 0.78]],
      width: [[0, 0.62], [0.02, 0.8], [0.06, 0.9], [0.16, 0.99], [0.22, 1], [0.36, 0.94], [0.55, 0.94], [0.74, 1], [0.84, 0.99], [0.94, 0.92], [1, 0.8]],
      bottom: 0.19, n: 3.2,
    },
    cabin: { a: 0.3, b: 0.87, ws: 0.25, rw: 0.36, roof: 1.25, wBot: 0.84, wTop: 0.58, n: 3.0 },
    head: { type: 'slim', xs: [0.52, 0.78], y: 0.69, h: 0.075 },
    tail: { type: 'bar', x: 0.86, y: 0.725, h: 0.06 },
    grille: { y: 0.33, w: 0.72, h: 0.14 }, plateY: 0.44, plateRY: 0.56,
    rim: 'spokes', rimColor: 0x2a2c30, caliper: 0xd62828, exhaust: 'quad',
    extras: ['spoiler', 'splitter', 'diffuser', 'drl'],
    stats: { maxSpeed: 76, accel: 11.5, grip: 9.5, brake: 18, steer: 0.5, mass: 1350, wb: 2.68, drift: 0.85 },
  },
  {
    id: 'taxi', name: 'Sarı Taksi', tag: 'İstanbul klasiği', desc: 'Şehrin ritmi. Dengeli, çevik ve dayanıklı. Taksi görevlerinin yıldızı.',
    L: 4.6, Wd: 1.82, wheelR: 0.32, wheelW: 0.24, axF: 0.19, axR: 0.78,
    paints: ['#f6c800', '#f5f5f5', '#2b2d42', '#8d99ae', '#9e2a2b', '#1d3557'],
    body: {
      top: [[0, 0.64], [0.03, 0.74], [0.08, 0.8], [0.2, 0.86], [0.3, 0.88], [0.36, 0.91], [0.7, 0.95], [0.8, 0.97], [0.9, 0.97], [0.97, 0.93], [1, 0.82]],
      width: [[0, 0.74], [0.03, 0.88], [0.1, 0.97], [0.2, 1], [0.8, 1], [0.92, 0.97], [0.98, 0.9], [1, 0.82]],
      bottom: 0.22, n: 4.2,
    },
    cabin: { a: 0.31, b: 0.79, ws: 0.17, rw: 0.15, roof: 1.47, wBot: 0.9, wTop: 0.7, n: 3.6, pillar: 0.56 },
    head: { type: 'rect', xs: [0.5, 0.8], y: 0.7, h: 0.13 },
    tail: { type: 'rect', xs: [0.55, 0.86], y: 0.82, h: 0.12 },
    grille: { y: 0.55, w: 0.7, h: 0.14 }, plateY: 0.42, plateRY: 0.58,
    rim: 'five', rimColor: 0xb9bec4, caliper: 0x333333, exhaust: 'single',
    extras: ['taxi', 'drl'],
    stats: { maxSpeed: 54, accel: 6.5, grip: 8, brake: 13, steer: 0.6, mass: 1300, wb: 2.68, drift: 0.7 },
  },
  {
    id: 'suv', name: 'Kartal SUV', tag: 'Arazi canavarı', desc: 'Ağır ve sağlam. Çarpışmalarda üstün, yağmurda ve karda güvenli.',
    L: 4.85, Wd: 2.0, wheelR: 0.41, wheelW: 0.3, axF: 0.19, axR: 0.8,
    paints: ['#1b1d22', '#e9ecef', '#3a5a40', '#6c757d', '#7f1d1d', '#355070'],
    body: {
      top: [[0, 0.86], [0.03, 0.97], [0.08, 1.05], [0.2, 1.11], [0.32, 1.13], [0.85, 1.16], [0.95, 1.14], [1, 1.0]],
      width: [[0, 0.8], [0.03, 0.92], [0.1, 0.99], [0.2, 1], [0.85, 1], [0.95, 0.97], [1, 0.88]],
      bottom: 0.34, n: 5,
    },
    cabin: { a: 0.32, b: 0.965, ws: 0.15, rw: 0.06, roof: 1.8, wBot: 0.92, wTop: 0.8, n: 4.4, pillar: 0.6 },
    head: { type: 'rect', xs: [0.52, 0.86], y: 0.96, h: 0.13 },
    tail: { type: 'vert', x: 0.86, y: 1.1, h: 0.3, w: 0.12 },
    grille: { y: 0.82, w: 0.92, h: 0.26 }, plateY: 0.6, plateRY: 0.75,
    rim: 'offroad', rimColor: 0x3d4045, caliper: 0x444444, exhaust: 'dual',
    extras: ['rails', 'cladding'],
    stats: { maxSpeed: 55, accel: 6.8, grip: 7.6, brake: 12.5, steer: 0.52, mass: 2100, wb: 2.9, drift: 0.55 },
  },
  {
    id: 'classic', name: 'Anadolu 74', tag: 'Nostalji', desc: "70'lerin İstanbul sokaklarından. Krom tamponlar, yuvarlak farlar, bol drift.",
    L: 4.3, Wd: 1.7, wheelR: 0.31, wheelW: 0.2, axF: 0.2, axR: 0.78,
    paints: ['#e9d8a6', '#94d2bd', '#ae2012', '#005f73', '#ee9b00', '#f8f9fa'],
    body: {
      top: [[0, 0.72], [0.02, 0.8], [0.06, 0.84], [0.3, 0.86], [0.34, 0.88], [0.72, 0.9], [0.94, 0.9], [0.98, 0.86], [1, 0.78]],
      width: [[0, 0.88], [0.02, 0.96], [0.06, 1], [0.94, 1], [0.98, 0.96], [1, 0.9]],
      bottom: 0.24, n: 6,
    },
    cabin: { a: 0.34, b: 0.76, ws: 0.13, rw: 0.11, roof: 1.4, wBot: 0.9, wTop: 0.78, n: 4.8, pillar: 0.55 },
    head: { type: 'round', xs: [0.62, 0.8], y: 0.7, r: 0.075 },
    tail: { type: 'rect', xs: [0.6, 0.88], y: 0.76, h: 0.1 },
    grille: { y: 0.7, w: 0.95, h: 0.16 }, plateY: 0.36, plateRY: 0.67,
    rim: 'classic', rimColor: 0xd9dde2, caliper: 0x444444, exhaust: 'single',
    extras: ['chrome'],
    stats: { maxSpeed: 46, accel: 5.2, grip: 6.4, brake: 10.5, steer: 0.62, mass: 1050, wb: 2.5, drift: 1.0 },
  },
  {
    id: 'hatch', name: 'Turbo Hatch', tag: 'Sıcak hatchback', desc: 'Hafif ve çevik. Dar sokaklarda bıçak gibi, drift için ideal.',
    L: 4.1, Wd: 1.82, wheelR: 0.32, wheelW: 0.25, axF: 0.17, axR: 0.82,
    paints: ['#1f6feb', '#e63946', '#f1faee', '#ffb703', '#2b2d42', '#8338ec'],
    body: {
      top: [[0, 0.62], [0.03, 0.72], [0.08, 0.8], [0.2, 0.86], [0.3, 0.9], [0.36, 0.93], [0.9, 0.98], [0.96, 0.97], [1, 0.9]],
      width: [[0, 0.72], [0.03, 0.88], [0.1, 0.98], [0.18, 1], [0.82, 1], [0.94, 0.97], [1, 0.88]],
      bottom: 0.2, n: 4,
    },
    cabin: { a: 0.33, b: 0.975, ws: 0.21, rw: 0.07, roof: 1.44, wBot: 0.9, wTop: 0.7, n: 3.6, roofBlack: true },
    head: { type: 'rect', xs: [0.48, 0.82], y: 0.72, h: 0.11 },
    tail: { type: 'vert', x: 0.77, y: 0.79, h: 0.17, w: 0.17 },
    grille: { y: 0.38, w: 1.0, h: 0.2 }, plateY: 0.52, plateRY: 0.62,
    rim: 'spokes', rimColor: 0x1d1f22, caliper: 0x1f6feb, exhaust: 'dual',
    extras: ['roofSpoiler', 'drl'],
    stats: { maxSpeed: 63, accel: 8.6, grip: 8.8, brake: 15, steer: 0.64, mass: 1150, wb: 2.55, drift: 0.95 },
  },
  {
    id: 'ev', noGear: true, name: 'Rüzgar EV', tag: 'Elektrikli', desc: 'Sessiz ama ani. Elektrik motoru ilk metreden tam tork verir. Kariyerde Üsküdar kulübünü yen.',
    L: 4.6, Wd: 1.92, wheelR: 0.35, wheelW: 0.26, axF: 0.18, axR: 0.8, unlock: 'uskudar',
    paints: ['#e8eef2', '#2a9d8f', '#0b3d91', '#ff6b35', '#1b1d22', '#c0c7cf'],
    body: {
      top: [[0, 0.6], [0.03, 0.72], [0.08, 0.8], [0.2, 0.87], [0.3, 0.9], [0.4, 0.93], [0.75, 0.96], [0.9, 0.95], [0.97, 0.9], [1, 0.8]],
      width: [[0, 0.7], [0.03, 0.88], [0.1, 0.98], [0.2, 1], [0.8, 1], [0.93, 0.96], [1, 0.86]],
      bottom: 0.24, n: 3.6,
    },
    cabin: { a: 0.3, b: 0.93, ws: 0.24, rw: 0.22, roof: 1.5, wBot: 0.9, wTop: 0.66, n: 3.4, roofBlack: true },
    head: { type: 'slim', xs: [0.45, 0.82], y: 0.74, h: 0.05 },
    tail: { type: 'bar', x: 0.84, y: 0.765, h: 0.05 },
    grille: { y: 0.42, w: 0.5, h: 0.06 }, plateY: 0.48, plateRY: 0.62,
    rim: 'spokes', rimColor: 0x2b2e33, caliper: 0x2a9d8f, exhaust: 'none',
    extras: ['drl'],
    stats: { maxSpeed: 66, accel: 10.5, grip: 9.0, brake: 16, steer: 0.58, mass: 1750, wb: 2.8, drift: 0.7 },
  },
  {
    id: 'dolmus', name: 'Sarı Dolmuş', tag: 'Efsane', desc: 'İstanbul’un efsane sarı dolmuşu. Ağır, uzun ama bir o kadar eğlenceli. Kariyerde Beşiktaş kulübünü yen.',
    L: 5.4, Wd: 2.0, wheelR: 0.36, wheelW: 0.26, axF: 0.15, axR: 0.82, unlock: 'besiktas', doorR: 0.42,
    paints: ['#f5c400', '#f4f4f0', '#2b6e4f', '#1d3557', '#c8102e', '#f5c400'],
    body: {
      top: [[0, 0.74], [0.03, 0.86], [0.08, 0.98], [0.13, 1.06], [0.2, 1.08], [0.9, 1.1], [0.97, 1.08], [1, 1.0]],
      width: [[0, 0.84], [0.03, 0.94], [0.1, 1], [0.92, 1], [0.98, 0.97], [1, 0.92]],
      bottom: 0.3, n: 5.5,
    },
    cabin: { a: 0.12, b: 0.985, ws: 0.12, rw: 0.03, roof: 2.25, wBot: 0.96, wTop: 0.9, n: 5.5, pillar: 0.6 },
    head: { type: 'rect', xs: [0.55, 0.85], y: 0.8, h: 0.12 },
    tail: { type: 'vert', x: 0.88, y: 1.0, h: 0.32, w: 0.1 },
    grille: { y: 0.62, w: 0.8, h: 0.18 }, plateY: 0.45, plateRY: 0.6,
    rim: 'five', rimColor: 0xc4c8cc, caliper: 0x333333, exhaust: 'single',
    extras: ['dolmus'],
    stats: { maxSpeed: 47, accel: 5.8, grip: 7.0, brake: 11.5, steer: 0.52, mass: 2300, wb: 3.2, drift: 0.6 },
  },
  {
    id: 'v12', name: 'Sultan V12', tag: 'Hiper otomobil', desc: 'Boğaz’ın en hızlısı. 12 silindir, karbon gövde. Kariyerde Fatih kulübünü yen.',
    L: 4.75, Wd: 2.06, wheelR: 0.36, wheelW: 0.31, axF: 0.19, axR: 0.8, unlock: 'fatih',
    paints: ['#0d0d0f', '#d4a017', '#7a0019', '#e5e5e5', '#123c69', '#ff5f00'],
    body: {
      top: [[0, 0.46], [0.03, 0.56], [0.1, 0.68], [0.18, 0.8], [0.25, 0.82], [0.35, 0.78], [0.5, 0.8], [0.7, 0.88], [0.86, 0.9], [0.95, 0.86], [1, 0.74]],
      width: [[0, 0.6], [0.02, 0.8], [0.07, 0.92], [0.16, 1], [0.24, 1], [0.38, 0.9], [0.55, 0.92], [0.74, 1], [0.86, 0.99], [0.95, 0.92], [1, 0.8]],
      bottom: 0.17, n: 3.0,
    },
    cabin: { a: 0.32, b: 0.82, ws: 0.24, rw: 0.28, roof: 1.13, wBot: 0.8, wTop: 0.55, n: 2.8 },
    head: { type: 'slim', xs: [0.55, 0.82], y: 0.62, h: 0.06 },
    tail: { type: 'bar', x: 0.88, y: 0.675, h: 0.05 },
    grille: { y: 0.3, w: 0.8, h: 0.16 }, plateY: 0.4, plateRY: 0.52,
    rim: 'spokes', rimColor: 0xd4a017, caliper: 0xd4a017, exhaust: 'quad',
    extras: ['spoiler', 'splitter', 'diffuser', 'drl'],
    stats: { maxSpeed: 86, accel: 13.5, grip: 10.6, brake: 20, steer: 0.48, mass: 1400, wb: 2.76, drift: 0.8 },
  },
];

for (const b of BIKE_DEFS) CAR_DEFS.push({ ...b, axF: 0.16, axR: 0.84 });
// Sonradan eklenen arabalar (listenin sonunda: kayıtlı araç sırası bozulmasın). Tasarımlar özgündür.
CAR_DEFS.push(
  {
    id: 'tosbaga', name: 'Tosbağa 63', tag: 'Yuvarlak klasik', desc: 'Yumurta gibi yuvarlak, güler yüzlü. Yavaş ama herkes dönüp bakar.',
    L: 3.95, Wd: 1.62, wheelR: 0.32, wheelW: 0.17, axF: 0.185, axR: 0.79, doorR: 0.6,
    paints: ['#7fb3a6', '#c8452f', '#f0e2bd', '#5f88b8', '#e7a92f', '#33383f'],
    body: {
      top: [[0, 0.5], [0.03, 0.6], [0.08, 0.7], [0.15, 0.79], [0.24, 0.855], [0.34, 0.885], [0.6, 0.9], [0.76, 0.905], [0.86, 0.88], [0.94, 0.79], [1, 0.6]],
      width: [[0, 0.6], [0.04, 0.74], [0.12, 0.84], [0.25, 0.9], [0.45, 0.93], [0.65, 0.92], [0.82, 0.83], [0.94, 0.66], [1, 0.48]],
      bottom: 0.25, n: 2.7,
    },
    cabin: { a: 0.34, b: 0.795, ws: 0.13, rw: 0.19, roof: 1.43, wBot: 0.9, wTop: 0.7, n: 3.2 },
    head: { type: 'pod', xs: [0.59], y: 0.67, r: 0.098 }, tail: { type: 'pod', xs: [0.6], y: 0.6, r: 0.062 },
    grille: { y: 0.555, w: 0.52, h: 0.13 }, plateY: 0.33, plateRY: 0.485,
    rim: 'classic', rimColor: 0xe4e6e8, caliper: 0x444444, exhaust: 'twin', twoTone: '#f2ead6',
    extras: ['fenders', 'chromeBumper', 'chromeGrille', 'rack'],
    stats: { maxSpeed: 41, accel: 4.6, grip: 6.6, brake: 10, steer: 0.62, mass: 860, wb: 2.4, drift: 0.8 },
  },
  {
    id: 'bozkir', name: 'Bozkır 1.6', tag: 'Köşeli yerli sedan', desc: '90’ların mahalle efsanesi. Köşeli hatlar, siyah tamponlar, arkadan itiş.',
    L: 4.22, Wd: 1.66, wheelR: 0.3, wheelW: 0.2, axF: 0.175, axR: 0.785,
    paints: ['#e8e9ea', '#8f1d22', '#1f3a63', '#c9b98f', '#2f3236', '#5f7f73'],
    body: {
      top: [[0, 0.76], [0.012, 0.81], [0.05, 0.835], [0.3, 0.885], [0.35, 0.895], [0.76, 0.925], [0.965, 0.925], [0.99, 0.9], [1, 0.84]],
      width: [[0, 0.95], [0.012, 0.98], [0.05, 1], [0.95, 1], [0.988, 0.985], [1, 0.95]],
      bottom: 0.24, n: 9,
    },
    cabin: { a: 0.34, b: 0.775, ws: 0.135, rw: 0.1, roof: 1.41, wBot: 0.91, wTop: 0.79, n: 8, pillar: 0.555 },
    head: { type: 'rect', xs: [0.46, 0.76], y: 0.7, h: 0.135 }, tail: { type: 'rect', xs: [0.44, 0.77], y: 0.73, h: 0.15 },
    grille: { y: 0.7, w: 0.86, h: 0.12 }, plateY: 0.46, plateRY: 0.74,
    rim: 'steel', rimColor: 0xc2c6ca, caliper: 0x444444, exhaust: 'single',
    extras: ['blackBumper', 'sideTrim', 'cornerLamp'],
    stats: { maxSpeed: 48, accel: 5.8, grip: 6.9, brake: 11, steer: 0.62, mass: 1020, wb: 2.42, drift: 1.0 },
  },
  {
    id: 'pasa', name: 'Paşa L', tag: 'Lüks sedan', desc: 'Uzun, sessiz ve ağırbaşlı. Krom ızgara, geniş jantlar, makam arabası konforu.',
    L: 5.15, Wd: 1.94, wheelR: 0.365, wheelW: 0.27, axF: 0.175, axR: 0.8,
    paints: ['#0e1013', '#c9ccd0', '#16233f', '#5a1420', '#f1f2f3', '#3b4a44'],
    body: {
      top: [[0, 0.66], [0.02, 0.76], [0.06, 0.83], [0.16, 0.9], [0.3, 0.945], [0.36, 0.955], [0.7, 0.99], [0.84, 1.0], [0.95, 0.985], [0.985, 0.94], [1, 0.86]],
      width: [[0, 0.8], [0.02, 0.9], [0.06, 0.965], [0.14, 1], [0.86, 1], [0.95, 0.965], [0.985, 0.92], [1, 0.84]],
      bottom: 0.21, n: 5.6,
    },
    cabin: { a: 0.325, b: 0.87, ws: 0.175, rw: 0.215, roof: 1.47, wBot: 0.9, wTop: 0.71, n: 4.4, pillar: 0.555 },
    head: { type: 'rect', xs: [0.53, 0.86], y: 0.725, h: 0.1 }, tail: { type: 'bar', x: 0.84, y: 0.86, h: 0.055 },
    grille: { y: 0.56, w: 0.74, h: 0.25, bars: 'v' }, plateY: 0.34, plateRY: 0.62,
    rim: 'turbine', rimColor: 0xc9ced4, caliper: 0x2b2d31, exhaust: 'dual',
    extras: ['drl', 'chromeLine', 'chromeGrille'],
    stats: { maxSpeed: 70, accel: 9.2, grip: 8.6, brake: 15, steer: 0.52, mass: 1950, wb: 3.1, drift: 0.62 },
  },
);

// ---------------- malzemeler ----------------
const shared = {};
function sharedMats() {
  if (shared.tire) return shared;
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.88, side: THREE.DoubleSide });
  shared.black = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.45, metalness: 0.3 });
  shared.plastic = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.8 });
  shared.chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 1 });
  shared.disc = new THREE.MeshStandardMaterial({ color: 0x7d7f82, roughness: 0.4, metalness: 0.85 });
  shared.well = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
  shared.housing = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.2, metalness: 0.6 });
  shared.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3dc, emissiveIntensity: 0.9, roughness: 0.15 });
  shared.tail = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1208, emissiveIntensity: 0.7, roughness: 0.2 });
  { const hm = T.makeLampMaps('head'), tm = T.makeLampMaps('tail');
    shared.headC = new THREE.MeshPhysicalMaterial({ color: 0xffffff, ...hm, emissive: 0xfff3dc, emissiveIntensity: 0.9, roughness: 0.22, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
    shared.tailC = new THREE.MeshPhysicalMaterial({ color: 0xffffff, ...tm, emissive: 0xff1c10, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 });
    shared.reflector = new THREE.MeshStandardMaterial({ color: 0x8c0d0f, roughness: 0.25, emissive: 0x500505, emissiveIntensity: 0.4 }); }
  shared.drl = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 1.2, roughness: 0.2 });
  shared.policeBlue = new THREE.MeshStandardMaterial({ color: 0x1d4fb8, roughness: 0.35, metalness: 0.2 });
  shared.checker = new THREE.MeshStandardMaterial({ map: T.makeChecker(), roughness: 0.4 });
  shared.plate = new THREE.MeshStandardMaterial({ map: T.makePlate('34 IST 34'), roughness: 0.6, color: 0xc8c8c8 });
  const sign = T.makeTaxiSign();
  shared.taxiSign = new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.5, roughness: 0.4 });
  const dsign = T.makeTaxiSign('DOLMUŞ');
  shared.dolmusSign = new THREE.MeshStandardMaterial({ map: dsign, emissive: 0xffffff, emissiveMap: dsign, emissiveIntensity: 0.5, roughness: 0.4 });
  shared.taxiBody = new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffc400, emissiveIntensity: 0.3, roughness: 0.4 });
  shared.glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.2, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.0 });
  liveReflect(shared.glass, { base: 0.5, coat: 1.1 }); cabinGlass(shared.glass);
  shared.wing = new THREE.MeshPhysicalMaterial({ map: carbonTex(), color: 0xffffff, roughness: 0.42, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.12, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  for (const k of ['wing', 'tire', 'black', 'plastic', 'chrome', 'plate', 'checker', 'policeBlue']) lampLit(shared[k], { k: 0.8 });
  return shared;
}
// Metalik boya pulu: nesne uzayında sabit, bakış açısına göre parlayan küçük benekler (UV gerektirmez)
function addFlake(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakeP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlakeP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakeP;\nfloat flakeHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 cell = floor(vFlakeP * 160.0);
          float h = flakeHash(cell);
          float tw = flakeHash(cell + 7.31);
          vec3 vd = normalize(vViewPosition);
          float facing = pow(max(dot(normal, vd), 0.0), 3.0);
          float near = smoothstep(14.0, 4.0, length(vViewPosition));
          float glint = step(0.94, h) * smoothstep(0.7, 1.0, fract(tw + dot(vd, vec3(2.3, 1.7, 3.1)) * 0.6)) * near;
          totalEmissiveRadiance += diffuseColor.rgb * glint * facing * 0.16 + vec3(glint * facing * 0.03);
        }`);
  };
  m.customProgramCacheKey = () => 'paintFlake2';
  return m;
}
export function paintMaterial(hex) {
  const m = lampLit(wrapShader(addFlake(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), metalness: 0.55, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.0 }))), { k: 0.9 });
  return liveReflect(m);
}
export function carMaterials() { return sharedMats(); }

// ---------------- loft ----------------
function se(phi, n) {
  const c = Math.cos(phi), s = Math.sin(phi);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
}

// Kesit fonksiyonu f(t) -> {z, ring:[[x,y],...]} ; uçlar yuvarlatılmış kapaklarla kapanır
function loft(stations, M, ringAt, endRound = 0.06) {
  const gb = new GB();
  const rings = [];
  const addRing = (z, pts, center) => rings.push({ z, pts, center });
  // Ön yuvarlama halkaları
  const first = ringAt(stations[0]), last = ringAt(stations[stations.length - 1]);
  const shrink = (r, k) => r.pts.map(([x, y]) => [r.center[0] + (x - r.center[0]) * k, r.center[1] + (y - r.center[1]) * k]);
  for (let k = 3; k >= 1; k--) {
    const a = (k / 4) * (Math.PI / 2);
    addRing(first.z + Math.sin(a) * endRound, shrink(first, Math.cos(a)), first.center);
  }
  for (const t of stations) { const r = ringAt(t); addRing(r.z, r.pts, r.center); }
  for (let k = 1; k <= 3; k++) {
    const a = (k / 4) * (Math.PI / 2);
    addRing(last.z - Math.sin(a) * endRound, shrink(last, Math.cos(a)), last.center);
  }
  const idx = rings.map((r) => r.pts.map(([x, y]) => gb.v(x, y, r.z, 0, 0, 0, 0, 0)));
  for (let k = 1; k < rings.length; k++) {
    const r = rings[k];
    for (let j = 0; j < M; j++) {
      const j2 = (j + 1) % M;
      const [x, y] = r.pts[j];
      gb.quad(idx[k - 1][j], idx[k - 1][j2], idx[k][j2], idx[k][j], x - r.center[0], y - r.center[1], 0);
    }
  }
  // kapaklar
  const fc = gb.v(rings[0].center[0], rings[0].center[1], rings[0].z + 0.002, 0, 0, 1, 0, 0);
  const lr = rings[rings.length - 1];
  const lc = gb.v(lr.center[0], lr.center[1], lr.z - 0.002, 0, 0, -1, 0, 0);
  for (let j = 0; j < M; j++) {
    const j2 = (j + 1) % M;
    gb.tri(fc, idx[0][j], idx[0][j2], 0, 0, 1);
    gb.tri(lc, idx[rings.length - 1][j], idx[rings.length - 1][j2], 0, 0, -1);
  }
  return { gb, rings, idx };
}

// ---------------- araç kurucu ----------------
// opts: { detail: 'high'|'low', paint: '#hex' }
// Karbon fiber dokusu
function carbonTex() {
  if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = (x + y) % 4 < 2, q = g.createLinearGradient(x * 8, y * 8, x * 8 + (o ? 8 : 0), y * 8 + (o ? 0 : 8)); q.addColorStop(0, '#17181a'); q.addColorStop(0.5, '#2e3033'); q.addColorStop(1, '#141517'); g.fillStyle = q; g.fillRect(x * 8, y * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export function buildCar(def, opts = {}) {
  const S = sharedMats();
  if (def.bike) return buildBike(def, { ...opts, rider: opts.openings ? false : opts.rider }, S, paintMaterial);
  const high = opts.detail !== 'low';
  const M = high ? 60 : 24;
  const paintHex = opts.paint || def.paints[0];
  const paint = opts.paintMat || paintMaterial(paintHex);
  const L = def.L, HW = def.Wd / 2, R = def.wheelR;
  const zOf = (t) => L / 2 - t * L;
  const zF = zOf(def.axF), zRr = zOf(def.axR);
  const archR = R + 0.045;
  const B = def.body;
  const halfW = (t) => HW * curve(B.width, t);
  const topY = (t) => curve(B.top, t);
  const botY = (t) => {
    const z = zOf(t);
    let b = B.bottom + Math.max(0, 0.08 - Math.min(t, 1 - t)) * 1.2;
    for (const zw of [zF, zRr]) {
      const dz = z - zw;
      if (Math.abs(dz) < archR) b = Math.max(b, R + Math.sqrt(archR * archR - dz * dz));
    }
    return Math.min(b, topY(t) - 0.08);
  };
  // İstasyonlar: tekdüze + kemer kenarlarında yoğun
  const st = new Set();
  const NS = high ? 70 : 26;
  for (let i = 0; i <= NS; i++) st.add(+(i / NS).toFixed(5));
  for (const zw of [zF, zRr]) {
    const steps = high ? 22 : 8;
    for (let i = 0; i <= steps; i++) {
      const z = zw - archR - 0.01 + (i / steps) * (archR * 2 + 0.02);
      st.add(+((L / 2 - z) / L).toFixed(5));
      if (i === 0 || i === steps) { st.add(+((L / 2 - z - 0.012) / L).toFixed(5)); st.add(+((L / 2 - z + 0.012) / L).toFixed(5)); }
    }
  }
  const stations = [...st].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);

  // Yan yüzey: altta içe toplanan marşpiyel, omuz kırığı, kapı boyunca hafif içbükeylik, çamurluklarda dışa bombe
  const ss = (a, b, x) => { const q = clamp((x - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
  const soft = B.n < 3 ? 0.4 : 1;
  const sideK = (k, z) => {
    let f = 1 - 0.07 * (1 - ss(0, 0.34, k)) - soft * 0.034 * ss(0.7, 0.96, k) - soft * 0.012 * Math.exp(-(((k - 0.54) / 0.11) ** 2));
    for (const zw of [zF, zRr]) f += 0.024 * Math.exp(-(((z - zw) / (R * 1.25)) ** 2)) * ss(0.12, 0.4, k) * (1 - ss(0.72, 1, k));
    return f;
  };
  const bodyRing = (t) => {
    const hw = halfW(t), yt = topY(t), yb = botY(t);
    const mid = (yt + yb) / 2, hh = (yt - yb) / 2, z = zOf(t);
    const pts = [];
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      const [cx, cy] = se(a, Math.sin(a) > 0 ? B.n * 1.3 : B.n);
      // alt kısım daha düz (taban)
      const yy = cy < 0 ? -Math.pow(-cy, 0.7) : cy, y = mid + yy * hh;
      pts.push([cx * hw * sideK((y - B.bottom) / (yt - B.bottom), z), y]);
    }
    return { z: zOf(t), pts, center: [0, mid] };
  };
  const body = loft(stations, M, bodyRing, high ? 0.07 : 0.05);
  const bodyGeo = body.gb.build(false); bodyGeo.computeVertexNormals();

  // Kabin (cam + tavan)
  const C = def.cabin;
  const cabStations = [];
  const NC = high ? 48 : 16;
  for (let i = 0; i <= NC; i++) cabStations.push(C.a + (C.b - C.a) * (i / NC));
  const cabTop = (t) => {
    const base = topY(t) - 0.03;
    const u = (t - C.a);
    const span = C.b - C.a;
    let y;
    if (u < C.ws) y = base + (C.roof - base) * Math.sin((u / C.ws) * Math.PI / 2);
    else if (u > span - C.rw) { const v = (u - (span - C.rw)) / C.rw; y = C.roof - (C.roof - base) * (1 - Math.cos(v * Math.PI / 2)); }
    else { const m = (u - C.ws) / Math.max(0.001, span - C.ws - C.rw); y = C.roof - 0.025 * Math.pow(2 * m - 1, 2); }
    return Math.max(base + 0.001, y);
  };
  const cabColors = [];
  const roofFlags = [];
  const cabRing = (t) => {
    const yb = topY(t) - 0.04, yt = cabTop(t);
    const wB = halfW(t) * C.wBot, wT = halfW(t) * C.wTop;
    const pts = [];
    for (let j = 0; j < M; j++) {
      const [cx, cy] = se((j / M) * Math.PI * 2, C.n);
      const k = (cy + 1) / 2;
      pts.push([cx * lerp(wB, wT, k), yb + k * (yt - yb)]);
    }
    return { z: zOf(t), pts, center: [0, (yb + yt) / 2], t };
  };
  const cab = loft(cabStations, M, cabRing, 0.01);
  const cabGeo = cab.gb.build(true); cabGeo.computeVertexNormals();
  // Renkler: tavan = boya, cam = koyu, B direği
  {
    const col = cabGeo.attributes.color, pos = cabGeo.attributes.position;
    const roofT0 = C.a + C.ws * 0.75, roofT1 = C.b - C.rw * 0.55;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i), y = pos.getY(i);
      const t = (L / 2 - z) / L;
      const yt = cabTop(clamp(t, C.a, C.b)), yb = topY(clamp(t, 0, 1)) - 0.04;
      const k = (y - yb) / Math.max(0.001, yt - yb);
      const isRoof = k > 0.8 && t > roofT0 && t < roofT1;
      const isPillar = C.pillar && Math.abs(t - C.pillar) < 0.012 && k < 0.85;
      // A ve C direkleri: ön/arka cam rampasında köşe bölgesi
      const wAt = lerp(halfW(clamp(t, 0, 1)) * C.wBot, halfW(clamp(t, 0, 1)) * C.wTop, clamp(k, 0, 1));
      const cx = Math.abs(pos.getX(i)) / Math.max(0.01, wAt);
      const ramp = t < C.a + C.ws * 0.95 || t > C.b - C.rw * 0.95;
      const isAPillar = ramp && cx > 0.6 && cx < 0.97 && k > 0.3 && k < 0.97;
      const isSeal = k < 0.1 && yt - yb > 0.2;
      roofFlags.push(isRoof || isAPillar ? 1 : isPillar || isSeal ? 2 : 0);
    }
  }
  { // cam arkası iç mekân ölçüleri (gfx.js, cabinGlass)
    const n = cabGeo.attributes.position.count, A = new Float32Array(n * 4), Bq = new Float32Array(n * 4), Cq = new Float32Array(n * 2), tm = C.a + C.ws, ez = zOf(tm) - 0.42, wc = halfW(clamp((L / 2 - ez) / L, 0, 1)) * (C.wBot + C.wTop) / 2;
    const fl = B.bottom + 0.1, sy = fl + (C.roof > 1.7 ? 0.36 : C.roof > 1.35 ? 0.24 : 0.14), zr = zOf(C.b), rear = (C.pillar || def.id === 'hatch' || def.id === 'ev') && ez - 0.9 > zr + 0.2 ? ez - 0.92 : 99;
    for (let i = 0; i < n; i++) { A.set([ez, sy, Math.min(0.42, wc * 0.5), C.roof], i * 4); Bq.set([zOf(C.a), zr, wc, topY(tm) - 0.02], i * 4); Cq.set([rear, roofFlags[i] === 0 ? 1 : 0], i * 2); }
    cabGeo.setAttribute('cabA', new THREE.BufferAttribute(A, 4)); cabGeo.setAttribute('cabB', new THREE.BufferAttribute(Bq, 4)); cabGeo.setAttribute('cabC', new THREE.BufferAttribute(Cq, 2));
  }
  let tintLevel = opts.tint ?? 1;
  let cabParts = [{ mesh: { geometry: cabGeo }, flags: roofFlags }], open = null;
  const setCabColors = (hex) => {
    const c = new THREE.Color(hex);
    const roofC = def.twoTone ? new THREE.Color(def.twoTone) : C.roofBlack ? new THREE.Color(0x0e0f11) : c;
    const glass = new THREE.Color([0x1c262e, 0x07090b, 0x020203][tintLevel]);
    const seal = new THREE.Color(0x0a0a0a);
    for (const { mesh, flags } of cabParts) {
      const col = mesh.geometry.attributes.color;
      for (let i = 0; i < col.count; i++) {
        const f = flags[i];
        const cc = f === 1 ? roofC : f === 2 ? seal : glass;
        col.setXYZ(i, cc.r, cc.g, cc.b);
      }
      col.needsUpdate = true;
    }
  };
  setCabColors(paintHex);

  const group = new THREE.Group();
  const visual = new THREE.Group(); // gövde (yalpalama için ayrı)
  group.add(visual);
  const bodyMesh = new THREE.Mesh(bodyGeo, paint);
  const cabMesh = new THREE.Mesh(cabGeo, S.glass);
  bodyMesh.castShadow = cabMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  visual.add(bodyMesh, cabMesh);

  // ---- yüzey ışın atma ----
  const rayMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const rayBody = new THREE.Mesh(bodyGeo, rayMat);
  const rayCab = new THREE.Mesh(cabGeo, rayMat);
  rayBody.updateMatrixWorld(); rayCab.updateMatrixWorld();
  // Eksene paralel ışınlar için hızlı arama: üçgenler izdüşüm ızgarasına dağıtılır (araç başına yüzlerce ışın atılıyor)
  const grids = new Map();
  const gridOf = (target, ax) => {
    const key = target.uuid + ax + target.children.length; let G0 = grids.get(key); if (G0) return G0;
    const T0 = []; // her üçgen 9 sayı
    for (const m of [target, ...target.children]) { const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count; for (let k = 0; k < n; k++) { const q = I ? I.getX(k) : k; T0.push(P.getX(q), P.getY(q), P.getZ(q)); } }
    const [u, v] = ax === 0 ? [2, 1] : ax === 1 ? [0, 2] : [0, 1], C0 = 0.08, m = new Map();
    for (let k = 0; k < T0.length; k += 9) {
      const u0 = Math.floor(Math.min(T0[k + u], T0[k + 3 + u], T0[k + 6 + u]) / C0), u1 = Math.floor(Math.max(T0[k + u], T0[k + 3 + u], T0[k + 6 + u]) / C0), v0 = Math.floor(Math.min(T0[k + v], T0[k + 3 + v], T0[k + 6 + v]) / C0), v1 = Math.floor(Math.max(T0[k + v], T0[k + 3 + v], T0[k + 6 + v]) / C0);
      for (let a = u0; a <= u1; a++) for (let b = v0; b <= v1; b++) { const c = a * 4096 + b, l = m.get(c); if (l) l.push(k); else m.set(c, [k]); }
    }
    G0 = { T0, m, u, v, C0 }; grids.set(key, G0); return G0;
  };
  const hit = (ox, oy, oz, dx, dy, dz, target = rayBody) => {
    const o = [ox, oy, oz], ax = dx ? 0 : dy ? 1 : 2, sg = Math.sign(dx + dy + dz), { T0, m, u, v, C0 } = gridOf(target, ax);
    const l = m.get(Math.floor(o[u] / C0) * 4096 + Math.floor(o[v] / C0)); if (!l) return null;
    let best = Infinity, bk = -1;
    for (const k of l) {
      const ax0 = T0[k + u], ay0 = T0[k + v], bx = T0[k + 3 + u] - ax0, by = T0[k + 3 + v] - ay0, cx = T0[k + 6 + u] - ax0, cy = T0[k + 6 + v] - ay0, det = bx * cy - by * cx; if (Math.abs(det) < 1e-12) continue;
      const px = o[u] - ax0, py = o[v] - ay0, s1 = (px * cy - py * cx) / det, s2 = (bx * py - by * px) / det; if (s1 < -1e-6 || s2 < -1e-6 || s1 + s2 > 1 + 1e-6) continue;
      const w = T0[k + ax] + s1 * (T0[k + 3 + ax] - T0[k + ax]) + s2 * (T0[k + 6 + ax] - T0[k + ax]), d = (w - o[ax]) * sg; if (d > 0 && d < best) { best = d; bk = k; }
    }
    if (bk < 0) return null;
    const A = new THREE.Vector3(T0[bk], T0[bk + 1], T0[bk + 2]), e1 = new THREE.Vector3(T0[bk + 3], T0[bk + 4], T0[bk + 5]).sub(A), n = e1.cross(new THREE.Vector3(T0[bk + 6], T0[bk + 7], T0[bk + 8]).sub(A)).normalize();
    if (n.x * dx + n.y * dy + n.z * dz > 0) n.negate();
    o[ax] += best * sg;
    return { p: new THREE.Vector3(...o), n };
  };
  const decal = new Batch();
  // Izgara şeklinde yüzey şeridi: dir 'front' | 'rear' | 'left' | 'right'
  function strip(mat, dir, us, vs, off = 0.006, uvU = null) {
    if (!high && (dir === 'front' || dir === 'rear')) { // düşük ayrıntılı gövdede de lamba ve ızgara yüzeye tam otursun
      const den = (l, n) => { if (l.length >= n) return l; const o = []; for (let i = 0; i < n; i++) { const q = i / (n - 1) * (l.length - 1), k = Math.min(l.length - 2, Math.floor(q)); o.push(l[k] + (l[k + 1] - l[k]) * (q - k)); } return o; };
      us = den(us, Math.max(4, Math.min(16, Math.ceil(Math.abs(us[us.length - 1] - us[0]) / 0.09) + 1))); if (typeof vs !== 'function') vs = den(vs, 4); off += 0.008;
    }
    const gb = new GB();
    const grid = [];
    for (const u of us) {
      const col = [];
      for (const v of (typeof vs === 'function' ? vs(u) : vs)) {
        let h;
        if (dir === 'front') h = hit(u, v, 6, 0, 0, -1);
        else if (dir === 'rear') h = hit(u, v, -6, 0, 0, 1);
        else if (dir === 'left') h = hit(6, v, u, -1, 0, 0);
        else h = hit(-6, v, u, 1, 0, 0);
        col.push(h);
      }
      grid.push(col);
    }
    const ids = grid.map((col, i) => col.map((h, j) => h ? gb.v(h.p.x + h.n.x * off, h.p.y + h.n.y * off, h.p.z + h.n.z * off, h.n.x, h.n.y, h.n.z, uvU ? uvU(us[i]) : i / (us.length - 1), j / Math.max(1, col.length - 1)) : -1));
    const nv = typeof vs === 'function' ? vs(us[0]).length : vs.length;
    for (let i = 1; i < us.length; i++) for (let j = 1; j < nv; j++) {
      const a = ids[i - 1][j - 1], b = ids[i][j - 1], c = ids[i][j], d = ids[i - 1][j];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      const h = grid[i][j];
      gb.quad(a, b, c, d, h.n.x, h.n.y, h.n.z);
    }
    if (gb.empty) return null;
    const m = new THREE.Mesh(gb.build(false), mat); m.userData.strip = dir;
    visual.add(m);
    return m;
  }
  const lin = (a, b, n) => [...Array(n)].map((_, i) => a + (b - a) * (i / (n - 1)));
  // Eğri boyunca süpürülen profil (tampon, çamurluk, çıta): pts [{p, n}], prof [[dışa, yukarı]]
  const sweep = (pts, prof, mat, vertical = true, taper = 2) => {
    const gb = new GB(), rows = [], up = new THREE.Vector3(0, 1, 0), tg = new THREE.Vector3(), b2 = new THREE.Vector3();
    pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)].p, c = pts[Math.min(pts.length - 1, i + 1)].p; tg.subVectors(c, a).normalize(); if (vertical) b2.copy(up); else b2.crossVectors(tg, q.n).normalize(); const e = Math.min(1, Math.min(i, pts.length - 1 - i) / taper + (taper > 2 ? 0.02 : 0.25)); rows.push(prof.map(([o, u]) => gb.v(q.p.x + (q.n.x * o + b2.x * u) * e, q.p.y + (q.n.y * o + b2.y * u) * e, q.p.z + (q.n.z * o + b2.z * u) * e, 0, 0, 0, 0, 0))); });
    for (let i = 1; i < rows.length; i++) for (let j = 0; j < prof.length; j++) { const k = (j + 1) % prof.length, q = pts[i], mo = (prof[j][0] + prof[k][0]) / 2, mu = (prof[j][1] + prof[k][1]) / 2; const co = prof.reduce((s2, v) => s2 + v[0], 0) / prof.length; tg.subVectors(pts[i].p, pts[i - 1].p).normalize(); if (vertical) b2.copy(up); else b2.crossVectors(tg, q.n).normalize(); gb.quad(rows[i - 1][j], rows[i][j], rows[i][k], rows[i - 1][k], q.n.x * (mo - co) + b2.x * mu, q.n.y * (mo - co) + b2.y * mu, q.n.z * (mo - co) + b2.z * mu); }
    const g = gb.build(false); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); visual.add(m); return m;
  };
  const wrap = (front, y, back) => { // ön ya da arka yüzü köşelerden dolanan yatay eğri
    const o = [], n = high ? 14 : 6, zs = front ? L / 2 - back : -L / 2 + back, W0 = HW * 0.9;
    const flat = (h) => { h.n.y = 0; h.n.normalize(); return h; };
    for (let k = 0; k <= 3; k++) { const h = hit(-6, y, lerp(zs, front ? L / 2 - 0.16 : -L / 2 + 0.16, k / 3), 1, 0, 0); if (h) o.push(flat(h)); }
    for (let k = 0; k <= n; k++) { const h = hit(lerp(-W0, W0, k / n), y, front ? 6 : -6, 0, 0, front ? -1 : 1); if (h) o.push(flat(h)); }
    for (let k = 3; k >= 0; k--) { const h = hit(6, y, lerp(zs, front ? L / 2 - 0.16 : -L / 2 + 0.16, k / 3), -1, 0, 0); if (h) o.push(flat(h)); }
    return o.filter((q, i) => i === 0 || q.p.distanceTo(o[i - 1].p) > 0.02);
  };
  const bumpProf = (h, d) => [[-0.02, -h / 2], [d * 0.8, -h / 2], [d, -h * 0.3], [d, h * 0.3], [d * 0.8, h / 2], [-0.02, h / 2]];
  // Gövde renginde tampon: gövdeden ayrı, hafif taşan hacim. Lamba, ızgara ve plaka bunun yüzeyine oturur.
  // eşit aralıklı yeniden örnekle ve yumuşat: köşede kıvrım ve kırık kalmaz
  const smooth = (o) => {
    if (o.length < 4) return o; const L0 = [0]; for (let k = 1; k < o.length; k++) L0.push(L0[k - 1] + o[k].p.distanceTo(o[k - 1].p)); const T0 = L0[L0.length - 1], n = high ? 44 : 12; let q = [];
    for (let k = 0; k <= n; k++) { const d = T0 * k / n; let j = 1; while (j < o.length - 1 && L0[j] < d) j++; const f = clamp((d - L0[j - 1]) / Math.max(1e-5, L0[j] - L0[j - 1]), 0, 1); q.push({ p: o[j - 1].p.clone().lerp(o[j].p, f), n: new THREE.Vector3() }); }
    for (let it = 0; it < (high ? 8 : 1); it++) q = q.map((v, k) => (k === 0 || k === n ? v : { p: v.p.clone().multiplyScalar(0.5).addScaledVector(q[k - 1].p, 0.25).addScaledVector(q[k + 1].p, 0.25), n: v.n }));
    q.forEach((v, k) => { const a = q[Math.max(0, k - 1)].p, b = q[Math.min(n, k + 1)].p; v.n.set(b.z - a.z, 0, a.x - b.x).normalize(); if (v.n.x * v.p.x + v.n.z * v.p.z < 0) v.n.negate(); v.p.addScaledVector(v.n, 0.006); }); return q;
  };
  { const E = def.extras; if (!['blackBumper', 'chromeBumper', 'chrome', 'cladding'].some((k) => E.includes(k))) for (const f of [true, false]) {
    const h = f ? 0.2 : 0.24, y = B.bottom + (f ? 0.14 : 0.17), w = smooth(wrap(f, y, 0.26)); if (w.length < 6) continue;
    const m = sweep(w, [[-0.03, -h / 2], [0.012, -h / 2], [0.03, -h * 0.34], [0.034, h * 0.1], [0.026, h * 0.36], [0.008, h / 2], [-0.03, h / 2]], paint, true, high ? 9 : 2); m.userData.bumper = true;
    const rm = new THREE.Mesh(m.geometry, rayMat); rayBody.add(rm); rayBody.updateMatrixWorld(true);
    if (high) sweep(w.map((q) => ({ p: q.p.clone().setY(y + h / 2 + 0.002), n: q.n })), [[-0.02, -0.004], [0.007, -0.004], [0.007, 0.004], [-0.02, 0.004]], S.black);
  } }
  const lights = { head: [], tail: [] };

  // Farlar
  const cellUV = (m, i) => { if (!m) return m; const uv = m.geometry.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 0.01 + uv.getX(k) * 0.98) / 4); return m; };
  const H = def.head;
  // çamurluk üstünde duran yuvarlak lamba (krom çerçeve, bombeli cam)
  const pod = (x, y, r2, front, mat, list) => {
    const h = hit(x, y, front ? 6 : -6, 0, 0, front ? -1 : 1); if (!h) return;
    const f = front ? 1 : -1, z = h.p.z + f * 0.05, g = new THREE.Group(); g.position.set(x, y, z); if (!front) g.rotation.y = Math.PI; g.rotation.x = front ? -0.1 : 0.1; visual.add(g);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(r2 * 1.06, r2 * 1.12, 0.24, 28), paint); bowl.rotation.x = Math.PI / 2; bowl.position.z = -0.12; g.add(bowl);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r2 * 1.03, 0.014, 10, 32), S.chrome); g.add(ring);
    const lens = new THREE.SphereGeometry(r2 * 1.7, 24, 8, 0, Math.PI * 2, 0, 0.62); lens.rotateX(Math.PI / 2); lens.translate(0, 0, -r2 * 1.38); const m = new THREE.Mesh(lens, mat); { const P = lens.attributes.position, uv = lens.attributes.uv, w = r2 * 1.7 * Math.sin(0.62) * 2; for (let k = 0; k < uv.count; k++) uv.setXY(k, P.getX(k) / w + 0.5, P.getY(k) / w + 0.5); } cellUV(m, 2); g.add(m); list.push(m);
  };
  if (H.type === 'pod') { /* çamurluklar kurulduktan sonra eklenir */ }
  else if (H.type === 'round') {
    for (const sx of [-1, 1]) for (const x of H.xs) {
      const h = hit(sx * x, H.y, 6, 0, 0, -1);
      if (!h) continue;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(H.r, 24), S.headC); cellUV(disc, 2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(H.r + 0.012, 0.013, 6, 20), S.chrome);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n);
      for (const m of [disc, ring]) { m.position.copy(h.p).addScaledVector(h.n, 0.008); m.quaternion.copy(q); visual.add(m); }
      lights.head.push(disc);
    }
  } else {
    for (const sx of [-1, 1]) {
      const xs = lin(sx * H.xs[0], sx * H.xs[1], high ? 12 : 3), vl = (a, b) => (high ? lin(a, b, 6) : [a, b]);
      const hh = H.h, slant = H.type === 'slim' ? 0.035 : 0;
      strip(S.housing, 'front', lin(sx * (H.xs[0] - 0.02), sx * (H.xs[1] + 0.02), high ? 12 : 3), vl(H.y - hh / 2 - 0.02, H.y + hh / 2 + 0.02), 0.004);
      const m = cellUV(strip(S.headC, 'front', xs, vl(H.y - hh / 2 + slant, H.y + hh / 2), 0.009), H.type === 'slim' ? 1 : 0);
      if (m) lights.head.push(m);
      if (def.extras.includes('drl') && high) strip(S.drl, 'front', xs, [H.y - hh / 2 - 0.012, H.y - hh / 2 - 0.002], 0.011);
    }
  }
  // Stoplar
  const TL = def.tail;
  if (TL.type === 'pod') { /* aşağıda */ }
  else if (TL.type === 'bar') {
    const m = cellUV(strip(S.tailC, 'rear', lin(-TL.x, TL.x, high ? 26 : 5), high ? lin(TL.y - TL.h / 2, TL.y + TL.h / 2, 4) : [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.009), 1);
    if (m) lights.tail.push(m);
  } else if (TL.type === 'vert') {
    for (const sx of [-1, 1]) {
      strip(S.housing, 'rear', lin(sx * (TL.x - TL.w - 0.012), sx * (TL.x + 0.012), 5), lin(TL.y - TL.h / 2 - 0.012, TL.y + TL.h / 2 + 0.012, 4), 0.004);
      const m = cellUV(strip(S.tailC, 'rear', lin(sx * (TL.x - TL.w), sx * TL.x, 5), lin(TL.y - TL.h / 2, TL.y + TL.h / 2, 5), 0.009), 3);
      if (m) lights.tail.push(m);
    }
  } else {
    for (const sx of [-1, 1]) {
      strip(S.housing, 'rear', lin(sx * (TL.xs[0] - 0.012), sx * (TL.xs[1] + 0.012), high ? 10 : 3), lin(TL.y - TL.h / 2 - 0.012, TL.y + TL.h / 2 + 0.012, high ? 6 : 2), 0.004);
      const m = cellUV(strip(S.tailC, 'rear', lin(sx * TL.xs[0], sx * TL.xs[1], high ? 10 : 3), high ? lin(TL.y - TL.h / 2, TL.y + TL.h / 2, 6) : [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.009), 0);
      if (m) lights.tail.push(m);
    }
  }
  // Izgara, plakalar
  const G = def.grille;
  const vs = high ? lin(G.y - G.h / 2, G.y + G.h / 2, 5) : [G.y - G.h / 2, G.y + G.h / 2];
  strip(S.black, 'front', lin(-G.w / 2, G.w / 2, high ? 12 : 3), vs, 0.005);
  if (high && G.h > 0.045) {
    // ızgara çıtaları ve çerçevesi
    const gm = def.extras.includes('chromeGrille') || def.extras.includes('chrome') ? S.chrome : S.plastic;
    if (G.bars === 'v') for (let k = 0; k < 17; k++) { const x = lerp(-G.w / 2 + 0.02, G.w / 2 - 0.02, k / 16); strip(S.chrome, 'front', [x - 0.006, x + 0.006], vs, 0.012); }
    else { const n = Math.max(2, Math.round(G.h / 0.032)); for (let k = 1; k < n; k++) { const y = lerp(G.y - G.h / 2, G.y + G.h / 2, k / n); strip(gm, 'front', lin(-G.w / 2 + 0.01, G.w / 2 - 0.01, 12), [y - 0.004, y + 0.004], 0.011); } }
    if (gm === S.chrome) { for (const y of [G.y - G.h / 2, G.y + G.h / 2]) strip(S.chrome, 'front', lin(-G.w / 2 - 0.01, G.w / 2 + 0.01, 12), [y - 0.009, y + 0.009], 0.014); for (const x of [-G.w / 2, G.w / 2]) strip(S.chrome, 'front', [x - 0.009, x + 0.009], vs, 0.014); }
    // İstanbul Rush amblemi
    const h = hit(0, G.y + G.h / 2 + 0.055, 6, 0, 0, -1);
    if (h && Math.abs(h.p.y - def.plateY) > 0.1) { const e = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 24), S.chrome); e.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n); e.position.copy(h.p).addScaledVector(h.n, 0.004); visual.add(e); const c = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), S.black); c.quaternion.copy(e.quaternion); c.position.copy(e.position); visual.add(c); }
  }
  strip(S.plate, 'front', lin(-0.26, 0.26, 4), [def.plateY - 0.055, def.plateY + 0.055], 0.01);
  strip(S.plate, 'rear', lin(0.26, -0.26, 4), [def.plateRY - 0.055, def.plateRY + 0.055], 0.01);
  if (high) for (const [d, y] of [['front', def.plateY], ['rear', def.plateRY]]) strip(S.plastic, d, lin(-0.275, 0.275, 4), [y - 0.066, y + 0.066], 0.007);

  const X0 = def.extras;
  if (X0.includes('blackBumper')) { for (const f of [true, false]) { sweep(wrap(f, 0.5, 0.36), bumpProf(0.17, 0.075), S.plastic); if (high) sweep(wrap(f, 0.545, 0.36), bumpProf(0.018, 0.081), S.chrome); } }
  if (X0.includes('chromeBumper')) for (const f of [true, false]) {
    sweep(wrap(f, f ? 0.42 : 0.4, 0.19), bumpProf(0.075, 0.11), S.chrome);
    for (const sx of [-1, 1]) { const h = hit(sx * 0.3, 0.42, f ? 6 : -6, 0, 0, f ? -1 : 1); if (h) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.14, 4, 10), S.chrome); b.position.set(sx * 0.3, 0.42, h.p.z + (f ? 0.115 : -0.115)); visual.add(b); } }
  }
  if (X0.includes('fenders')) { // gövdeden ayrı, şişkin çamurluklar ve basamak
    for (const sx of [-1, 1]) {
      for (const [zw, r3, back] of [[zF, 1, false], [zRr, 1, true]]) {
        const gb = new GB(), NA = high ? 26 : 12, NB = high ? 14 : 7, ids = [];
        for (let i = 0; i <= NA; i++) { const a = lerp(-0.12, Math.PI + 0.12, i / NA), row = []; for (let j = 0; j <= NB; j++) { const v = j / NB, ph = v * Math.PI * 0.62, sw = 0.6 + 0.4 * Math.sin(clamp(a, 0, Math.PI)); const rad = archR + 0.02 + Math.sin(ph) * 0.13 * r3 * sw * (back ? (a > 1.6 ? 1.2 : 1) : a < 1.6 ? 1.25 : 1), x = lerp(HW * 1.0, HW * 0.52, Math.pow(v, 1.15)) - (1 - sw) * 0.05 * v; row.push(gb.v(sx * x, R + Math.sin(a) * rad, zw + Math.cos(a) * rad * 1.04, 0, 0, 0, 0, 0)); } ids.push(row); }
        for (let i = 1; i <= NA; i++) for (let j = 1; j <= NB; j++) { const a = lerp(-0.12, Math.PI + 0.12, (i - 0.5) / NA); gb.quad(ids[i - 1][j - 1], ids[i][j - 1], ids[i][j], ids[i - 1][j], sx * 0.6, Math.sin(a), Math.cos(a)); }
        const g = gb.build(false); g.computeVertexNormals(); const m = new THREE.Mesh(g, paint); visual.add(m); rayBody.add(new THREE.Mesh(g, rayMat));
      }
      const st3 = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, zF - zRr - archR * 2 + 0.1), S.plastic); st3.position.set(sx * (HW - 0.12), 0.27, (zF + zRr) / 2); visual.add(st3);
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, zF - zRr - archR * 2 + 0.1), S.chrome); sl.position.set(sx * (HW - 0.034), 0.282, (zF + zRr) / 2); visual.add(sl);
    }
    rayBody.updateMatrixWorld(true);
  }
  if (H.type === 'pod') for (const sx of [-1, 1]) pod(sx * H.xs[0], H.y, H.r, true, S.headC, lights.head);
  if (TL.type === 'pod') for (const sx of [-1, 1]) pod(sx * TL.xs[0], TL.y, TL.r, false, S.tailC, lights.tail);
  if (high && !X0.includes('fenders')) {
    // çamurluk ağzı fitili
    const am = X0.includes('chrome') || X0.includes('chromeLine') ? S.chrome : X0.includes('cladding') || X0.includes('blackBumper') ? S.plastic : S.black;
    for (const sx of [-1, 1]) for (const zw of [zF, zRr]) {
      const o = [], ra = archR + 0.004;
      for (let k = 0; k <= 26; k++) { const a = lerp(-0.18, Math.PI + 0.18, k / 26), y = R + Math.sin(a) * ra, z = zw + Math.cos(a) * ra, t = (L / 2 - z) / L, kk = (y - B.bottom) / (topY(t) - B.bottom); if (y > B.bottom + 0.05) o.push({ p: new THREE.Vector3(sx * (halfW(t) * sideK(kk, z) - (kk > 0.8 ? (kk - 0.8) * 0.12 : 0)), y, z), n: new THREE.Vector3(sx, 0, 0) }); }
      if (o.length > 8) sweep(o, [[-0.012, -0.011], [0.007, -0.009], [0.009, 0], [0.007, 0.009], [-0.012, 0.011]], am, false);
    }
    // ön tampon: alt hava girişleri ve sis farları; arka tampon: yansıtıcılar
    if (!X0.includes('blackBumper') && !X0.includes('chrome')) for (const sx of [-1, 1]) {
      const yl = B.bottom + 0.16, xi = Math.max(G.w / 2 + 0.06, HW * 0.52), xo = HW * 0.83;
      if (xo - xi > 0.08) { strip(S.black, 'front', lin(sx * xi, sx * xo, 7), [yl - 0.045, yl, yl + 0.045], 0.004); const h = hit(sx * (xi + xo) / 2, yl, 6, 0, 0, -1); if (h) { const f = new THREE.Mesh(new THREE.CircleGeometry(0.03, 18), S.chrome); f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n); f.position.copy(h.p).addScaledVector(h.n, 0.008); visual.add(f); } }
      strip(S.reflector, 'rear', lin(sx * HW * 0.58, sx * HW * 0.78, 5), [B.bottom + 0.15, B.bottom + 0.175], 0.006);
      strip(S.plastic, 'rear', lin(sx * 0.0, sx * HW * 0.8, 9), [B.bottom + 0.03, B.bottom + 0.11], 0.004);
    }
    // silecekler
    { const tw = C.a + 0.012, zw = zOf(tw); for (const x0 of [HW * 0.42, -HW * 0.12]) { const o = []; for (let k = 0; k <= 5; k++) { const x = x0 - k * 0.095, h = hit(x, 4, zw - k * 0.012 - 0.02, 0, -1, 0, rayCab); if (h) o.push(h); } if (o.length > 3) sweep(o, [[0.003, -0.007], [0.014, -0.005], [0.014, 0.005], [0.003, 0.007]], S.black, false); } }
  }
  if (X0.includes('sideTrim')) for (const side of ['left', 'right']) { strip(S.plastic, side, lin(zF - archR - 0.05, zRr + archR + 0.05, high ? 12 : 4), [0.5, 0.57], 0.012); if (high) strip(S.chrome, side, lin(zF - archR - 0.05, zRr + archR + 0.05, 12), [0.565, 0.573], 0.0135); }
  if (X0.includes('cornerLamp')) for (const sx of [-1, 1]) { if (!shared.amber) shared.amber = new THREE.MeshStandardMaterial({ color: 0xe87a12, emissive: 0xff7a10, emissiveIntensity: 0.12, roughness: 0.25 }); strip(shared.amber, 'front', lin(sx * (H.xs[1] + 0.015), sx * (H.xs[1] + 0.045), 2), [H.y - H.h / 2, H.y + H.h / 2], 0.009); strip(shared.amber, 'rear', lin(sx * (TL.xs[1] - 0.075), sx * TL.xs[1], 3), [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.011); }
  if (X0.includes('chromeLine') && high) for (const side of ['left', 'right']) { strip(S.chrome, side, lin(zF - archR - 0.04, zRr + archR + 0.04, 14), [0.36, 0.372], 0.007); strip(S.chrome, side, lin(zOf(C.a + 0.02), zOf(C.b - Math.max(0.02, C.rw * 0.75)), 18), (z) => { const y = topY((L / 2 - z) / L); return [y - 0.03, y - 0.012]; }, 0.007); }
  if (X0.includes('rack')) { // tavan bagajı ve bavullar
    const zc = zOf(C.a + (C.b - C.a) * 0.42), h = hit(0, 4, zc, 0, -1, 0, rayCab), y = (h ? h.p.y : C.roof) + 0.07, w = 0.84, d = 0.92, bar = (a, b) => { const v = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, v.length(), 8), S.chrome); m.position.copy(a).addScaledVector(v, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); visual.add(m); }, Q = (x, yy, z) => new THREE.Vector3(x, yy, zc + z);
    for (const sx of [-1, 1]) { bar(Q(sx * w / 2, y, -d / 2), Q(sx * w / 2, y, d / 2)); bar(Q(-w / 2, y, sx * d / 2), Q(w / 2, y, sx * d / 2)); bar(Q(sx * w / 2, y + 0.07, -d / 2), Q(sx * w / 2, y + 0.07, d / 2)); for (const q of [-1, 1]) bar(Q(sx * w / 2, y - 0.13, q * d * 0.42), Q(sx * w / 2, y + 0.07, q * d * 0.42)); }
    for (let k = -3; k <= 3; k++) bar(Q(k * w / 7, y, -d / 2), Q(k * w / 7, y, d / 2));
    if (!shared.case1) { shared.case1 = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6 }); shared.case2 = new THREE.MeshStandardMaterial({ color: 0x2f5a52, roughness: 0.6 }); }
    for (const [m0, x, yy, z, a, b, c] of [[shared.case1, -0.05, 0.1, -0.13, 0.66, 0.19, 0.44], [shared.case2, 0.06, 0.085, 0.28, 0.52, 0.16, 0.3]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), m0); m.position.set(x, y + yy, zc + z); visual.add(m); if (high) for (const q of [-0.28, 0.28]) { const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, b + 0.008, c + 0.008), S.black); s2.position.set(x + q * a, y + yy, zc + z); visual.add(s2); } }
  }

  // Teker yuvaları (içeriden görünmesin)
  for (const zw of [zF, zRr]) {
    const ww = HW * 2 - def.wheelW * 2 - 0.1;
    // açılan parçalı araçta yuvalar iki yana ayrılır: ortada motor ve bagaj yeri kalır
    for (const sx of opts.openings ? [-1, 1] : [0]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx ? 0.24 : ww, archR + R - 0.15, archR * 2), S.well);
      m.position.set(sx * (ww / 2 - 0.12), 0.15 + (archR + R - 0.15) / 2, zw);
      visual.add(m);
    }
  }
  // Alt gövde
  {
    const m = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.6, 0.12, (zF - zRr) - archR * 2), S.plastic);
    m.position.set(0, B.bottom + 0.04, (zF + zRr) / 2); visual.add(m);
  }

  // Marşpiyel (koyu alt şerit) ve cam altı fitil çizgisi
  for (const side of ['left', 'right']) {
    strip(S.plastic, side, lin(zF - archR - 0.04, zRr + archR + 0.04, high ? 10 : 4), [B.bottom + 0.04, B.bottom + 0.15], 0.004);
    if (high) strip(def.extras.includes('chrome') ? S.chrome : S.black, side, lin(zOf(C.a + 0.01), zOf(C.b - Math.max(0.3 * (C.b - C.a) * (C.roofBlack ? 1 : 0), 0.01, C.rw * 0.75)), 16), (z) => { const t = (L / 2 - z) / L; const y = topY(t); return [y - 0.055, y - 0.03]; }, 0.003);
  }
  // Ekstralar
  const X = def.extras;
  const rearDeckY = (z) => { const h = hit(0, 4, z, 0, -1, 0); return h ? h.p.y : topY((L / 2 - z) / L); };
  if (X.includes('spoiler')) {
    const z = -L / 2 + 0.28, y = rearDeckY(z);
    // kanat: gerçek profil kesiti, uçlara doğru alçalan orta, kuğu boynu ayaklar, yuvarlatılmış uç plakaları
    const nW = high ? 22 : 6, nC = high ? 14 : 6, pos = [], idx = [], wy = (x) => y + 0.215 + 0.018 * Math.cos(x / 0.82 * Math.PI) - 0.004;
    for (let i = 0; i <= nW; i++) { const x = lerp(-0.81, 0.81, i / nW); for (let j = 0; j <= nC; j++) { const a = j / nC * Math.PI * 2, t = (1 + Math.cos(a)) / 2, th = 0.030 * (1.48 * Math.sqrt(t) - 0.63 * t - 1.76 * t * t + 1.42 * t ** 3 - 0.51 * t ** 4), cam = -0.030 * Math.sin(Math.PI * t) , zz = 0.15 - t * 0.30, yy = cam + Math.sign(Math.sin(a) || 1) * th - (0.5 - t) * 0.032; pos.push(x, wy(x) + yy, z + zz); } }
    for (let i = 0; i < nW; i++) for (let j = 0; j < nC; j++) { const a = i * (nC + 1) + j, b2 = a + nC + 1; idx.push(a, a + 1, b2, b2, a + 1, b2 + 1); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((v, i) => i % 3 === 0 ? [pos[i] * 5, pos[i + 2] * 5] : []), 2)); wg.setIndex(idx); wg.computeVertexNormals(); const wing = new THREE.Mesh(wg, S.wing); visual.add(wing);
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(-0.05, -0.02); sh.lineTo(0.05, -0.02); sh.quadraticCurveTo(0.02, 0.1, 0.0, 0.2); sh.quadraticCurveTo(-0.02, 0.26, -0.07, 0.25); sh.lineTo(-0.09, 0.235); sh.quadraticCurveTo(-0.045, 0.2, -0.05, 0.1); sh.lineTo(-0.05, -0.02); const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false, curveSegments: high ? 6 : 2 }); sg.rotateY(-Math.PI / 2); const st2 = new THREE.Mesh(sg, S.wing); st2.position.set(sx * 0.46 + 0.007, y + 0.01, z + 0.02); visual.add(st2);
      const es = new THREE.Shape(); es.moveTo(-0.17, -0.055); es.lineTo(0.12, -0.075); es.quadraticCurveTo(0.17, -0.07, 0.165, -0.02); es.lineTo(0.13, 0.045); es.quadraticCurveTo(0.11, 0.065, 0.07, 0.065); es.lineTo(-0.15, 0.05); es.quadraticCurveTo(-0.18, 0.045, -0.17, 0.01); es.lineTo(-0.17, -0.055); const eg = new THREE.ExtrudeGeometry(es, { depth: 0.012, bevelEnabled: false, curveSegments: high ? 5 : 2 }); eg.rotateY(-Math.PI / 2); const ep = new THREE.Mesh(eg, S.wing); ep.position.set(sx * 0.812 + 0.006, y + 0.2, z); visual.add(ep);
    }
  }
  if (X.includes('roofSpoiler')) {
    const z = zOf(C.b) + 0.12;
    const h = hit(0, 4, z + 0.1, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(halfW(C.b) * C.wTop * 1.36, 0.035, 0.24), S.black);
    sp.position.set(0, y - 0.01, z - 0.12); sp.rotation.x = 0.12; visual.add(sp);
  }
  if (X.includes('splitter')) {
    const z = L / 2 - 0.12;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.5, 0.03, 0.3), S.black); sp.position.set(0, 0.18, z - 0.3); visual.add(sp);
    strip(S.black, 'front', lin(-0.75, 0.75, high ? 10 : 3), [0.24, 0.32], 0.004);
  }
  if (X.includes('diffuser')) {
    strip(S.black, 'rear', lin(-0.7, 0.7, high ? 8 : 3), [0.2, 0.34], 0.004);
    // difüzör kanatları ve plaka çevresindeki koyu yuva
    if (high) for (const x of [-0.42, -0.21, 0, 0.21, 0.42]) { const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.lineTo(0.3, -0.03); fs.lineTo(0.3, 0.0); fs.lineTo(0, 0.15); fs.lineTo(0, 0); const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.012, bevelEnabled: false }); fg.rotateY(-Math.PI / 2); const f = new THREE.Mesh(fg, S.wing); f.position.set(x + 0.006, 0.16, -L / 2 + 0.015); visual.add(f); }
  }
  if (X.includes('taxi')) {
    const z = zOf((C.a + C.ws + C.b - C.rw) / 2);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.26), [S.taxiBody, S.taxiBody, S.taxiBody, S.black, S.taxiSign, S.taxiSign]);
    box.position.set(0, y + 0.1, z); visual.add(box);
    lights.taxi = box;
    for (const side of ['left', 'right']) strip(S.checker, side, lin(zOf(0.28), zOf(0.74), high ? 14 : 5), [0.64, 0.72], 0.006, (u) => -u * 3);
  }
  if (X.includes('dolmus')) {
    const z = zOf(C.a + C.ws + 0.06);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.28), [S.taxiBody, S.taxiBody, S.taxiBody, S.black, S.dolmusSign, S.dolmusSign]);
    box.position.set(0, y + 0.11, z); visual.add(box);
    lights.taxi = box;
    for (const side of ['left', 'right']) strip(S.checker, side, lin(zOf(0.1), zOf(0.94), high ? 18 : 6), [0.92, 1.0], 0.006, (u) => -u * 4);
  }
  if (X.includes('police')) {
    const z = zOf((C.a + C.ws + C.b - C.rw) / 2);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.28), S.black); bar.add(base);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1a4dff, emissiveIntensity: 0 }));
    red.position.set(-0.28, 0.1, 0); blue.position.set(0.28, 0.1, 0); bar.add(red, blue);
    bar.position.set(0, y + 0.04, z); bar.userData.flatten = false; visual.add(bar);
    lights.police = { red: red.material, blue: blue.material };
    for (const side of ['left', 'right']) strip(S.policeBlue, side, lin(zOf(0.12), zOf(0.9), high ? 16 : 6), [0.55, 0.7], 0.006);
  }
  if (X.includes('rails')) {
    const z0 = zOf(C.a + C.ws + 0.02), z1 = zOf(C.b - 0.05);
    for (const sx of [-1, 1]) {
      const h = hit(sx * halfW(0.6) * C.wTop * 0.85, 4, (z0 + z1) / 2, 0, -1, 0, rayCab);
      const y = h ? h.p.y : C.roof;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, z0 - z1), S.chrome);
      rail.position.set(sx * halfW(0.6) * C.wTop * 0.85, y + 0.07, (z0 + z1) / 2); visual.add(rail);
    }
  }
  if (X.includes('cladding')) {
    for (const side of ['left', 'right']) strip(S.plastic, side, lin(zF - archR - 0.03, zRr + archR + 0.03, high ? 10 : 4), [0.36, 0.5], 0.005);
    strip(S.plastic, 'front', lin(-0.9, 0.9, high ? 10 : 4), [0.42, 0.58], 0.004);
    strip(S.plastic, 'rear', lin(-0.9, 0.9, high ? 10 : 4), [0.45, 0.55], 0.004);
  }
  if (X.includes('chrome')) {
    for (const f of [true, false]) { const y = f ? 0.5 : 0.52; sweep(wrap(f, y, 0.3), bumpProf(0.095, 0.085), S.chrome); if (high) { sweep(wrap(f, y, 0.3), bumpProf(0.022, 0.092), S.plastic); for (const sx of [-1, 1]) { const h = hit(sx * 0.34, y, f ? 6 : -6, 0, 0, f ? -1 : 1); if (h) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.1, 4, 10), S.chrome); b.position.set(sx * 0.34, y, h.p.z + (f ? 0.095 : -0.095)); visual.add(b); } } } }
    for (const side of ['left', 'right']) strip(S.chrome, side, lin(zOf(0.06), zOf(0.95), high ? 18 : 5), [0.66, 0.685], 0.004);
  }
  // Yan aynalar: gövdeye bağlı sap + yuvarlatılmış kapak + ayna camı
  {
    const t = C.a + 0.035, z = zOf(t);
    const baseY = topY(t) - 0.02;
    for (const sx of [-1, 1]) {
      const h0 = hit(sx * 6, baseY, z, -sx, 0, 0);
      const bx = h0 ? h0.p.x : sx * halfW(t) * 0.95;
      const x = bx + sx * 0.1, y = baseY + 0.07;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), paint);
      cap.scale.set(0.075, 0.065, 0.11); cap.position.set(x, y, z); visual.add(cap);
      const glassM = new THREE.Mesh(new THREE.CircleGeometry(1, 14), S.chrome);
      glassM.scale.set(0.06, 0.05, 1); glassM.position.set(x, y, z - 0.085); glassM.rotation.y = Math.PI; visual.add(glassM);
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.05), S.black);
      stalk.position.set(bx + sx * 0.045, y - 0.03, z + 0.01); visual.add(stalk);
    }
  }
  // Kaput ve bagaj kesik çizgileri
  if (high && !opts.openings && !X0.includes('fenders')) {
    const groove = [[-0.006, -0.0035], [0.004, -0.0035], [0.004, 0.0035], [-0.006, 0.0035]], topLine = (P) => { const o = P.map(([x, z]) => hit(x, 4, z, 0, -1, 0)).filter(Boolean); if (o.length > 3) sweep(o, groove, S.black, false); };
    const zh = zOf(0.045), zw = zOf(C.a + 0.012), hx = (t) => halfW(t) * 0.8;
    for (const sx of [-1, 1]) topLine(lin(zh, zw, 12).map((z) => [sx * hx((L / 2 - z) / L), z])); topLine(lin(-hx(0.045), hx(0.045), 13).map((x) => [x, zh]));
    const deck = L * (1 - C.b) > 0.45, tx = HW * 0.74, yTop = topY(0.985) - 0.03, yLow = Math.min(yTop - 0.12, Math.max(B.bottom + 0.33, def.plateRY - 0.1));
    if (deck) for (const sx of [-1, 1]) topLine(lin(zOf(C.b + 0.004), zOf(0.975), 8).map((z) => [sx * tx, z]));
    const back = (P) => { const o = P.map(([x, y]) => hit(x, y, -6, 0, 0, 1)).filter(Boolean); if (o.length > 3) sweep(o, groove, S.black, false); };
    for (const sx of [-1, 1]) back(lin(yLow, yTop, 8).map((y) => [sx * tx, y])); back(lin(-tx, tx, 14).map((x) => [x, yLow]));
  }
  // Kapı çizgileri ve kolları (yüksek detay)
  if (high) {
    const seams = C.pillar ? [C.a + 0.02, C.pillar, C.b - C.rw * 0.4] : [C.a + 0.02, C.a + (C.b - C.a) * 0.55];
    for (const t of seams) for (const side of ['left', 'right']) {
      const z = zOf(t);
      strip(S.black, side, [z - 0.004, z + 0.004], lin(B.bottom + 0.12, topY(t) - 0.04, 6), 0.002);
    }
    for (const t of (C.pillar ? [C.pillar - 0.07, C.b - C.rw * 0.4 - 0.07] : [C.a + (C.b - C.a) * 0.45])) for (const [side, sx] of [['left', 1], ['right', -1]]) {
      const h = hit(sx * 6, topY(t) - 0.12, zOf(t), -sx, 0, 0);
      if (!h) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.16), S.chrome);
      m.position.copy(h.p).addScaledVector(h.n, 0.012); visual.add(m);
      void side;
    }
  }
  if (high && !X0.includes('rack') && !X.includes('taxi') && !X.includes('dolmus') && !X.includes('police')) { const h = hit(0, 4, zOf(C.b - C.rw - 0.02), 0, -1, 0, rayCab); if (h) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 4), C.roofBlack ? S.black : paint); f.scale.set(0.45, 1, 1.5); f.rotation.x = -0.5; f.position.set(0, h.p.y + 0.03, h.p.z); visual.add(f); } }
  // Egzozlar
  {
    const ex = def.exhaust;
    const xs = ex === 'none' ? [] : ex === 'quad' ? [-0.62, -0.5, 0.5, 0.62] : ex === 'dual' ? [-0.55, 0.55] : ex === 'twin' ? [-0.2, 0.2] : [-0.5];
    for (const x of xs) {
      const z = -L / 2 + 0.04;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.22, 12, 1, true), S.chrome);
      p.rotation.x = Math.PI / 2; p.position.set(x, 0.27, z); visual.add(p);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), S.well); inner.position.set(x, 0.27, z - 0.1); inner.rotation.y = Math.PI; visual.add(inner);
    }
    lights.exhaust = xs.map((x) => new THREE.Vector3(x, 0.27, -L / 2 - 0.08));
  }

  // ---------------- tekerler ----------------
  const wheels = [];
  const track = HW - def.wheelW / 2 - 0.03;
  for (const [x, z, front] of [[track, zF, true], [-track, zF, true], [track, zRr, false], [-track, zRr, false]]) {
    const w = makeWheel(def, high, opts.uniqueWheels);
    w.pivot.userData.flatten = false;
    w.pivot.position.set(x, R, z);
    if (x < 0) w.mount.rotation.y = Math.PI;
    group.add(w.pivot);
    wheels.push({ ...w, front, side: x > 0 ? 1 : -1, baseY: R });
  }

  group.userData = { def };
  if (opts.openings) {
    open = buildOpenings({ def, visual, S, paint, bodyMesh, cabMesh, bodyGeo, cabGeo, roofFlags, zOf, topY, halfW, cabTop, zF, zRr, archR, lights });
    cabParts = open.cabMeshes; cabGeo.dispose(); setCabColors(paintHex);
  }
  // Gövde parçalarını birleştir (ışıklar kendi malzemesinde kalır), tekerlek içlerini birleştir
  const optimize = (keepList = []) => {
    const keep = (o) => o.material.transparent || o === cabMesh || keepList.includes(o) || (open && open.cabMeshes.some((c) => c.mesh === o));
    flattenInto(visual, { keep });
    if (open) for (const p of open.parts) flattenInto(p.group, { keep });
    for (const w of wheels) { w.spin.userData.flatten = true; flattenInto(w.spin); }
  };
  return {
    optimize, open,
    group, visual, wheels, lights, bodyMesh, cabMesh, paint,
    setPaint(hex) { paint.color.set(hex); if (open) open.jamb.color.set(hex); setCabColors(hex); this.paintHex = hex; },
    paintHex: paintHex,
    setTint(level) { tintLevel = level; if (open) open.setTint(level); setCabColors(this.paintHex); },
    setRim(hex) { const m = wheelMats.get(opts.uniqueWheels || def.id); if (m) m.rim.color.set(hex ?? def.rimColor); },
    dims: { L, W: def.Wd, R, zF, zR: zRr },
  };
}

const wheelMats = new Map();
function makeWheel(def, high, unique = null) {
  const S = sharedMats();
  const R = def.wheelR, w = def.wheelW, rr = R * 0.7;
  const pivot = new THREE.Group(), mount = new THREE.Group(), spin = new THREE.Group();
  pivot.add(mount); mount.add(spin);
  const cacheKey = unique ? unique : def.id;
  // Lastik profili
  const prof = [[rr, -w / 2], [R - 0.045, -w / 2], [R - 0.012, -w / 2 + 0.018], [R, -w / 2 + 0.05], [R, w / 2 - 0.05], [R - 0.012, w / 2 - 0.018], [R - 0.045, w / 2], [rr, w / 2]];
  const tireG = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), high ? 30 : 14);
  tireG.rotateZ(-Math.PI / 2);
  const tire = new THREE.Mesh(tireG, S.tire); tire.castShadow = true;
  spin.add(tire);
  if (!wheelMats.has(cacheKey)) wheelMats.set(cacheKey, {
    rim: new THREE.MeshStandardMaterial({ color: def.rimColor, metalness: 0.9, roughness: def.rim === 'classic' ? 0.12 : 0.3 }),
    barrel: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }),
    caliper: new THREE.MeshStandardMaterial({ color: def.caliper, roughness: 0.35, metalness: 0.3 }),
  });
  const WM = wheelMats.get(cacheKey);
  const rimMat = WM.rim;
  // Jant çanağı (içi)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, w * 0.92, high ? 24 : 10, 1, true), WM.barrel);
  barrel.rotation.z = Math.PI / 2; spin.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr - 0.008, 0.014, 6, high ? 32 : 12), rimMat);
  lip.rotation.y = Math.PI / 2; lip.position.x = w * 0.42; spin.add(lip);
  const faceX = w * 0.4;
  if (def.rim === 'classic') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.92, rr * 0.92, 0.03, high ? 28 : 12), rimMat);
    cap.rotation.z = Math.PI / 2; cap.position.x = faceX; spin.add(cap);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(rr * 0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), rimMat);
    hub.rotation.z = -Math.PI / 2; hub.position.x = faceX + 0.01; hub.scale.set(1, 0.4, 1); spin.add(hub);
  } else {
    const n = def.rim === 'turbine' ? 18 : def.rim === 'steel' ? 12 : def.rim === 'spokes' ? 10 : def.rim === 'offroad' ? 6 : 5;
    const thick = def.rim === 'offroad' ? 0.07 : def.rim === 'five' ? 0.06 : def.rim === 'turbine' ? 0.026 : def.rim === 'steel' ? 0.05 : 0.032;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, rr * 0.86, thick), rimMat);
      sp.position.set(faceX, Math.cos(a) * rr * 0.47, Math.sin(a) * rr * 0.47);
      sp.rotation.x = a;
      spin.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.24, rr * 0.28, 0.05, 14), rimMat);
    hub.rotation.z = Math.PI / 2; hub.position.x = faceX; spin.add(hub);
    const logo = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.1, rr * 0.1, 0.055, 10), S.chrome);
    logo.rotation.z = Math.PI / 2; logo.position.x = faceX + 0.003; spin.add(logo);
  }
  // Fren diski + kaliper (dönmez)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.82, rr * 0.82, 0.03, high ? 24 : 10), S.disc);
  disc.rotation.z = Math.PI / 2; disc.position.x = w * 0.1; spin.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.2), WM.caliper);
  cal.position.set(w * 0.18, rr * 0.55, -rr * 0.35); cal.rotation.x = 0.55;
  mount.add(cal);
  return { pivot, mount, spin };
}

// ---------------- Çizim çağrısı azaltma ----------------
// Bir grubun altındaki meshleri malzemeye göre birleştirir. keep(o) true olanlar ayrı kalır.
// remap(mat) ile benzer malzemeler tek malzemede toplanabilir.
export function flattenInto(group, { keep = () => false, remap = (m) => m, recurse = true } = {}) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const batch = new Batch();
  const kept = [], removeList = [];
  const visit = (o) => {
    for (const c of [...o.children]) {
      if (c.isMesh) {
        if (keep(c) || Array.isArray(c.material)) { kept.push(c); continue; }
        batch.add(remap(c.material), c.geometry, new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
        removeList.push(c);
      } else if (recurse && c.isGroup && c.userData.flatten !== false) visit(c);
    }
  };
  visit(group);
  for (const c of removeList) c.parent.remove(c);
  // içi boşalan alt grupları temizle
  const clean = (o) => { for (const c of [...o.children]) { if (c.isGroup && c.userData.flatten !== false) { clean(c); if (c.children.length === 0) o.remove(c); } } };
  clean(group);
  batch.build(group, { cast: true, receive: false });
  return group;
}

// ---------------- Trafik için hafif kopya ----------------
const templateCache = new Map();
export function trafficCar(def, paintMat, paintHex, look = 0, box = null) {
  const key = def.id + (def.bike ? look + '|' + box : '');
  let tpl = templateCache.get(key);
  if (!tpl) {
    tpl = buildCar(def, { detail: 'low', paint: def.bike ? def.paints[0] : '#ffffff', look, box });
    if (tpl.bike) { tpl.flattenAll(); templateCache.set(key, tpl); }
    if (!tpl.bike) {
    const S = sharedMats();
    const dark = new Set([S.black, S.plastic, S.well, S.housing, S.tire]);
    const metal = new Set([S.chrome, S.disc]);
    const remap = (m) => (dark.has(m) || m.side === THREE.DoubleSide ? S.black : metal.has(m) || m.metalness > 0.8 ? S.chrome : m === S.drl ? S.head : m === S.reflector ? S.black : m);
    // tekerlekler dahil hepsini birleştir (trafikte teker dönüşü önemsiz)
    tpl.group.children.forEach((c) => { c.userData.flatten = true; });
    flattenInto(tpl.group, { keep: (o) => o === tpl.cabMesh, remap });
    templateCache.set(key, tpl);
    }
  }
  const g = tpl.group.clone(true);
  g.traverse((o) => {
    if (o.isMesh && o.material === tpl.paint) o.material = paintMat;
    if (tpl.cabMesh && o.isMesh && o.geometry === tpl.cabMesh.geometry) {
      o.geometry = o.geometry.clone();
      const col = o.geometry.attributes.color;
      const c = new THREE.Color(paintHex);
      const ref = tpl.cabMesh.geometry.attributes.color;
      for (let i = 0; i < col.count; i++) {
        const isGlass = ref.getX(i) < 0.05 && ref.getY(i) < 0.05;
        if (!isGlass) col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    }
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  return { group: g, visual: g, wheels: [], dims: tpl.dims };
}
