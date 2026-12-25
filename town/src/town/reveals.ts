// How each secret from before day one may come out. Two ways apiece, and only one of them happens.
// `after` is there only where the scene would make no sense without it, so the order is the town's own.
// Ties move only for people who are in the scene or knew already; the rest feel it when they hear.

import type { Reveal } from "./words.ts";

export const REVEALS: Reveal[] = [
  // The wreck
  {
    secret: "oil", after: ["asleep"], about: "the watered oil", weight: 96, learns: ["ratna"],
    said: "Ewart told Ratna on the lighthouse step that it was his oil and not her sleeping that put the light out the night the Harriet Lamb was wrecked, because he had sold it knowing there was water in it, and she shut the door on him.",
    ties: [{ from: "ratna", to: "ewart", by: -55 }, { from: "ewart", to: "ratna", by: 8 }],
    moods: { ratna: 10, ewart: -15 },
  },
  {
    secret: "oil", after: ["drums"], about: "the watered oil", weight: 95, learns: ["dervla", "ratna"],
    said: "Dervla asked Ewart over his counter what was in the drums he threw off the quay, and with Ratna standing there he said that it was watered oil, that he had knowingly sold the same to the lighthouse, and that it put the light out the night the Harriet Lamb was wrecked.",
    ties: [{ from: "ratna", to: "ewart", by: -50 }, { from: "dervla", to: "ewart", by: -30 }, { from: "ratna", to: "dervla", by: 16 }],
    moods: { ewart: -26, ratna: 6, dervla: 8 },
  },
  {
    secret: "asleep", about: "Ratna falling asleep on watch", weight: 88, learns: ["wilmot"],
    said: "Ratna told Wilmot, who had only walked out with a postcard, that she had fallen asleep on watch the night the Harriet Lamb was wrecked and woken to a dead lamp, and he let the rest of the post wait and sat with her.",
    ties: [{ from: "ratna", to: "wilmot", by: 28 }, { from: "wilmot", to: "ratna", by: 12 }],
    moods: { ratna: 14, wilmot: -6 },
  },
  {
    secret: "asleep", after: ["oath"], about: "Ratna falling asleep on watch", weight: 90, learns: ["idwal"],
    said: "Idwal climbed to the top of the lighthouse to ask who was going to pay for his millstones, and Ratna told him that she had been asleep on watch when the light went out and the Harriet Lamb was wrecked with them aboard, and he went down again without raising his voice.",
    ties: [{ from: "idwal", to: "ratna", by: -22 }, { from: "ratna", to: "idwal", by: 6 }],
    moods: { ratna: -18, idwal: -14 },
  },
  {
    secret: "drums", about: "the drums off the quay", weight: 66, learns: ["nekane", "koldo", "femke"],
    said: "An oil drum with the shop's mark on it came up in Nekane's net, and Bastjan said in front of the whole quay that he had seen Ewart roll two of them out there in the dark, soon after the Harriet Lamb was wrecked, and go home without them.",
    ties: [
      { from: "nekane", to: "ewart", by: -25 }, { from: "nekane", to: "bastjan", by: 10 },
      { from: "koldo", to: "ewart", by: -10 }, { from: "ewart", to: "bastjan", by: -18 },
    ],
    moods: { ewart: -22, nekane: 5 },
  },
  {
    secret: "drums", about: "the drums off the quay", weight: 60, learns: ["dervla"],
    said: "Dervla asked Bastjan what he saw of the square before five in the morning, and he told her that soon after the Harriet Lamb was wrecked he had watched Ewart, who pays for her back page, roll two drums to the quay and come back without them.",
    ties: [{ from: "dervla", to: "ewart", by: -16 }, { from: "dervla", to: "bastjan", by: 12 }],
    moods: { dervla: 7 },
  },
  {
    secret: "page", about: "the page from the lighthouse log", weight: 82, learns: ["zdenka"],
    said: "Zdenka shook out a returned library book and a page of the lighthouse log fell from it, saying in Ratna's hand that the lamp had been dead the night the Harriet Lamb was wrecked, and Zdenka walked out to the point and gave it back to her without a fine.",
    ties: [{ from: "ratna", to: "zdenka", by: 26 }, { from: "zdenka", to: "ratna", by: 8 }],
    moods: { ratna: 8, zdenka: 4 },
  },
  {
    secret: "page", about: "the page from the lighthouse log", weight: 86, learns: ["nekane", "zdenka"],
    said: "Zdenka opened a library book for Nekane and out slid a page torn from the lighthouse log, giving in Ratna's own hand the minute the lamp was lit again the night the Harriet Lamb was wrecked, which was the minute Nekane had sworn to and not been believed.",
    ties: [{ from: "nekane", to: "ratna", by: -28 }, { from: "zdenka", to: "nekane", by: 16 }, { from: "zdenka", to: "ratna", by: -8 }],
    moods: { nekane: 24, ratna: -20 },
  },
  {
    secret: "oath", about: "what Koldo swore", weight: 92, learns: ["selim", "idwal", "wilmot", "ousmane"],
    said: "Koldo stood up in the Slack Rope and said that he had seen the light go out the night the Harriet Lamb was wrecked, that he had sworn to the Harbour Board it never did, and that his sister Nekane had been telling the truth.",
    ties: [
      { from: "nekane", to: "koldo", by: 24 }, { from: "idwal", to: "koldo", by: -35 },
      { from: "wilmot", to: "koldo", by: 6 }, { from: "ousmane", to: "koldo", by: 5 },
    ],
    moods: { koldo: 8, nekane: 20, idwal: -16, ratna: -14 },
  },
  {
    secret: "oath", after: ["page"], about: "what Koldo swore", weight: 88, learns: ["joaquim"],
    said: "Asked by Joaquim about a page of the lighthouse log that had turned up, Koldo said he had seen the light go out the night the Harriet Lamb was wrecked and had lied to the Harbour Board to keep Ratna her place, and Joaquim wrote Nekane an apology in both his capacities.",
    ties: [
      { from: "nekane", to: "joaquim", by: 32 }, { from: "nekane", to: "koldo", by: 18 },
      { from: "joaquim", to: "koldo", by: -8 }, { from: "ratna", to: "koldo", by: 12 },
    ],
    moods: { nekane: 24, koldo: 6, joaquim: -8 },
  },
  {
    secret: "type", about: "the story Dervla didn't print", weight: 56, learns: ["nekane"],
    said: "Wilmot let slip to Nekane that Dervla had four times set her account of the wreck of the Harriet Lamb in type and four times broken it up again, and Nekane went straight round to ask which word of it was wrong.",
    ties: [{ from: "nekane", to: "dervla", by: -22 }, { from: "dervla", to: "wilmot", by: -14 }],
    moods: { nekane: -12, dervla: -10, wilmot: -5 },
  },
  {
    secret: "type", about: "the story Dervla didn't print", weight: 54, learns: ["nekane"],
    said: "Dervla showed Nekane a proof of her account of the wreck of the Harriet Lamb, which she had set four times and broken up four times for want of a second witness, and Nekane put right the minutes in one line and thanked her.",
    ties: [{ from: "nekane", to: "dervla", by: 28 }, { from: "dervla", to: "nekane", by: 6 }],
    moods: { nekane: 12, dervla: 10 },
  },
  {
    secret: "price", about: "the millstone that was for sale", weight: 84, learns: ["idwal", "koldo"],
    said: "A dealer asked Idwal the way to a millstone that was for sale, and so Idwal found in Femke's yard one of his own, which she and Koldo had raised from the wreck of the Harriet Lamb, and which she had told Koldo was given back.",
    ties: [{ from: "idwal", to: "femke", by: -50 }, { from: "koldo", to: "femke", by: -28 }, { from: "idwal", to: "koldo", by: -6 }],
    moods: { femke: -25, idwal: -18, koldo: -14 },
  },
  {
    secret: "price", about: "the millstone that came back", weight: 78, learns: ["idwal", "koldo"],
    said: "Femke borrowed a cart and took Idwal a millstone she had raised from the wreck of the Harriet Lamb, and told him, and Koldo, who was pushing, that she had very nearly sold it, and Idwal shouted until supper and then gave them some.",
    ties: [{ from: "idwal", to: "femke", by: 10 }, { from: "koldo", to: "femke", by: -10 }, { from: "femke", to: "idwal", by: 8 }, { from: "idwal", to: "koldo", by: 12 }],
    moods: { femke: 14, idwal: 16, koldo: -3 },
  },
  {
    secret: "closing", about: "the end of the light", weight: 90, learns: ["ratna"],
    said: "Joaquim walked out to the point and told Ratna that the Harbour Board meant to put the light out for good, and that he had known it for some time and been afraid to say so, and she asked him who was going to tell the boats.",
    ties: [{ from: "ratna", to: "joaquim", by: -16 }, { from: "joaquim", to: "ratna", by: 8 }],
    moods: { ratna: -25, joaquim: -4 },
  },
  {
    secret: "closing", about: "the end of the light", weight: 93, learns: ["ratna"],
    said: "A man from the Harbour Board came to measure the lighthouse windows for shutters, and that was how Ratna learnt that the light was to be put out for good, and that Joaquim had been told and had not told her.",
    ties: [{ from: "ratna", to: "joaquim", by: -45 }],
    moods: { ratna: -28, joaquim: -22 },
  },

  // The brother's letter
  {
    secret: "sorry", about: "Koldo's letter", weight: 70, learns: ["nekane"],
    said: "Selim told Nekane a thing he had been told in confidence, that her brother Koldo had written to her after they fell out to say that he was sorry, and she said that no such letter had ever come to her door.",
    ties: [{ from: "nekane", to: "koldo", by: 20 }, { from: "koldo", to: "selim", by: -22 }],
    moods: { nekane: -6, koldo: -4 },
  },
  {
    secret: "sorry", about: "Koldo's letter", weight: 74, learns: ["nekane"],
    said: "Koldo told his sister Nekane, keeping his eyes on the rope in his hands, that he had written to her after they fell out to say he was sorry, and she told the boat, and not him, that no letter had ever come.",
    ties: [{ from: "nekane", to: "koldo", by: 25 }, { from: "koldo", to: "nekane", by: 8 }],
    moods: { koldo: 16, nekane: 4 },
  },
  {
    secret: "lost", about: "the letter Wilmot lost", weight: 82, learns: ["koldo"],
    said: "Wilmot told Koldo that the letter he once wrote to his sister Nekane had gone out of the bag in a gale and never reached her, and Koldo, who had taken her silence for an answer, shook his hand before he thought of being angry.",
    ties: [{ from: "koldo", to: "wilmot", by: -12 }, { from: "wilmot", to: "koldo", by: 12 }, { from: "koldo", to: "nekane", by: 8 }],
    moods: { koldo: 22, wilmot: 8 },
  },
  {
    secret: "lost", about: "the letter Wilmot lost", weight: 84, learns: ["joaquim"],
    said: "Joaquim was reading over his speech about forty years without a lost letter when Wilmot stopped him and said that he had lost one, from Koldo to his sister Nekane, in a gale on the farm path, and that he ought not to have a barometer for it.",
    ties: [{ from: "joaquim", to: "wilmot", by: 6 }, { from: "wilmot", to: "joaquim", by: 6 }],
    moods: { wilmot: -10, joaquim: -10 },
  },
  {
    secret: "dresser", after: ["sorry", "lost"], about: "the letter in Thirza's dresser", weight: 96, learns: ["nekane", "koldo"],
    said: "Thirza came down the hill and put into Nekane's hand the letter in which her brother Koldo said he was sorry, which Thirza had found in her hedge, read, and kept shut in a dresser, and Nekane was still on the quay with it when he came for the boat.",
    ties: [
      { from: "nekane", to: "koldo", by: 50 }, { from: "nekane", to: "thirza", by: -18 },
      { from: "koldo", to: "nekane", by: 15 }, { from: "koldo", to: "thirza", by: -4 },
    ],
    moods: { koldo: 28, nekane: 16, thirza: 8 },
  },
  {
    secret: "dresser", after: ["sorry", "lost"], about: "the letter in Thirza's dresser", weight: 94, learns: ["wilmot", "nekane"],
    said: "Looking in Thirza's dresser for string, Wilmot found, opened and read, the letter he had lost, in which Koldo told his sister Nekane that he was sorry, and he took it down the hill and put it in her hand before he said one word to Thirza.",
    ties: [
      { from: "wilmot", to: "thirza", by: -36 }, { from: "nekane", to: "koldo", by: 45 },
      { from: "nekane", to: "wilmot", by: 16 }, { from: "nekane", to: "thirza", by: -25 },
    ],
    moods: { wilmot: 14, thirza: -24, nekane: 14, koldo: 20 },
  },

  // Bread
  {
    secret: "fever", about: "Bastjan's fever", weight: 82, learns: ["wilmot"],
    said: "Wilmot smelled burning from the far side of the square and ran in to find Bastjan standing calmly beside a smoking oven, and Bastjan had to tell him that a fever had taken his taste and smell and given neither back.",
    ties: [{ from: "wilmot", to: "bastjan", by: 14 }, { from: "bastjan", to: "wilmot", by: 5 }],
    moods: { bastjan: -18, wilmot: -4 },
  },
  {
    secret: "fever", after: ["sacking"], about: "the card in the bakery window", weight: 84, learns: ["ewart", "joaquim", "wilmot"],
    said: "Bastjan put a card in the bakery window to say that a fever had taken his taste and smell, that Dr Yetunde had kept quiet only because he made her, and that anyone who found his bread wrong was to come in and say so.",
    ties: [
      { from: "ewart", to: "bastjan", by: 16 }, { from: "joaquim", to: "bastjan", by: 16 },
      { from: "wilmot", to: "bastjan", by: 12 }, { from: "yetunde", to: "bastjan", by: 10 },
    ],
    moods: { bastjan: 12, yetunde: 20 },
  },
  {
    secret: "roof", about: "the rain in the mill", weight: 80, learns: ["thirza"],
    said: "Thirza stood over Idwal until he told her that the wheat he had blamed her for had got wet under his own roof, and that he had ground it and sold it as sound, and she went home and sent him a tarpaulin with a bill pinned to it.",
    ties: [{ from: "thirza", to: "idwal", by: 12 }, { from: "idwal", to: "thirza", by: 8 }],
    moods: { thirza: 22, idwal: -16 },
  },
  {
    secret: "roof", after: ["sacking"], about: "the flour", weight: 84, learns: ["bastjan"],
    said: "Bastjan carried a bag of flour back up the hill and held out a spoonful of it until Idwal told him that the rain had come through the mill roof on to the wheat, and that he had ground it and sold it to him as sound.",
    ties: [{ from: "bastjan", to: "idwal", by: -38 }, { from: "idwal", to: "bastjan", by: 6 }],
    moods: { bastjan: -6, idwal: -22 },
  },
  {
    secret: "sacking", about: "what people said of the bread", weight: 78, learns: ["bastjan", "ratna"],
    said: "Ratna asked Bastjan over his own counter why his bread tasted of old sacking, and from the way the rest of the shop looked at the floor he learnt that half the town had agreed on it, and had left it to somebody else to tell him.",
    ties: [
      { from: "bastjan", to: "ratna", by: 18 }, { from: "bastjan", to: "ewart", by: -12 },
      { from: "bastjan", to: "wilmot", by: -12 }, { from: "bastjan", to: "zdenka", by: -10 },
    ],
    moods: { bastjan: -26 },
  },
  {
    secret: "sacking", about: "what people said of the bread", weight: 76, learns: ["bastjan"],
    said: "Bastjan asked Nekane how many people had stopped finishing his bread, and she said eight, gave him their names, and told him they had agreed over supper that it tasted of old sacking and that somebody else ought to say so.",
    ties: [
      { from: "bastjan", to: "nekane", by: 22 }, { from: "bastjan", to: "selim", by: -16 },
      { from: "bastjan", to: "ousmane", by: -14 }, { from: "bastjan", to: "wilmot", by: -12 },
    ],
    moods: { bastjan: -24, nekane: 3 },
  },
  {
    secret: "perfect", about: "what Yetunde told Bastjan", weight: 72, learns: ["bastjan"],
    said: "With both of them up to the wrists in dough, Yetunde told Bastjan that she had lied when she said his bread was as good as ever, and he put her out into the square, and then called her back in to see to her loaf.",
    ties: [{ from: "bastjan", to: "yetunde", by: -10 }, { from: "yetunde", to: "bastjan", by: 6 }],
    moods: { yetunde: 12, bastjan: -12 },
  },
  {
    secret: "perfect", about: "what Yetunde told Bastjan", weight: 74, learns: ["bastjan"],
    said: "Bastjan took a loaf over to the surgery, stood there while Yetunde ate a slice, and asked her again, and she said that the last time he asked she had told him his bread was as good as ever because she couldn't bear to tell him it was bad.",
    ties: [{ from: "bastjan", to: "yetunde", by: -32 }],
    moods: { bastjan: -18, yetunde: -22 },
  },

  // Hearts and houses
  {
    secret: "typed", about: "the letter in the library book", weight: 92, learns: ["zdenka"],
    said: "Zdenka laid the unsigned love letter she had found in a library book beside a council notice about the goose, showed Joaquim that both had the same crooked 'r', and asked him who it was meant for, and he said, \"You.\"",
    ties: [{ from: "zdenka", to: "joaquim", by: 40 }, { from: "joaquim", to: "zdenka", by: 8 }],
    moods: { joaquim: 28, zdenka: 18 },
  },
  {
    secret: "typed", about: "the letter in the library book", weight: 90, learns: ["zdenka"],
    said: "Having asked nearly everyone else in town who had written the love letter in the library book, Zdenka asked Joaquim, who shares her house, and he gave her the date he typed it, the title of the book, and, when she had waited long enough, her own name.",
    ties: [{ from: "zdenka", to: "joaquim", by: 32 }, { from: "joaquim", to: "zdenka", by: 10 }],
    moods: { joaquim: 24, zdenka: 12 },
  },
  {
    secret: "thursday", about: "what Gunvor asked Ousmane", weight: 88, learns: ["ousmane"],
    said: "Gunvor waited for the loom to stop and asked her husband Ousmane what he had meant by \"Thursday\" when she asked him to come and live with her again, and he said that he had never heard the question and would she please ask it now.",
    ties: [{ from: "ousmane", to: "gunvor", by: 28 }, { from: "gunvor", to: "ousmane", by: 12 }],
    moods: { gunvor: 28, ousmane: 28 },
  },
  {
    secret: "thursday", about: "what Gunvor asked Ousmane", weight: 90, learns: ["ousmane", "selim", "wilmot"],
    said: "Ousmane was telling the Slack Rope how he smiles and says \"Thursday\" to anyone he can't hear over the loom, when his wife Gunvor put down her glass and said that what she had asked him was to come and live with her again.",
    ties: [{ from: "ousmane", to: "gunvor", by: 30 }, { from: "gunvor", to: "ousmane", by: 5 }, { from: "wilmot", to: "gunvor", by: 8 }],
    moods: { ousmane: 14, gunvor: 12, wilmot: 6 },
  },
  {
    secret: "cup", about: "Ousmane's rowing cup", weight: 62, learns: ["femke", "koldo", "nekane"],
    said: "Ousmane got into a rowing boat in front of half the quay, sat down facing the wrong way, and had to tell Femke that the cup he had always said he won for rowing had never existed.",
    ties: [{ from: "nekane", to: "ousmane", by: -16 }, { from: "koldo", to: "ousmane", by: 12 }, { from: "femke", to: "ousmane", by: 4 }],
    moods: { ousmane: -22, femke: 6 },
  },
  {
    secret: "cup", about: "Ousmane's rowing cup", weight: 64, learns: ["selim", "wilmot", "koldo", "femke"],
    said: "Asked to bring his rowing cup in to the Slack Rope, Ousmane stood up and told the room that there was no cup and never had been, and that his wife Gunvor had always known it and let him have it, and he got the best laugh of his life.",
    ties: [
      { from: "gunvor", to: "ousmane", by: 12 }, { from: "ousmane", to: "gunvor", by: 10 },
      { from: "wilmot", to: "ousmane", by: 8 }, { from: "femke", to: "ousmane", by: 8 },
    ],
    moods: { ousmane: 18, gunvor: 12 },
  },

  // Going
  {
    secret: "brewery", about: "the offer for the Slack Rope", weight: 86, learns: ["wilmot", "ousmane", "koldo", "femke"],
    said: "A man from a brewery across the water asked Selim, with the Slack Rope full, if he had thought any more about selling it to them for four hundred coins, and Selim went on drying the glass and did not say no.",
    ties: [
      { from: "koldo", to: "selim", by: -32 }, { from: "wilmot", to: "selim", by: -30 },
      { from: "ousmane", to: "selim", by: -25 }, { from: "femke", to: "selim", by: -18 },
    ],
    moods: { koldo: -16, wilmot: -14, ousmane: -10, selim: -8 },
  },
  {
    secret: "brewery", about: "the offer for the Slack Rope", weight: 82, learns: ["koldo"],
    said: "Koldo told Selim that he didn't know what he would do without him, and Selim said that he had better think about it, because a brewery had offered four hundred coins for the Slack Rope.",
    ties: [{ from: "koldo", to: "selim", by: -28 }, { from: "selim", to: "koldo", by: 5 }],
    moods: { koldo: -22, selim: -4 },
  },
  {
    secret: "deposit", about: "Nekane's own boat", weight: 74, learns: ["koldo"],
    said: "Koldo asked Femke whose timber he was helping her shift, and after offering him coffee twice she told him that his sister Nekane had put thirty coins down on a boat of her own, so as to be done sharing one with him.",
    ties: [{ from: "koldo", to: "nekane", by: -10 }, { from: "nekane", to: "femke", by: -22 }],
    moods: { koldo: -26, femke: -10 },
  },
  {
    secret: "deposit", about: "Nekane's own boat", weight: 70, learns: ["koldo"],
    said: "Nekane chalked up on the net loft board, where her brother Koldo would be sure to read it, that she had put thirty coins down with Femke on a boat of her own, and that the one they shared was to be his.",
    ties: [{ from: "nekane", to: "koldo", by: 6 }, { from: "koldo", to: "nekane", by: 2 }],
    moods: { koldo: -14, nekane: 4 },
  },
];
