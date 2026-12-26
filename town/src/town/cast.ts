// The people of Little Neap: who they are, what they are to each other, and what happened before
// day one. Times run 0 to 1439; where `until` or `sleep` is the smaller number, it is past midnight.
// Portraits, hooks and `what` in TIES can be shown to anyone watching. WANTS and any PAST marked
// secret give answers away. Hooks tell the watcher more than most neighbours know.

import type { Person } from "./people.ts";

/** Reads from a's side: a is `what` to b. */
export interface Tie { a: string; b: string; what: string; ab: number; ba: number; sparkAb?: number; sparkBa?: number }
export interface Past { id: string; daysAgo: number; who: string[]; said: string; about: string; knows: string[]; secret?: boolean; weight: number }
export interface Owed { from: string; to: string; coins: number; daysAgo: number }
export interface Want { kind: "save" | "mend" | "court" | "win" | "finish" | "find" | "learn" | "leave"; who?: string; coins?: number; what: string }

export const PEOPLE: Person[] = [
  {
    id: "bastjan", name: "Bastjan Zerafa", short: "Bastjan", age: 47, they: "he",
    job: "baker", work: "bakery", home: "bakery",
    portrait: "Weighs everything twice and says most things once.",
    hook: "People have stopped finishing his bread. He has asked why, and been told it's as good as ever.",
    voice: "Orders and demands, short, with the front of the sentence missing, like a man whose hands are full. Notices what people leave on the plate, and won't say please or explain himself.",
    sample: [
      "Shut the door. There's dough up.",
      "Half a loaf, yours. Eat it today. Don't put it in a tin.",
      "Left the crust. You never leave the crust. What was wrong with it?",
    ],
    temper: { warmth: 45, fire: 70, talk: 20, nerve: 55, order: 95 },
    loves: ["a scale that balances", "the hour before anyone else is up", "a clean plate"],
    hates: ["being told something is fine", "open doors", "anything after nine at night"],
    wake: 240, sleep: 1200, from: 255, until: 780, off: 6,
    haunts: ["quay", "green"],
    tasks: [
      { doing: "splitting kindling for the oven", outside: true, pose: "hammer" },
      { doing: "carrying the bread trays over to the Slack Rope", at: "tavern", outside: true, pose: "carry" },
      { doing: "sweeping flour off the step", outside: true, pose: "sweep" },
      { doing: "fetching a sack down from the mill", at: "mill", outside: true, pose: "carry" },
      { doing: "knocking back the second batch", outside: false, pose: "work" },
    ],
    look: {
      height: 0.98, girth: 1.28, skin: "#c4946a", hair: "bald", hairColor: "#2b211c", beard: "moustache",
      top: "#e6dcc6", bottom: "#5a4a3e", over: "apron", overColor: "#f6f2e8", prop: "basket",
    },
  },
  {
    id: "selim", name: "Selim Haddow", short: "Selim", age: 52, they: "he",
    job: "innkeeper", work: "tavern", home: "tavern",
    portrait: "Knows what everyone drinks, what everyone owes, and when to be looking the other way.",
    hook: "The whole town calls him a friend. He has been offered good money to sell up and leave them, and only the clerk knows.",
    voice: "Easy, unhurried, always your name and always a question back, so that you leave having told him everything and learnt nothing. Alone, or cornered, he turns flat and exact about what people are worth to him.",
    sample: [
      "Sit down, Wilmot, you look as though the hill won today, and I've kept you the chair that doesn't rock.",
      "Now that is interesting, and what did she say when you told her?",
      "Of course I'm fond of them. They come in, they pay, and at midnight they go home.",
    ],
    temper: { warmth: 22, fire: 10, talk: 30, nerve: 50, order: 72 },
    loves: ["an empty room with the chairs up", "winning at cards", "his own company"],
    hates: ["being confided in", "singing", "the question 'and how are you?'"],
    wake: 570, sleep: 75, from: 660, until: 30, off: 0,
    haunts: ["lookout", "beach"],
    tasks: [
      { doing: "rolling a barrel round from the quay", outside: true, pose: "carry" },
      { doing: "chalking up what's for supper", outside: true, pose: "work" },
      { doing: "leaning in the doorway asking after people's knees", outside: true, pose: "lean" },
      { doing: "drying glasses and listening", outside: false, pose: "work" },
      { doing: "winding the gramophone so nobody will sing", outside: false, pose: "stand" },
    ],
    look: {
      height: 1.06, girth: 1.05, skin: "#b57f55", hair: "sidepart", hairColor: "#33302f", beard: "goatee",
      top: "#8c2f39", bottom: "#38343d", over: "waistcoat", overColor: "#26242c",
    },
  },
  {
    id: "nekane", name: "Nekane Arrizu", short: "Nekane", age: 51, they: "she",
    job: "fisher", work: "netloft", home: "cot5",
    portrait: "Has the boat for the early tide, and has never rounded a number in her life.",
    hook: "She says the light went out on the night of the wreck. Her brother was in the same boat and swore it didn't, and she hasn't spoken to him since.",
    voice: "Speaks as if under oath: full sentences, times, counts, who stood where. Puts right one word of yours before she answers, and never jokes.",
    sample: [
      "It wasn't 'about ten'. It went dark at eight minutes to, and it was dark until seventeen minutes past.",
      "I didn't say he was a bad man. I said he was a liar, and I said it once, to his face.",
      "Fourteen cod, two of them small. You may write down fourteen.",
    ],
    temper: { warmth: 35, fire: 74, talk: 42, nerve: 86, order: 84 },
    loves: ["her watch", "being proved right in writing", "a flat sea at five in the morning"],
    hates: ["the hall clock", "'more or less'", "tangled gear left by somebody else"],
    wake: 300, sleep: 1260, from: 330, until: 840, off: 0,
    haunts: ["smithy", "lookout"],
    tasks: [
      { doing: "counting fish into boxes, out loud", at: "quay", outside: true, pose: "work" },
      { doing: "mending the tear her brother left in the net", outside: true, pose: "sit" },
      { doing: "scraping weed off the hull", at: "quay", outside: true, pose: "kneel" },
      { doing: "chalking up the catch and the minute it was landed", outside: true, pose: "stand" },
    ],
    look: {
      height: 0.94, girth: 0.92, skin: "#d6a27a", hair: "crop", hairColor: "#6d6a68", hat: "beanie", hatColor: "#a8352c",
      top: "#1d2f4b", bottom: "#4a4f55", prop: "watch",
    },
  },
  {
    id: "koldo", name: "Koldo Arrizu", short: "Koldo", age: 55, they: "he",
    job: "fisher", work: "quay", home: "cot1",
    portrait: "Has the boat for the late tide. It's the same boat his sister had out that morning.",
    hook: "Eight months ago he wrote to his sister to say why he did it. He thinks her silence is the answer.",
    voice: "Comes at things sideways, by way of the wind or the bait, in scraps that stop just before the point. Talks to whatever he's holding, and runs himself down before anyone else can.",
    sample: [
      "Wind's dropping. Saw her go by just now, my sister. New boots, I think. Anyhow.",
      "There was a thing I meant to ask you. No, it's gone. It'll have been about fish.",
      "Oh, I'm no use at that. I just hold the rope till somebody tells me to let go.",
    ],
    temper: { warmth: 86, fire: 14, talk: 32, nerve: 28, order: 38 },
    loves: ["a second supper", "other people's dogs", "sitting up with the light on a clear night"],
    hates: ["being thanked", "raised voices", "two o'clock, when the boat changes hands"],
    wake: 480, sleep: 1410, from: 810, until: 1260, off: 1,
    haunts: ["beach", "tavern", "boatyard"],
    tasks: [
      { doing: "baiting lines on the quay wall", outside: true, pose: "sit" },
      { doing: "fishing off the end of the quay to put off going out", outside: true, pose: "fish" },
      { doing: "hanging the nets to dry, not very straight", at: "netloft", outside: true, pose: "hold" },
      { doing: "coiling rope his sister will coil again", outside: true, pose: "kneel" },
    ],
    look: {
      height: 1.02, girth: 1.3, skin: "#c98f66", hair: "tuft", hairColor: "#4b3a30", beard: "full", hat: "souwester", hatColor: "#e3b32c",
      top: "#77868c", bottom: "#4d4437", over: "oilskin", overColor: "#d9a521", prop: "net",
    },
  },
  {
    id: "femke", name: "Femke Tolsma", short: "Femke", age: 29, they: "she",
    job: "boatbuilder", work: "boatyard", home: "cot2",
    portrait: "Builds a beautiful boat, eventually.",
    hook: "She has promised four people Tuesday. There's something under a sail at the back of the yard, and she talks very fast when anyone looks at it.",
    voice: "Quick and sunny, one clause hitched to the next with 'and', always about to finish. When cornered she offers you coffee and asks about your roof.",
    sample: [
      "Tuesday, Tuesday for certain, she only wants her paint, and have you seen what I've done with the stern?",
      "Don't go round there, it's all wet varnish, come and have a coffee and tell me about your chimney.",
      "I wasn't lying, I was being hopeful, and it's very nearly true by now.",
    ],
    temper: { warmth: 70, fire: 24, talk: 74, nerve: 66, order: 10 },
    loves: ["the first hour of a new job", "a fair curve", "being forgiven"],
    hates: ["calendars", "painting", "Gunvor being patient with her"],
    wake: 465, sleep: 1425, from: 570, until: 1110, off: 5,
    haunts: ["tavern", "quay", "green"],
    tasks: [
      { doing: "planing a plank for a boat that was due last month", outside: true, pose: "work" },
      { doing: "caulking a seam and whistling", outside: true, pose: "kneel" },
      { doing: "tying the sail down again at the back of the yard", outside: true, pose: "work" },
      { doing: "looking over a hull and promising a date", at: "quay", outside: true, pose: "stand" },
    ],
    look: {
      height: 1.0, girth: 0.96, skin: "#efc3a0", hair: "curls", hairColor: "#c4652d", hat: "beret", hatColor: "#2f4858",
      top: "#3a9a8e", bottom: "#b0602c", over: "overalls", overColor: "#b0602c", prop: "pipe",
    },
  },
  {
    id: "gunvor", name: "Gunvor Raske", short: "Gunvor", age: 45, they: "she",
    job: "smith", work: "smithy", home: "cot3",
    portrait: "Will mend it, and will tell you how you broke it.",
    hook: "She asked her husband to come and live with her again. He said \"Thursday\", and she hasn't liked to ask him what he meant.",
    voice: "Silent for days, then the whole of it at once, slow and finished, without a contraction or a softener. Notices how things are made and where they will give.",
    sample: [
      "I have thought about what you said on Sunday. You were right about the hinge and wrong about my husband.",
      "This will hold. The last one would have held too, if you had not hit it with a boat.",
      "He talks from the moment he wakes. Now my house is quiet, and I do not like it as much as I said I would.",
    ],
    temper: { warmth: 60, fire: 28, talk: 6, nerve: 36, order: 80 },
    loves: ["cold mornings", "a job done once", "the sound of Ousmane telling a story in another room"],
    hates: ["the loom", "being hurried", "asking twice"],
    wake: 360, sleep: 1290, from: 420, until: 1020, off: 6,
    haunts: ["green", "lookout", "quay"],
    tasks: [
      { doing: "shoeing the farm's horse", outside: true, pose: "kneel" },
      { doing: "straightening an anchor", outside: true, pose: "hammer" },
      { doing: "fitting irons to a hull she hasn't been paid for", at: "boatyard", outside: true, pose: "hammer" },
      { doing: "rehanging a lamp bracket", at: "square", outside: true, pose: "work" },
      { doing: "drawing out a hinge at the anvil", outside: false, pose: "hammer" },
    ],
    look: {
      height: 1.15, girth: 1.18, skin: "#f0c9ae", hair: "braid", hairColor: "#d8c08a", hat: "headscarf", hatColor: "#c9482f",
      top: "#565b66", bottom: "#2f3036", over: "apron", overColor: "#6e4527", prop: "hammer",
    },
  },
  {
    id: "idwal", name: "Idwal Prosser", short: "Idwal", age: 78, they: "he",
    job: "miller", work: "mill", home: "mill",
    portrait: "Up and down the mill's ladders all day at seventy-eight, and he doesn't want a hand with that.",
    hook: "His new millstones went down with the coaster and nobody will pay for them. He is grinding on the old pair, under a roof he won't let anyone look at.",
    voice: "Loud from a life beside the stones; starts in the middle, wanders off through your grandparents, and arrives at a small insult. Any question is an accusation and gets one back.",
    sample: [
      "Your grandfather stood there, just there, telling me my business, and he'd one boot on the wrong foot at the time.",
      "Leak, what leak, that's dripped since before you were thought of and it never hurt a soul, you ask anybody, only they're dead.",
      "Sixty-one years I've ground for this town, day and night when there was wind, and what have I had for it, I've had a card.",
    ],
    temper: { warmth: 26, fire: 82, talk: 60, nerve: 70, order: 30 },
    loves: ["a steady westerly", "an argument with somebody younger", "being called on and not asked if he's managing"],
    hates: ["doctors", "offers of help", "Thirza Rundle's opinion of anything"],
    wake: 315, sleep: 1245, from: 390, until: 1050, off: 6,
    haunts: ["lookout", "tavern", "square"],
    tasks: [
      { doing: "hauling a sack up on the hoist", outside: true, pose: "work" },
      { doing: "spreading damp sacks along the wall and hoping nobody comes by", outside: true, pose: "kneel" },
      { doing: "standing in the yard glaring at the roof", outside: true, pose: "stand" },
      { doing: "dressing the old stones with a chisel", outside: false, pose: "hammer" },
    ],
    look: {
      height: 0.88, girth: 0.84, skin: "#e6b496", hair: "tuft", hairColor: "#f1eee8", beard: "full", hat: "flatcap", hatColor: "#8b836d",
      top: "#b5a57a", bottom: "#6b6353", over: "cardigan", overColor: "#7f8b5f", prop: "cane",
    },
  },
  {
    id: "thirza", name: "Thirza Rundle", short: "Thirza", age: 67, they: "she",
    job: "farmer and orchardist", work: "farm", home: "farm",
    portrait: "Wheat, barley, forty apple trees, and a goose that has bitten the mayor twice.",
    hook: "There's a letter in her dresser that isn't hers. Handing it over would mend one family and shame the only man who walks up to see her.",
    voice: "Sarcasm first and the kindness a good while after, disguised as a complaint about a basket. Prices everything, looks at your shoes, and says 'I suppose' when she means you're a fool.",
    sample: [
      "Oh, come to help, have you? In those shoes.",
      "I don't want thanking, I want the basket back.",
      "I suppose it rained on my wheat inside his mill, did it, and I suppose that's my doing as well.",
    ],
    temper: { warmth: 32, fire: 64, talk: 22, nerve: 80, order: 76 },
    loves: ["a knock at the door, though she'd deny it", "a straight furrow", "the russets by the north wall"],
    hates: ["Idwal Prosser", "fines", "people who come up the hill for the view"],
    wake: 285, sleep: 1230, from: 315, until: 1080, off: 6,
    haunts: ["orchard", "field"],
    tasks: [
      { doing: "digging over the top end", at: "field", outside: true, pose: "dig" },
      { doing: "cutting out dead wood", at: "orchard", outside: true, pose: "work" },
      { doing: "putting stones back on the field wall", at: "field", outside: true, pose: "carry" },
      { doing: "having words with the goose", outside: true, pose: "stand" },
      { doing: "stacking parcels in the back room without opening them", outside: false, pose: "carry" },
    ],
    look: {
      height: 0.95, girth: 1.2, skin: "#d08e69", hair: "bun", hairColor: "#a9a196", hat: "straw", hatColor: "#dcc27a",
      top: "#7f8f3a", bottom: "#5d4330", skirt: true, over: "shawl", overColor: "#9c4a33", prop: "goose",
    },
  },
  {
    id: "ewart", name: "Ewart Pettifer", short: "Ewart", age: 59, they: "he",
    job: "shopkeeper", work: "store", home: "store",
    portrait: "Sells everything from lamp oil to lace, and apologises for the price of all of it.",
    hook: "Since the wreck he has stopped asking anyone to pay what they owe him. Nobody has asked him why.",
    voice: "Over-polite, hedged and apologetic, forever taking back the end of his own sentence. Bad news comes out in the passive, as if it had happened in another shop.",
    sample: [
      "There's no hurry for it, none at all, whenever it suits, or, well, if it doesn't suit, then not.",
      "I'm so sorry, it does seem to have gone up, though I could perhaps manage the old price if nothing were said.",
      "The light? Oh, I only supply the, that is, one supplies all sorts. Was it just the soap?",
    ],
    temper: { warmth: 64, fire: 8, talk: 46, nerve: 9, order: 86 },
    loves: ["new string", "a full shelf seen from the door", "being called a decent man"],
    hates: ["foghorns", "raised eyebrows", "walking past the lighthouse"],
    wake: 390, sleep: 1320, from: 480, until: 1080, off: 6,
    haunts: ["square", "green"],
    tasks: [
      { doing: "setting out brooms and buckets in order of size", outside: true, pose: "carry" },
      { doing: "checking a delivery off against his list", at: "quay", outside: true, pose: "read" },
      { doing: "leaving a box of groceries at the lighthouse door", at: "light", outside: true, pose: "carry" },
      { doing: "washing the shop window", outside: true, pose: "work" },
      { doing: "opening the ledger and shutting it again", outside: false, pose: "read" },
    ],
    look: {
      height: 0.97, girth: 1.1, skin: "#f3d2bb", hair: "crop", hairColor: "#b9b2a8", hat: "bowler", hatColor: "#3a3431",
      top: "#bcd0dc", bottom: "#4b4b52", over: "apron", overColor: "#3f6b4a", glasses: true,
    },
  },
  {
    id: "dervla", name: "Dervla Quane", short: "Dervla", age: 36, they: "she",
    job: "editor of The Morning Tide", work: "press", home: "press",
    portrait: "Writes, sets, prints and folds The Morning Tide, and gets the blame for what's in it.",
    hook: "She has set the story of the wreck in type four times and broken it up again each time. It would ruin somebody, and she isn't sure she has the right somebody.",
    voice: "Asks a short plain question, then waits longer than is comfortable. Strips the adjectives out of whatever you tell her and hands it back drier.",
    sample: [
      "Who told you that? And who told them?",
      "It's a good story. Which half of it happened?",
      "I can print that you said it. I can't print that it's so.",
    ],
    temper: { warmth: 50, fire: 38, talk: 56, nerve: 76, order: 58 },
    loves: ["a second witness", "the smell of wet ink", "launchings, even late ones"],
    hates: ["'you didn't hear it from me'", "poems sent in by readers", "being asked if she's courting"],
    wake: 495, sleep: 30, from: 780, until: 1395, off: 5,
    haunts: ["quay", "boatyard", "tavern"],
    tasks: [
      { doing: "asking who saw it and from where", at: "quay", outside: true, pose: "stand" },
      { doing: "pasting today's paper up on the board", at: "square", outside: true, pose: "work" },
      { doing: "pegging wet sheets out by the door", outside: true, pose: "hold" },
      { doing: "setting tomorrow's front page", outside: false, pose: "work" },
    ],
    look: {
      height: 1.03, girth: 0.88, skin: "#f5d8c6", hair: "bob", hairColor: "#1f1c22",
      top: "#c2502e", bottom: "#33343d", over: "cardigan", overColor: "#474a57",
    },
  },
  {
    id: "wilmot", name: "Wilmot Baptiste", short: "Wilmot", age: 63, they: "he",
    job: "postie", work: "press", home: "cot4",
    portrait: "Walks every letter to its door. He was issued a bicycle, and nobody has seen him sit on it.",
    hook: "The town is giving him a barometer for forty years without losing a letter. He has lost one.",
    voice: "Tells everything in the order he walked it, door by door, with the gradients. Genial and long-winded, one foot already pointing down the lane, until post is mentioned, and then he's suddenly brief.",
    sample: [
      "I'd got as far as the forge when I heard it, and by the time I'd done Upper Row I'd had it twice more, the other way about.",
      "Nothing for you today, but it's only the one hill, and I was as good as passing.",
      "Forty years, eighty-one pairs of boots, and never a letter, well. Every dog in the place knows my step.",
    ],
    temper: { warmth: 76, fire: 12, talk: 84, nerve: 24, order: 78 },
    loves: ["dry socks", "news with a name in it", "the bench at the end of the round"],
    hates: ["wind on the farm path", "speeches about himself", "the bicycle"],
    wake: 330, sleep: 1290, from: 375, until: 870, off: 6,
    haunts: ["tavern", "square", "orchard"],
    tasks: [
      { doing: "taking the letters along Upper Row", at: "cot3", outside: true, pose: "carry" },
      { doing: "handing over another parcel at the farm", at: "farm", outside: true, pose: "carry" },
      { doing: "looking along the hedge for something he won't name", at: "field", outside: true, pose: "kneel" },
      { doing: "walking out to the point with one postcard", at: "light", outside: true, pose: "carry" },
      { doing: "sorting the mail boat's bag", outside: false, pose: "work" },
    ],
    look: {
      height: 1.17, girth: 0.86, skin: "#5a3927", hair: "crop", hairColor: "#dcd8d2", beard: "moustache", hat: "peaked", hatColor: "#23457a",
      top: "#4279bd", bottom: "#2c3a52", prop: "satchel",
    },
  },
  {
    id: "yetunde", name: "Dr Yetunde Macfoy", short: "Yetunde", age: 41, they: "she",
    job: "doctor", work: "clinic", home: "clinic",
    portrait: "Came for a year, five years ago, and is paid mostly in eggs.",
    hook: "Every morning she tells Bastjan his bread is perfect. She's the only one who knows why he has to ask.",
    voice: "Brisk and rude in a way people find comforting: verdict, instruction, next. Frank about anybody's insides but her own, and makes a joke the moment a question gets near her.",
    sample: [
      "You're not dying, you're sixty. Put your shirt on.",
      "Two at night, none with drink, and stop showing people your foot.",
      "Thirty-one eggs this week. I passed examinations for this.",
    ],
    temper: { warmth: 68, fire: 54, talk: 12, nerve: 44, order: 28 },
    loves: ["cards, badly", "swimming in weather she'd forbid a patient to", "the bakery at a quarter past six"],
    hates: ["eggs", "'I didn't like to bother you'", "keeping other people's secrets well"],
    wake: 360, sleep: 1380, from: 525, until: 1020, off: 3,
    haunts: ["bakery", "tavern", "beach"],
    tasks: [
      { doing: "going up to listen to Idwal's chest whether he likes it or not", at: "mill", outside: true, pose: "stand" },
      { doing: "bandaging a hand on the quay", at: "quay", outside: true, pose: "kneel" },
      { doing: "airing blankets by the surgery door", outside: true, pose: "hold" },
      { doing: "seeing somebody who says it's nothing", outside: false, pose: "sit" },
    ],
    look: {
      height: 1.05, girth: 1.02, skin: "#4b2d20", hair: "topknot", hairColor: "#17120f",
      top: "#cf5f86", bottom: "#3d4b5c", skirt: true, over: "coat", overColor: "#ece6da", prop: "bag",
    },
  },
  {
    id: "zdenka", name: "Zdenka Holub", short: "Zdenka", age: 54, they: "she",
    job: "librarian", work: "library", home: "cot6",
    portrait: "Remembers what you borrowed in what year, and the state it came back in.",
    hook: "An unsigned love letter came back inside a library book, and she means to find out whose it is. She has asked nearly everyone except the man she shares a house with.",
    voice: "Long, level, beautifully built sentences with the blade in the last clause. Reasons like a detective about other people's hearts and misses anything to do with her own.",
    sample: [
      "This was lent to you as a book and has come back as a plate.",
      "I have ruled out the miller, who cannot spell 'ardent', and Ewart, who would have enclosed a receipt.",
      "He gave the council the date before he had mentioned it to me, which is most of what you need to know about Joaquim.",
    ],
    temper: { warmth: 30, fire: 44, talk: 66, nerve: 56, order: 90 },
    loves: ["a deduction", "silence with other people in it", "the better of the two kettles"],
    hates: ["turned-down corners", "jam", "being told she'd have made a good wife"],
    wake: 435, sleep: 1350, from: 600, until: 1110, off: 0,
    haunts: ["green", "library", "lookout"],
    tasks: [
      { doing: "shaking out returned books on the step to see what falls", outside: true, pose: "hold" },
      { doing: "reading in the doorway under the sign that says closed", outside: true, pose: "read" },
      { doing: "calling in an overdue book in person", at: "clinic", outside: true, pose: "stand" },
      { doing: "comparing handwriting in the borrowers' register", outside: false, pose: "read" },
    ],
    look: {
      height: 1.1, girth: 0.82, skin: "#eac39f", hair: "bun", hairColor: "#8d7f73",
      top: "#3f7355", bottom: "#4c4058", skirt: true, over: "cardigan", overColor: "#7a5270", glasses: true, prop: "book",
    },
  },
  {
    id: "ratna", name: "Ratna Sayre", short: "Ratna", age: 19, they: "she",
    job: "lighthouse keeper", work: "light", home: "light",
    portrait: "Up all night, asleep by nine, and out of practice at conversation.",
    hook: "One after another, she is taking out every library book she has ever had out before. She isn't reading them.",
    voice: "Begins halfway through a thought she's been having since three in the morning, goes fast, and stops dead. Asks large odd questions, and can't bear sympathy.",
    sample: [
      "Do you count things? I count the ships. Then I count the gaps where there isn't one.",
      "Is this too loud? I haven't said anything since yesterday.",
      "Don't be nice about it. Everybody keeps being nice about it.",
    ],
    temper: { warmth: 50, fire: 60, talk: 18, nerve: 78, order: 46 },
    loves: ["fog, because she's needed", "hot food somebody else cooked", "the hour after she wakes"],
    hates: ["being called a poor girl", "the sound of an empty lamp", "visitors with notebooks"],
    wake: 960, sleep: 540, from: 1080, until: 435, off: 1,
    haunts: ["library", "beach", "quay"],
    tasks: [
      { doing: "watching the bar from the rocks", outside: true, pose: "stand" },
      { doing: "carrying oil across from the landing", outside: true, pose: "carry" },
      { doing: "holding a lantern up for a late boat", outside: true, pose: "wave" },
      { doing: "trimming the lamp, then checking it, then checking it", outside: false, pose: "work" },
      { doing: "writing up the log", outside: false, pose: "read" },
    ],
    look: {
      height: 0.91, girth: 0.86, skin: "#a66c45", hair: "long", hairColor: "#1a1514",
      top: "#e8843c", bottom: "#3f4a4f", over: "cape", overColor: "#27485e", prop: "lantern",
    },
  },
  {
    id: "ousmane", name: "Ousmane Delorme", short: "Ousmane", age: 49, they: "he",
    job: "weaver and tailor", work: "weavers", home: "weavers",
    portrait: "Cuts a fine coat, and lets out every story an inch or two.",
    hook: "For years he has told the town he once won a cup for rowing. There was no cup, and he's been put down to row in the harbour race.",
    voice: "Plays to the whole room even when there's one of you: rising numbers, dropped names, himself quoted admiringly. Sees your clothes before your face and can't leave either alone.",
    sample: [
      "Who cut you that coat? No, don't tell me, the man has suffered enough. Turn round.",
      "There were forty people there, fifty, and not one of them would look at him, and I said to myself, Ousmane, remember this.",
      "My wife says I exaggerate. My wife, who has lifted a horse.",
    ],
    temper: { warmth: 58, fire: 52, talk: 96, nerve: 32, order: 64 },
    loves: ["an audience", "good buttons", "being looked at by Gunvor when he's pretending not to notice"],
    hates: ["ready-made coats", "rowing", "a story told better by somebody else"],
    wake: 480, sleep: 1395, from: 585, until: 1065, off: 2,
    haunts: ["tavern", "square"],
    tasks: [
      { doing: "pinning a hem on somebody in the doorway", outside: true, pose: "kneel" },
      { doing: "hanging dyed wool out to dry", outside: true, pose: "hold" },
      { doing: "wearing a customer's new coat round the square", at: "square", outside: true, pose: "stand", roam: true },
      { doing: "rinsing fleeces in the shallows", at: "beach", outside: true, pose: "kneel" },
      { doing: "working the loom at full clatter", outside: false, pose: "work" },
    ],
    look: {
      height: 1.12, girth: 0.92, skin: "#3c251b", hair: "crop", hairColor: "#141010", hat: "widebrim", hatColor: "#3b2947",
      top: "#74428c", bottom: "#2d2838", over: "waistcoat", overColor: "#cf9f3d", prop: "tape",
    },
  },
  {
    id: "joaquim", name: "Joaquim Quintal", short: "Joaquim", age: 57, they: "he",
    job: "mayor and clerk", work: "hall", home: "cot6",
    portrait: "Mayor because nobody else stood, and clerk because somebody had to write it down.",
    hook: "He was going to marry Zdenka once. The engagement ended, the lease didn't, and they have shared the Long House for twenty-six years.",
    voice: "Talks like minutes being taken, in numbered points and two official capacities, careful to be fair to everyone absent. When something matters to him the grammar goes and he says one short true thing.",
    sample: [
      "Speaking as mayor I'm delighted, and speaking as clerk I have to ask if you applied.",
      "There are two points. The first is that it isn't permitted, and the second is that I didn't see it.",
      "I believe she's in. One hears the kettle. We have separate kettles.",
    ],
    temper: { warmth: 72, fire: 18, talk: 36, nerve: 18, order: 92 },
    loves: ["a matter closed", "winding the hall clock", "the light under Zdenka's door"],
    hates: ["the goose", "being asked for the correct time", "knowing things in confidence"],
    wake: 405, sleep: 1335, from: 510, until: 1020, off: 6,
    haunts: ["green", "square", "lookout"],
    tasks: [
      { doing: "pinning up a notice about the goose", at: "square", outside: true, pose: "work" },
      { doing: "sweeping the hall steps himself", outside: true, pose: "sweep" },
      { doing: "measuring a hole in the quay", at: "quay", outside: true, pose: "kneel" },
      { doing: "setting the hall clock by somebody else's watch", outside: true, pose: "stand" },
      { doing: "writing to himself as mayor, from himself as clerk", outside: false, pose: "sit" },
    ],
    look: {
      height: 0.93, girth: 1.02, skin: "#87573a", hair: "sidepart", hairColor: "#5b5450", beard: "sideburns", hat: "tophat", hatColor: "#1f2024",
      top: "#d8c14f", bottom: "#46423f", over: "coat", overColor: "#2f4a3c",
    },
  },
];

