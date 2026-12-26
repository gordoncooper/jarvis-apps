// How each kind of thing is told in one plain sentence, and how its doer would put it.

import type { Kind } from "./state.ts";

export interface Slots { a?: string; b?: string; place?: string; about?: string; thing?: string; coins?: number; said?: string; days?: number; news?: string; plan?: string }

export const fill = (text: string, slots: Slots): string =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(slots[key as keyof Slots] ?? ""));

/** Third person, past tense: what the paper, the gossip and the model are all given. */
export const TOLD: Partial<Record<Kind, string[]>> = {
  quarrel: ["{a} and {b} had words about {about} at {place}.", "{a} and {b} fell out over {about} at {place}."],
  madeup: ["{a} and {b} made it up over {about}.", "{a} said sorry to {b} about {about}, and {b} took it."],
  helped: ["{a} gave {b} a hand with {thing}.", "{a} turned up and helped {b} with {thing}."],
  letdown: ["{a} had promised {b} a hand with {thing}, and didn't come."],
  stoodup: ["{a} waited for {b} at {place}, and {b} didn't come."],
  met: ["{a} and {b} had {thing} together at {place}."],
  sheltered: ["{a} and {b} met for {thing}, and sat out the rain at {place} instead."],
  gave: ["{a} gave {b} {thing}."],
  lent: ["{a} lent {b} {coins} coins."],
  repaid: ["{a} paid {b} back {coins} coins."],
  dunned: ["{a} asked {b} for the {coins} coins owing."],
  letoff: ["{a} told {b} to forget the {coins} coins."],
  ill: ["{a} has taken to bed."],
  visited: ["{a} took {b} {thing} while {b} was in bed ill."],
  well: ["{a} is up and about again."],
  courting: ["{a} and {b} are walking out together."],
  refused: ["{a} told {b} how they felt, and {b} said no."],
  engaged: ["{a} and {b} are going to be married."],
  wed: ["{a} and {b} were married at {place}."],
  parted: ["{a} and {b} have parted."],
  won: ["{a} won {thing}."],
  festival: ["Little Neap kept {thing} at {place}."],
  council: ["The council voted to build {thing}."],
  begun: ["Work began on {thing}."],
  built: ["{thing} is finished."],
  whale: ["A whale came into the bay and lay off {place}."],
  balloon: ["A balloon came down at {place} with nobody in it."],
  fire: ["There was a chimney fire at {place}."],
  goose: ["Thirza's goose got loose and went for {a}."],
  marrow: ["An enormous marrow appeared at {place}, and nobody owns to it."],
  fiddler: ["A travelling fiddler played at {place}."],
  crate: ["A crate washed up at {place}, holding {thing}."],
  lights: ["There were green lights in the northern sky."],
  gale: ["A gale blew over Little Neap."],
  returned: ["{a} found a purse of {coins} coins and handed it in at the hall."],
  kept: ["{a} found a purse of {coins} coins and kept it."],
  snow: ["The first snow of the winter fell."],
  turned: ["{a} told {b} the truth about {about}."],
  swam: ["{a} went into the sea at the beach."],
  got: ["{a} managed at last to {thing}."],
  visitor: ["The visitor had a word with {a}."],
};

/** First person, for telling somebody about it oneself. */
export const MINE: Partial<Record<Kind, [byA: string, byB: string]>> = {
  quarrel: ["I had words with {b}. It was {about}.", "I had words with {a}. It was {about}."],
  madeup: ["I've made it up with {b}.", "I've made it up with {a}."],
  spoke: ["I spoke to {b}. After all this time.", "{a} spoke to me. After all this time."],
  helped: ["I gave {b} a hand with {thing}.", "{a} came and helped me with {thing}."],
  letdown: ["I should have helped {b} with {thing}, and I didn't.", "{a} said they'd help me with {thing}, and never came."],
  stoodup: ["I waited for {b} at {place}. Nobody came.", "I never went to meet {a}. I should have."],
  met: ["I had {thing} with {b}.", "I had {thing} with {a}."],
  sheltered: ["Met {b} for {thing}. It rained, so we sat it out at {place}.", "Met {a} for {thing}. It rained, so we sat it out at {place}."],
  gave: ["I gave {b} {thing}.", "{a} gave me {thing}."],
  lent: ["I lent {b} {coins} coins.", "{a} lent me {coins} coins."],
  repaid: ["I paid {b} back the {coins} coins.", "{a} paid me back my {coins} coins."],
  letoff: ["I told {b} to forget the money.", "{a} told me to forget the money."],
  returned: ["I found a purse of {coins} coins, and handed it in.", ""],
  kept: ["I found a purse of {coins} coins. I have it still.", ""],
  begun: ["We've made a start on {thing}.", "We've made a start on {thing}."],
  built: ["We've finished {thing}.", "We've finished {thing}."],
  dunned: ["I asked {b} for my money.", "{a} has asked me for the money."],
  ill: ["I was in bed with it.", ""],
  visited: ["I went to see {b}, who was ill.", "{a} came to see me when I was ill."],
  courting: ["I'm walking out with {b}.", "I'm walking out with {a}."],
  refused: ["I told {b} how I felt. It was no.", "{a} asked me, and I had to say no."],
  engaged: ["I'm to marry {b}.", "I'm to marry {a}."],
  wed: ["I'm married, you know. To {b}.", "I'm married, you know. To {a}."],
  parted: ["It's over, with {b}.", "It's over, with {a}."],
  won: ["I won {thing}.", ""],
  goose: ["That goose went for me.", ""],
  swam: ["I've been in the sea.", ""],
  got: ["I did it. I managed to {thing}.", ""],
  turned: ["I told {b} the truth about {about}.", "{a} told me the truth about {about}."],
};

/** How a diary puts it, when it isn't MINE: about other people, or a thing that befell the town. */
export const HEARD_WORDS: Record<"saw" | "heard", string[]> = {
  saw: ["Saw it myself: {said}", "{said} I was there.", "{said}"],
  heard: ["Heard from {b}: {said}", "{b} tells me: {said}", "{said} That's from {b}."],
};
