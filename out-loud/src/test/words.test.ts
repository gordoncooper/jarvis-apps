// What's said and what's heard: written answers into spoken words, answers into pieces, and speech into turns.
import { describe, expect, test } from "bun:test";
import { invites } from "../src/page/lines.js";
import { englishOf } from "../src/server/english.ts";
import { called, understand } from "../src/server/heard.ts";
import { createPieces } from "../src/server/pieces.ts";
import { plain, say } from "../src/server/say.ts";
import { isEcho } from "../src/page/talk.js";

test.each([
  ["It's 22:08.", "It's ten oh eight."],
  ["It's 10:08 pm.", "It's ten oh eight."],
  ["It's 9:00.", "It's nine o'clock."],
  ["Your train is at 14:30, or 5:45 pm.", "Your train is at half past two, or quarter to six in the afternoon."],
  ["At 9 a.m. The shop opens at 7:50.", "At nine in the morning. The shop opens at ten to eight."],
  ["Node node3 is at 61% and 71.5%.", "Node node three is at sixty-one percent and seventy-one and a half percent."],
  ["That's 11.52, about 11½.", "That's eleven point five two, about eleven and a half."],
  ["1,204 of them, 3.5 GB of 16GB.", "one thousand two hundred and four of them, three and a half gigabytes of sixteen gigabytes."],
  ["On 24 December 2026, or Dec 25th.", "On the twenty-fourth of December twenty twenty-six, or December the twenty-fifth."],
  ["$3.50, £1 or €1,200.", "three dollars fifty, one pound or one thousand two hundred euros."],
  ["-4°C, then 20-25 min at 180°C.", "minus four degrees, then twenty to twenty-five minutes at one hundred and eighty degrees."],
  ["1/2 a cup, 3/5 are up, the 3rd.", "half a cup, three out of five are up, the third."],
  ["5 x 3 = 15", "five times three is fifteen"],
  ["- **First** thing\n- Second `thing`\n", "First thing. Second thing"],
  ["## Lights\nSee [the guide](https://a.b/c).", "Lights. See the guide."],
  ["Go to https://www.example.com/a?b=1 😀", "Go to example dot com"],
  ["e.g. the hall — not the kitchen (upstairs).", "for example the hall, not the kitchen, upstairs."],
  ["Version v0.14.0 on 10.0.0.12.", "Version zero point fourteen point zero on one zero dot zero dot zero dot one two."],
  ["We open at 9 a.m. and close at 5 p.m. on weekdays.", "We open at nine in the morning and close at five in the afternoon on weekdays."],
  ["10am-5pm, or 9:00-17:30.", "ten in the morning to five in the afternoon, or nine o'clock to half past five."],
  ["Dec 24-26, or the 4th of July.", "December the twenty-fourth to the twenty-sixth, or the fourth of July."],
  ["From 1914 to 1918, and the 1990s.", "From nineteen fourteen to nineteen eighteen, and the nineteen nineties."],
  ["An RTX 4070 on port 8080, 1500 words.", "An RTX forty seventy on port eighty eighty, fifteen hundred words."],
  ["$20-30, $1.5M, $5/month.", "twenty to thirty dollars, one and a half million dollars, five dollars a month."],
  ["½ tsp, 1 1/4 cups, 3/8 inch.", "half a teaspoon, one and a quarter cups, three eighths of an inch."],
  ["2/3 nodes are up, 2/3 of it.", "two out of three nodes are up, two thirds of it."],
  ["It took 3.2s, not 0.5 kg.", "It took three point two seconds, not half a kilo."],
  ["A 12 oz can, 330 m up, 1°C.", "A twelve ounce can, three hundred and thirty metres up, one degree."],
  ["100 - 37 = 63.", "one hundred minus thirty-seven is sixty-three."],
  ["<1%, #1, C++, 24/7.", "less than one percent, number one, C plus plus, twenty-four seven."],
  ["1h 10m, by 10/12/2026.", "one hour ten minutes, by ten twelve twenty twenty-six."],
  ["Henry VIII, World War II, Baker St.", "Henry the eighth, World War two, Baker Street"],
  ["Dial 911, or 555-123-4567.", "Dial nine one one, or five five five, one two three, four five six seven."],
  ["Call 020 7946 0123.", "Call oh two oh, seven nine four six, oh one two three."],
  ["A 12\" pan, 8\" x 10\", and 6' wide.", "A twelve inch pan, eight inches by ten inches, and six feet wide."],
  ["Call (212) 555-0123, or 212.555.0199.", "Call two one two, five five five, oh one two three, or two one two, five five five, oh one nine nine."],
  ["2 qt of stock at $3.29/gal, $4/lb, 500 sq ft.", "two quarts of stock at three dollars twenty-nine a gallon, four dollars a pound, five hundred square feet."],
  ["Call +1 212-555-0123, or 1 (212) 555-0199.", "Call plus one, two one two, five five five, oh one two three, or one, two one two, five five five, oh one nine nine."],
  ["It's 6 ft. tall. Add 2 tbsp. sugar.", "It's six feet tall. Add two tablespoons sugar."],
  ["ZIP code 90210, or ZIP 02134-1234.", "ZIP code nine oh two one oh, or ZIP oh two one three four, one two three four."],
  ["A $5 bill, a £2.50 coffee and a $1.5M house for $5.", "A five dollar bill, a two pound fifty coffee and a one and a half million dollar house for five dollars."],
])("%p is said %p", (written, spoken) => { expect(say(written)).toBe(spoken); });
test.each([
  ["Your train is at 14:30, or 5:45 pm.", "Your train is at two thirty, or five forty-five in the afternoon.", "Your train is at half past two, or quarter to six in the afternoon."],
  ["At 7:50, 9:05 or 10:00.", "At seven fifty, nine oh five or ten o'clock.", "At ten to eight, five past nine or ten o'clock."],
  ["It's on 4 July, or Dec 25th.", "It's on July fourth, or December twenty-fifth.", "It's on the fourth of July, or December the twenty-fifth."],
  ["On Monday 28 December 2026, or 2027-01-04.", "On Monday, December twenty-eighth, twenty twenty-six, or January fourth, twenty twenty-seven.", "On Monday the twenty-eighth of December twenty twenty-six, or the fourth of January, twenty twenty-seven."],
  ["On Monday, December 28, 2026.", "On Monday, December twenty-eighth, twenty twenty-six.", "On Monday, December the twenty-eighth, twenty twenty-six."],
  ["From 17 to 31 July, or Dec 24-26.", "From July seventeenth to thirty-first, or December twenty-fourth to twenty-sixth.", "From seventeen to the thirty-first of July, or December the twenty-fourth to the twenty-sixth."],
  ["The 4th of July, and the 4 July fireworks.", "The fourth of July, and the July fourth fireworks.", "The fourth of July, and the fourth of July fireworks."],
  ["101 of 1,204, in 2005, and the 101st.", "one hundred one of one thousand two hundred four, in two thousand five, and the one hundred first.", "one hundred and one of one thousand two hundred and four, in two thousand and five, and the one hundred and first."],
  ["20°C outside, 68°F in here.", "twenty degrees Celsius outside, sixty-eight degrees in here.", "twenty degrees outside, sixty-eight degrees Fahrenheit in here."],
  ["5 kg at $3.50, or £1.01.", "five kilograms at three dollars and fifty cents, or one pound and one penny.", "five kilos at three dollars fifty, or one pound one."],
  ["5 in wide, 3/4 in., a 27-in. screen, 9 x 13 in.", "five inches wide, three quarters of an inch, a twenty-seven inch screen, nine by thirteen inches.", "five in wide, three quarters in., a twenty-seven in. screen, nine by thirteen in."],
  ["Call 1-800-555-0199.", "Call one, eight hundred, five five five, oh one nine nine.", "Call one, eight oh oh, five five five, oh one nine nine."],
])("%p is said %p to an American, and %p to a Briton", (written, american, british) => { expect([say(written, "en-US"), say(written, "en-GB")]).toEqual([american, british]); });
test("not every quote is inches, and not every \"in\"", () => {
  expect(say("A 12\" pan, 1\"-2\" of snow, and 0.5\" of rain.")).toBe("A twelve inch pan, one inch to two inches of snow, and half an inch of rain.");
  for (const [written, spoken] of [["It says \"$15\", not \"$50\".", "It says fifteen dollars, not fifty dollars."], ["Press \"#1\", or \"take all 12\".", "Press number one, or take all twelve."], ["2049\" by far.", "twenty forty-nine by far."], ["1 in high school, 4 in long-term care, all 3 in by Friday.", "one in high school, four in long-term care, all three in by Friday."], ["Get the $500 in by Friday, at 9:30 in high season.", "Get the five hundred dollars in by Friday, at nine thirty in high season."], ["12 in the box, 1 in 3, a 9 in history.", "twelve in the box, one in three, a nine in history."]]) expect(say(written!, "en-US")).toBe(spoken!);
});
test("who hears which", () => {
  for (const locale of ["en-US", "es-US", "en-PR", "en-CA", "fr-CA", "fil-PH", "en"]) expect([locale, englishOf(locale)]).toEqual([locale, "en-US"]);
  for (const locale of ["en-GB", "en-AU", "en-IN", "en-IE", "de", "ja", "pt-BR", "zzz", "nonsense_", undefined]) expect([locale, englishOf(locale as string)]).toEqual([locale, "en-GB"]);
});