export const TIES: Tie[] = [
  // Blood, marriage and leases
  { a: "nekane", b: "koldo", what: "sister; they share a boat and not a word", ab: -45, ba: 72 },
  { a: "gunvor", b: "ousmane", what: "wife of nine years, in two houses", ab: 84, ba: 70, sparkAb: 72, sparkBa: 50 },
  { a: "joaquim", b: "zdenka", what: "once engaged to her, still on the lease", ab: 82, ba: 24, sparkAb: 80, sparkBa: 14 },

  // Things nobody has said aloud
  { a: "yetunde", b: "bastjan", what: "his doctor, and his first customer every morning", ab: 70, ba: 46, sparkAb: 72, sparkBa: 22 },
  { a: "dervla", b: "femke", what: "writes up all her launchings, however late", ab: 54, ba: 46, sparkAb: 64, sparkBa: 26 },

  // The wreck
  { a: "koldo", b: "ratna", what: "minds the light on her night off", ab: 66, ba: -12 },
  { a: "nekane", b: "ratna", what: "told the enquiry her light was out", ab: -28, ba: 34 },
  { a: "ewart", b: "ratna", what: "sends her more groceries than she pays for", ab: 48, ba: 20 },
  { a: "joaquim", b: "ratna", what: "the nearest thing in town to her employer", ab: 52, ba: 16 },
  { a: "dervla", b: "ratna", what: "has asked her four times for an interview", ab: 42, ba: -22 },
  { a: "dervla", b: "nekane", what: "old friend who wouldn't print her word alone", ab: 60, ba: 18 },
  { a: "joaquim", b: "nekane", what: "in charge of the clock that let her down", ab: 30, ba: -42 },
  { a: "femke", b: "idwal", what: "salvaged the wreck his stones went down in", ab: 34, ba: 44 },

  // Flour
  { a: "thirza", b: "idwal", what: "grows his wheat; each says the other got it wet", ab: -72, ba: -58 },
  { a: "idwal", b: "bastjan", what: "has milled his flour for twenty years", ab: 30, ba: 56 },
  { a: "bastjan", b: "thirza", what: "bakes what she grows", ab: 28, ba: 24 },
  { a: "yetunde", b: "idwal", what: "the doctor he shouts at", ab: 48, ba: -16 },

  // Post
  { a: "thirza", b: "wilmot", what: "orders parcels, and he carries them up", ab: 66, ba: 36 },
  { a: "koldo", b: "wilmot", what: "asks him whether there's anything from his sister", ab: 52, ba: 41 },
  { a: "wilmot", b: "ratna", what: "walks out to see her, post or no post", ab: 57, ba: 39 },
  { a: "joaquim", b: "wilmot", what: "old friend, and writing the speech", ab: 64, ba: 60 },
  { a: "ousmane", b: "wilmot", what: "swaps news with him, and pads it", ab: 62, ba: 48 },
  { a: "gunvor", b: "wilmot", what: "lives next door to him", ab: 37, ba: 53 },

  // Trade
  { a: "ousmane", b: "ewart", what: "losing trade to his ready-made coats", ab: -48, ba: 10 },
  { a: "idwal", b: "ewart", what: "has run up most of a year at his shop", ab: 5, ba: 43 },
  { a: "ewart", b: "dervla", what: "takes the back page of her paper every week", ab: 38, ba: 25 },
  { a: "bastjan", b: "ewart", what: "neighbour across the square", ab: -14, ba: 33 },
  { a: "femke", b: "gunvor", what: "neighbour; owes her for ironwork", ab: 59, ba: 21 },
  { a: "femke", b: "koldo", what: "borrows his back when there's lifting", ab: 50, ba: 55 },
  { a: "femke", b: "nekane", what: "keeps the old boat's hull sound for her", ab: 44, ba: 29 },
  { a: "femke", b: "ousmane", what: "put him down to row in the harbour race", ab: 46, ba: 35 },
  { a: "gunvor", b: "thirza", what: "mends her plough and is paid in apples", ab: 54, ba: 61 },
  { a: "gunvor", b: "nekane", what: "keeps a stool for her at the forge", ab: 49, ba: 58 },

  // Books and paper
  { a: "zdenka", b: "ratna", what: "lends her books, and has begun to wonder", ab: 45, ba: 27 },
  { a: "zdenka", b: "dervla", what: "sends her the paper back, corrected", ab: 26, ba: 37 },
  { a: "zdenka", b: "ousmane", what: "takes his news and believes half", ab: 17, ba: 45 },
  { a: "zdenka", b: "yetunde", what: "fined her for jam on a book", ab: -9, ba: 15 },
  { a: "yetunde", b: "dervla", what: "friend; supper most Saturdays", ab: 65, ba: 63 },
  { a: "joaquim", b: "thirza", what: "has fined her twice over the goose", ab: 23, ba: -35 },

  // Selim, whom everybody likes
  { a: "selim", b: "wilmot", what: "keeps his chair by the fire", ab: 14, ba: 80 },
  { a: "selim", b: "ousmane", what: "landlord, and best audience", ab: 4, ba: 77 },
  { a: "selim", b: "koldo", what: "the one he tells things to", ab: 11, ba: 71 },
  { a: "selim", b: "yetunde", what: "beats her at cards on Thursdays", ab: 19, ba: 59 },
  { a: "selim", b: "femke", what: "laughs at her excuses", ab: 15, ba: 68 },
  { a: "selim", b: "joaquim", what: "gives him supper on council nights", ab: 9, ba: 56 },
  { a: "selim", b: "bastjan", what: "buys his bread for the inn", ab: 7, ba: 49 },
  { a: "selim", b: "thirza", what: "took the cider prize off her at the last fair", ab: 3, ba: 31 },
];

