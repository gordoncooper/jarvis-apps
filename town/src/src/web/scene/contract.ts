// What the page asks of the 3D town. The scene draws; it decides nothing about what happens.

import type { PlaceId, Pose } from "../../town/map.ts";
import type { Look } from "../../town/people.ts";

export interface Sky {
  /** Minutes since midnight, 0 to 1440, moving smoothly. */
  minute: number;
  /** 0 to 4, moving smoothly: 0 spring, 1 summer, 2 autumn, 3 winter, back to 0. */
  season: number;
  /** 0 to 1 each. */
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  wind: number;
}

export interface Body {
  id: string;
  /** In the map's units. The scene finds the ground's height itself. */
  x: number;
  z: number;
  /** 0 is south, a quarter turn is east. */
  face: number;
  pose: Pose;
  /** Units a second they're moving at on screen, 0 when still. */
  speed: number;
  /** The building they're in, if any. Shown only while its roof is off. */
  inside: PlaceId | null;
  /** Speaking just now: the scene may gesture. */
  talking: boolean;
  /** In a conversation, speaking or not: the scene looks on from the side. */
  company: boolean;
  /** -1 low, 0 even, 1 glad: how they carry themselves. */
  mood: number;
  /** Carrying an umbrella or a lantern, by weather and hour. */
  umbrella: boolean;
  lantern: boolean;
}

export type HappeningKind =
  /** A whale surfacing off the quay. */ | "whale"
  /** A balloon come down with nobody in it. */ | "balloon"
  /** A chimney fire: flame and thick smoke at the point given. */ | "fire"
  /** Thirza's goose, loose, wandering about its point. */ | "goose"
  /** An enormous marrow. */ | "marrow"
  /** A travelling fiddler, playing. */ | "fiddler"
  /** A crate washed up. */ | "crate"
  /** Lights in the northern sky; the point is ignored. */ | "lights"
  /** A market stall. */ | "stall"
  /** A bonfire on the beach. */ | "bonfire"
  /** Paper lanterns strung across the square. */ | "lanterns"
  /** The start of the harbour race: buoys and bunting off the quay. */ | "race"
  /** A note pinned to the board in the square. */ | "note"
  /** A purse dropped on the ground, coins showing. */ | "purse";

/** Something standing in the town for a while: a visitor's event, a festival, a project being built. */
export interface Happening { id: string; kind: HappeningKind; x: number; z: number; }

export type WorkKind = "bandstand" | "fountain" | "lamps" | "flowerbeds" | "greenhouse" | "swing" | "mast" | "statue";

/** A town project: 0 is staked out, between is scaffolding, 1 is finished for good. */
export interface Work { kind: WorkKind; x: number; z: number; done: number; }

export interface Picked { person?: string; place?: PlaceId; x: number; z: number; }

export interface Stats { calls: number; triangles: number; frameMs: number; pixelRatio: number; /** The cheaper printing is on, because frames ran long. */ lite: boolean; }

export interface Scene {
  resize(width: number, height: number): void;
  setPeople(people: readonly { id: string; look: Look }[]): void;
  /** How lit each building's windows are, 0 to 1, and whether its chimney smokes. */
  setBuilding(place: PlaceId, state: { lit: number; smoke: number; open: boolean }): void;
  setHappenings(list: readonly Happening[]): void;
  setWorks(list: readonly Work[]): void;
  /** False while the town is still being cut, a slice a frame: until then `frame` shows bare paper. */
  ready(): boolean;
  /** Follow a person until told otherwise; null lets go. Lifts the roof of whatever building they go into, and puts it back after. */
  follow(id: string | null): void;
  /** Glide to a point; `close` 0 is the whole town, 1 is among the people. */
  lookAt(x: number, z: number, close: number): void;
  /** Lifts a building's roof off, or puts it back with null. */
  openRoof(place: PlaceId | null): void;
  pick(clientX: number, clientY: number): Picked | null;
  /** Where a point above a person's head is on the page, in CSS pixels; null when off screen. */
  headOf(id: string): { x: number; y: number; depth: number } | null;
  whereIs(x: number, z: number, up: number): { x: number; y: number } | null;
  /** A head-and-shoulders picture of a person as a data URL, square. Made there and then if it hasn't been before. */
  portrait(id: string, size: number): string;
  /** Everyone's picture without a stall: one a frame once the scene is ready, each handed to `got` as it's done. */
  portraits(size: number, got: (id: string, url: string) => void): void;
  frame(now: number, sky: Sky, bodies: readonly Body[]): void;
  stats(): Stats;
  dispose(): void;
}

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  /** Fewer moving parts for people who ask for less motion. */
  calm: boolean;
  /** Called when the reader drags or zooms, so the page can stop following. */
  onMoved(): void;
}

export type MakeScene = (options: SceneOptions) => Scene;