test("nothing a voice would trip on is left of any answer", () => {
  for (const text of ["**All** `5` up: 3/5, #1 & 100%\n\n| a | b |\n|---|---|\n| 1 | 2 |", "```js\nlet x = 1;\n```\nDone.", "~10 µs… or 1e6 {x} <b>y</b> C:\\dir\\file_name.txt", "٣ and 12345678901234567890"]) {
    expect(say(text)).not.toMatch(/[*`#|<>{}[\]\\/_~^=\d]|\s{2}/);
  }
});
test("a reader sees no marks either, but keeps the figures", () => { expect(plain("- **All** up\n- `node3` at 61%")).toBe("All up. node3 at 61%"); });

describe("pieces", () => {
  const cut = (text: string, size = 3) => { const out: string[] = []; const pieces = createPieces((piece) => out.push(piece)); for (let i = 0; i < text.length; i += size) pieces.push(text.slice(i, i + size)); pieces.end(); return out; };
  test.each([
    ["About six minutes, from when it boils. Then cold water.", ["About six minutes,", "from when it boils.", "Then cold water."]],
    ["Yes. It's 3.5 GB, on Dr. Hart's machine.", ["Yes.", "It's 3.5 GB, on Dr. Hart's machine."]],
    ["It's 1,204.", ["It's 1,204."]],
    ["Well, that depends on the size of the egg.", ["Well, that depends", "on the size of the egg."]],
    ["I would start with the biggest pan you have in the house", ["I would start", "with the biggest pan you have in the house"]],
    ["1. Boil it\n2. Cool it", ["1. Boil it", "2. Cool it"]],
    ["Sorry, I can't do that yet.", ["Sorry, I can't do that yet."]],
    ["The temperature is twenty to twenty-five degrees.", ["The temperature is", "twenty to twenty-five degrees."]],
    ["We open at 9 a.m. on weekdays in the U.S. too.", ["We open at 9 a.m.", "on weekdays in the U.S. too."]],
    ["On January 14, 2027, at nine, so leave at eight.", ["On January 14, 2027,", "at nine, so leave at eight."]],
    ["It comes on January 14, 2027 at nine.", ["It comes", "on January 14, 2027 at nine."]],
    ["It's 6 ft. The door is 7 ft. high. Mind it.", ["It's 6 ft.", "The door is 7 ft. high.", "Mind it."]],
    ["", []], ["…", []],
  ])("%p", (text, pieces) => { expect(cut(text)).toEqual(pieces); expect(cut(text, 1)).toEqual(pieces); expect(cut(text, 1000)).toEqual(pieces); });
  test("a voice that's heard while it still works gets whole phrases from the first on", () => {
    const first = (text: string, how: object) => { const out: string[] = [], pieces = createPieces((piece) => out.push(piece), how); for (const word of text.match(/\S+\s*/g)!) pieces.push(word); pieces.end(); return out[0]; };
    const text = "I'd roast a big tray of vegetables and a chicken beside it. Then rest.", long = "I would take the bus to the harbour with the children in the morning and walk back along the river after lunch.";
    expect(first(text, { pace: 0.2 })).toBe("I'd roast a big tray of vegetables"); expect(first(text, { pace: 0.2, flows: true })).toBe("I'd roast a big tray of vegetables and a chicken beside it.");
    expect(first(`Well, ${text}`, { pace: 0.2, flows: true })).toStartWith("Well, I'd roast"); expect(first(`Of course, ${text}`, { pace: 0.2, flows: true })).toBe("Of course,");
    expect(first(long, { pace: 0.2, flows: true }).split(" ").length).toBeWithin(9, 15);
  });
  test("a long sentence is cut where it breathes, and no word is lost", () => {
    const text = "The north line runs again after two days of storms, the harbour opens in the morning, the school stays shut until the roof is mended and the ferry, which was tied up all week, goes back to its usual times on Monday.";
    const pieces = cut(text);
    expect(pieces.join(" ")).toBe(text);
    for (const piece of pieces) expect(piece.length).toBeLessThan(190);
  });
});

describe("hearing", () => {
  const kind = (text: string, how = {}) => understand(text, how).kind;
  test.each(["Mm-hmm.", "MMHMS.", "Mhm", "Uh-huh.", "Yeah.", "Okay.", "Right, right.", "Oh, nice.", "Really?", "I see.", "Okay, cool.", "Ah, I see.", "Yes, yes.", "That's nice.", "Ha, ha, ha.", "Okay, thanks.", "Go ahead.", "Oh, right, okay.", "Okay, that makes sense.", "Oh, that's good to know.", "Yeah, that's fair."])("%p over Jarvis is a nod", (text) => { expect(kind(text, { over: true })).toBe("nod"); });
  test.each(["No.", "What?", "Huh?", "Yes, but which one?", "Okay, and the other one?", "Not that one.", "That's wrong.", "That.", "That's good to eat?"])("%p over Jarvis is a turn", (text) => { expect(kind(text, { over: true })).toBe("words"); });
  test("\"yeah\" is an answer when it was asked something", () => { expect(kind("Yeah.")).toBe("nod"); expect(kind("Yeah.", { asked: true })).toBe("words"); });
  test("a stop among other talk is noticed", () => {
    for (const text of ["And that brings us to the football. Stop. In other news, nothing.", "Stop! Stop it! And now the weather.", "Never mind. Did you feed the cat?"]) expect(understand(text, { over: true })).toMatchObject({ kind: "words", stops: true });
    for (const text of ["Stop the car, he said.", "Tell me about the bus stop. The one here."]) expect(understand(text, { over: true }).stops).toBe(false);
  });
  test.each(["You can stop now.", "That'll do.", "Stop.", "Jarvis, stop!", "Stop, stop, stop.", "Stop, please.", "Can you stop?", "Okay, that's enough.", "Oh, never mind.", "Wait.", "Hang on a second.", "That's enough, thanks.", "How long do I boil an egg? Never mind."])("%p is only a stop", (text) => { expect(kind(text)).toBe("hush"); });
  test.each(["", "Um.", "Uh, um", "..."])("%p is nothing", (text) => { expect(kind(text)).toBe("nothing"); });
  test.each([["How are the machines", 800], ["What's the capital of", 1400], ["I was thinking, um", 1800], ["Tell me about the.", 1400], ["Can you.", 1200], ["What's the name of the?", 900], ["Set a timer for.", 1400]])("%p isn't finished", (text, least) => {
    const heard = understand(text); expect(heard.finished).toBe(false); expect(heard.wait).toBeGreaterThanOrEqual(least);
  });
  test.each(["What time is it?", "Turn it off.", "Who's it for?", "Tell me more.", "Turn the lights on.", "I think so.", "Not really.", "Yes, I do.", "Do you know what time it is?", "What's that made of?", "Stop the timer."])("%p is", (text) => { expect(understand(text)).toMatchObject({ kind: "words", finished: true }); expect(understand(text).wait).toBeLessThan(600); });
  test("it knows when it's called", () => {
    for (const text of ["Jarvis?", "Hey Jarvis, what time is it?", "Okay, Jervis, lights", "What time is it, Jarvis?", "What time is it Jarvis?", "Hey, Travis, are you there?", "Right, Jarvis, what's next?", "Sorry, Jarvis, one more.", "Good morning, Jarvis.", "What's the time Jarvis?", "Jarvis is the washing done?", "Jarvis will it rain today?"]) expect([text, called(text)]).toEqual([text, text]);
    for (const text of ["I told Jarvis about it yesterday.", "Travis, dinner's ready!", "and then he went home", "Ask Jarvis.", "Who's Jarvis?", "Jarvis said it would rain.", "That's Jarvis."]) expect([text, called(text)]).toEqual([text, ""]);
    expect(understand("Hang on, I'll ask. Jarvis, how long do I boil an egg?", { asleep: true })).toMatchObject({ kind: "words", text: "Jarvis, how long do I boil an egg?" });
    expect(understand("Good evening. Here are the headlines.", { asleep: true }).kind).toBe("nothing");
    expect(understand("Jarvis?", { asleep: true })).toMatchObject({ kind: "words", reply: "yes" });
  });
  test("thanks, goodbye and its name need no model", () => {
    expect(understand("Thanks, Jarvis.")).toMatchObject({ reply: "anytime", bye: false });
    for (const text of ["Thanks, that's all.", "That's all, thanks.", "Okay, bye.", "Thanks, Jarvis. That's all.", "No, I'm good, thanks."]) expect(understand(text)).toMatchObject({ reply: "anytime", bye: true });
    expect(understand("Yeah, that's it.", { asked: true }).reply).toBeNull(); expect(understand("No, that's it.", { asked: true }).bye).toBe(true); expect(understand("That's all?").reply).toBeNull(); expect(understand("Cool, thank you so much.")).toMatchObject({ reply: "anytime", bye: false });
    expect(understand("Good night, Jarvis.")).toMatchObject({ reply: "night", bye: true });
    expect(understand("Thanks, and what about tomorrow?").reply).toBeNull();
  });
  test("it knows when it has left something to say yes to", () => {
    for (const text of ["Shall I go on?", "It's about an hour. I can give you the recipe, if you like.", "Would you like the long version? It takes a minute."]) expect(invites(text)).toBe(true);
    for (const text of ["It's ten past nine.", "I can't see that from here.", "You asked what it was? A kettle. It's off. Nothing else is on."]) expect(invites(text)).toBe(false);
  });
  test("it knows its own words when they come back", () => {
    const said = { parts: [{ text: "About six minutes,", done: 1 }, { text: "from when the water's properly boiling.", done: 0.5 }, { text: "Then cold water.", done: 0 }] };
    expect(isEcho("water is", said)).toBe(true); expect(isEcho("when the", said)).toBe(true);
    expect(isEcho("six minutes", said)).toBe(false); expect(isEcho("when the water is", said)).toBe(false);       // long ago; more than fits in a moment
    expect(isEcho("no, how many minutes for two", said)).toBe(false); expect(isEcho("minutes", said)).toBe(false); expect(isEcho("then cold water", said)).toBe(false);
  });
});