const EVERYONE = PEOPLE.map((p) => p.id);
const allBut = (...out: string[]) => EVERYONE.filter((id) => !out.includes(id));

export const PAST: Past[] = [
  // The wreck, in the order it happened. No one person has the whole of it.
  {
    id: "oil", daysAgo: 340, who: ["ewart"], about: "the lamp oil", weight: 96, secret: true, knows: ["ewart"],
    said: "Ewart found water in the lamp oil he had bought cheap, and sold it to the light all the same.",
  },
  {
    id: "wreck", daysAgo: 331, who: ["idwal", "ratna"], about: "the wreck", weight: 70, knows: allBut(),
    said: "The coaster Harriet Lamb ran onto the bar on a clear night with Idwal's new millstones aboard, and nobody paid him for them.",
  },
  {
    id: "asleep", daysAgo: 331, who: ["ratna"], about: "the light going out", weight: 92, secret: true, knows: ["ratna"],
    said: "Ratna fell asleep on watch, and woke to a dead lamp and a coaster on the bar.",
  },
  {
    id: "drums", daysAgo: 322, who: ["ewart"], about: "the two drums", weight: 58, secret: true, knows: ["ewart", "bastjan"],
    said: "Ewart rolled two drums across the square before five in the morning and came back from the quay without them.",
  },
  {
    id: "page", daysAgo: 316, who: ["ratna"], about: "the missing page", weight: 86, secret: true, knows: ["ratna"],
    said: "Ratna tore the true page out of the light's log and hid it in a library book, and the book went back with the page still in it.",
  },
  {
    id: "credit", daysAgo: 300, who: ["ewart"], about: "Ewart's ledger", weight: 32, knows: ["ewart", "idwal", "dervla", "selim", "wilmot", "femke", "ousmane"],
    said: "Ewart stopped asking people to pay what they owed at the shop.",
  },
  {
    id: "enquiry", daysAgo: 288, who: ["nekane", "koldo", "joaquim", "ratna"], about: "the enquiry", weight: 74, knows: allBut(),
    said: "Nekane told the Harbour Board the light had gone out and Koldo swore it never had, and the Board took his word because the hall clock she timed it by was slow.",
  },
  {
    id: "oath", daysAgo: 288, who: ["koldo", "nekane", "ratna"], about: "what Koldo swore", weight: 88, secret: true, knows: ["koldo", "nekane", "ratna"],
    said: "Koldo saw the light go out as plainly as Nekane did, and swore to the Board that it hadn't.",
  },
  {
    id: "type", daysAgo: 96, who: ["dervla", "nekane"], about: "the story Dervla didn't print", weight: 48, secret: true, knows: ["dervla", "wilmot"],
    said: "Dervla set Nekane's account of the wreck in type for the fourth time, and broke it up for the fourth time.",
  },
  {
    id: "stone", daysAgo: 11, who: ["femke", "koldo", "idwal"], about: "the millstone", weight: 72, knows: ["femke", "koldo"],
    said: "Femke and Koldo winched one of Idwal's millstones up off the bar at low water.",
  },
  {
    id: "price", daysAgo: 6, who: ["femke", "idwal", "koldo"], about: "what became of the millstone", weight: 80, secret: true, knows: ["femke"],
    said: "Femke told Koldo the millstone had gone back to Idwal, then asked a man off the mail boat what he would give her for it.",
  },
  {
    id: "closing", daysAgo: 37, who: ["joaquim", "ratna"], about: "the end of the light", weight: 90, secret: true, knows: ["joaquim", "selim"],
    said: "A man from the Harbour Board told Joaquim the light would be put out for good before the year was up, and Joaquim told nobody it concerned.",
  },

  // The brother's letter
  {
    id: "sorry", daysAgo: 244, who: ["koldo", "nekane"], about: "Koldo's letter", weight: 66, secret: true, knows: ["koldo", "selim"],
    said: "Koldo wrote to Nekane to say he was sorry and why he had done it, and got no answer.",
  },
  {
    id: "lost", daysAgo: 243, who: ["wilmot", "koldo", "nekane"], about: "the letter Wilmot lost", weight: 84, secret: true, knows: ["wilmot"],
    said: "Wilmot lost a letter from Koldo to Nekane in a gale on the farm path, and told nobody.",
  },
  {
    id: "dresser", daysAgo: 229, who: ["thirza", "wilmot", "koldo", "nekane"], about: "the letter in Thirza's dresser", weight: 85, secret: true, knows: ["thirza"],
    said: "Thirza found Koldo's letter to Nekane in her hedge, read it, and shut it in the dresser.",
  },
  {
    id: "barometer", daysAgo: 10, who: ["wilmot", "joaquim", "thirza", "ewart"], about: "the barometer", weight: 38, knows: allBut("ratna"),
    said: "The council voted Wilmot an engraved barometer for forty years without losing a letter, and Thirza was the last to put her hand up.",
  },

  // Bread
  {
    id: "fever", daysAgo: 118, who: ["bastjan", "yetunde"], about: "Bastjan's fever", weight: 82, secret: true, knows: ["bastjan", "yetunde"],
    said: "Bastjan had a fever that took his taste and smell and gave neither back, and he made Yetunde promise not to say.",
  },
  {
    id: "roof", daysAgo: 47, who: ["idwal"], about: "the mill roof", weight: 76, secret: true, knows: ["idwal"],
    said: "Rain came through the mill roof onto the wheat, and Idwal dried it off, ground it and sold it as sound.",
  },
  {
    id: "blame", daysAgo: 26, who: ["idwal", "thirza"], about: "the wet wheat", weight: 46, knows: allBut("bastjan", "ratna"),
    said: "Idwal told a full table at the Slack Rope that Thirza's wheat had come to him wet.",
  },
  {
    id: "sacking", daysAgo: 20, who: ["bastjan"], about: "the bread", weight: 62, secret: true, knows: allBut("bastjan", "ratna"),
    said: "Half the town agreed over supper that Bastjan's bread tasted of old sacking, and that somebody else ought to tell him.",
  },
  {
    id: "perfect", daysAgo: 14, who: ["yetunde", "bastjan"], about: "what Yetunde told Bastjan", weight: 64, secret: true, knows: ["yetunde", "bastjan"],
    said: "Bastjan asked Yetunde straight out what was wrong with his bread, and she told him it was as good as ever.",
  },

  // Hearts and houses
  {
    id: "engaged", daysAgo: 9490, who: ["joaquim", "zdenka"], about: "the engagement", weight: 34,
    knows: ["joaquim", "zdenka", "idwal", "thirza", "wilmot", "ewart", "nekane", "koldo", "ousmane", "selim"],
    said: "Zdenka broke off her engagement to Joaquim because he gave the council the date before he gave it to her, and neither of them would give up the lease.",
  },
  {
    id: "typed", daysAgo: 18, who: ["joaquim", "zdenka"], about: "who wrote the letter in the library book", weight: 74, secret: true, knows: ["joaquim"],
    said: "Joaquim typed Zdenka a love letter on the hall's machine, left out both their names, and handed it in at the reading room inside a book on drains.",
  },
  {
    id: "drains", daysAgo: 17, who: ["zdenka"], about: "the letter in the library book", weight: 50,
    knows: allBut("thirza", "ratna", "bastjan"),
    said: "Zdenka found an unsigned love letter in a book on drains and asked nearly everyone whose it was.",
  },
  {
    id: "thursday", daysAgo: 19, who: ["gunvor", "ousmane"], about: "what Gunvor asked Ousmane", weight: 64, secret: true, knows: ["gunvor"],
    said: "Gunvor asked Ousmane to come and live with her again, and he, hearing nothing over the loom, smiled and said \"Thursday\".",
  },
  {
    id: "cup", daysAgo: 2210, who: ["ousmane"], about: "Ousmane's rowing cup", weight: 44, secret: true, knows: ["ousmane", "gunvor"],
    said: "Ousmane told the Slack Rope he had once won a cup for rowing, and Gunvor, who knew there was no cup, let him.",
  },

  // Going
  {
    id: "brewery", daysAgo: 52, who: ["selim"], about: "the offer for the Slack Rope", weight: 80, secret: true, knows: ["selim", "joaquim"],
    said: "A brewery across the water offered Selim four hundred coins for the Slack Rope, and he asked for time to think.",
  },
  {
    id: "deposit", daysAgo: 58, who: ["nekane", "femke"], about: "Nekane's own boat", weight: 72, secret: true, knows: ["nekane", "femke"],
    said: "Nekane paid Femke thirty coins down on a boat of her own, so as to be done sharing with Koldo, and asked her to keep it quiet.",
  },
];

export const OWES: Owed[] = [
  { from: "idwal", to: "ewart", coins: 60, daysAgo: 295 },
  { from: "femke", to: "gunvor", coins: 45, daysAgo: 97 },
  // Flour. Idwal hasn't dared send the bill.
  { from: "bastjan", to: "idwal", coins: 34, daysAgo: 41 },
  { from: "yetunde", to: "selim", coins: 28, daysAgo: 23 },
  { from: "dervla", to: "ewart", coins: 22, daysAgo: 130 },
  { from: "selim", to: "thirza", coins: 9, daysAgo: 64 },
];

export const WANTS: Record<string, Want> = {
  bastjan: { kind: "win", what: "take the loaf prize at the fair for the tenth year running" },
  selim: { kind: "leave", what: "take the brewery's money and live somewhere nobody tells him things" },
  nekane: { kind: "save", coins: 90, what: "pay off a boat of her own" },
  koldo: { kind: "mend", who: "nekane", what: "get one word out of his sister, even a rude one" },
  femke: { kind: "finish", who: "nekane", what: "finish one boat by the day she said she would" },
  gunvor: { kind: "court", who: "ousmane", what: "ask her husband again, somewhere quieter" },
  idwal: { kind: "save", coins: 140, what: "buy a sound pair of stones before the old ones give out" },
  thirza: { kind: "win", what: "take the cider prize back from the Slack Rope" },
  ewart: { kind: "mend", who: "ratna", what: "make it up to Ratna without ever having to say what for" },
  dervla: { kind: "finish", what: "print the story of the wreck with the right name in it" },
  wilmot: { kind: "find", what: "find the letter he lost before they hand him the barometer" },
  yetunde: { kind: "learn", who: "bastjan", what: "learn to bake from Bastjan, and tell him the truth while his hands are busy" },
  zdenka: { kind: "find", what: "find out who wrote the letter in the library book, and to whom" },
  ratna: { kind: "find", what: "find the page she tore out of the log before somebody else borrows it" },
  ousmane: { kind: "win", what: "win the harbour race, or at least not be seen to come last" },
  joaquim: { kind: "court", who: "zdenka", what: "have Zdenka guess who wrote the letter, since he can't tell her" },
};
