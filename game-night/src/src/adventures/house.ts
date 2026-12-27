// The House Is Full Tonight: a theatre shut for forty years, eight hundred ghosts who have kept
// their tickets, and a contract with one rule in it.
import type { Adventure, Say } from '../game/types'

type Paragraph = Exclude<Say, string>[number]

// What Kit saw, however the player gets it out of him.
const KIT_TELLS = '“I was sent to call Miss Fontaine for the last act,” says Kit. “Two knocks, and then you say, ‘Act Three, Miss Fontaine.’ I had my hand up. And Mr Pardoe caught hold of it. He’d gone the colour of a plate. He never said why.”'

// All that's left of the script once the goat has been at it.
const PAGE_NINE: Paragraph[] = [
  { if: 'prompt', say: 'Page one begins with a line you know. “Come in out of the weather, whoever you are.”' },
  'Page nine ends like this: “She opens the door. It is”. And then there are toothmarks.',
]

// Olive remembers what was done to the seat when she hands over its ticket.
const SEAT: Paragraph[] = [
  { if: 'dusted', say: '“One of you went to dust it for him,” she says. “I saw.”' },
  { if: 'sat', say: '“One of you has been keeping it warm,” she says. “I saw.”' },
  { if: 'sold', say: '“One of you may have to get it back first,” she says. “I saw.”' },
]

// Lines that more than one ending needs.
const PAN: Paragraph[] = [
  { if: 'pan_off', say: 'The pan is in the wagon now. Nothing will get it clean, and whatever you cook in it comes out as eels.' },
  { if: 'pan_play | pan_done', say: 'In Tanner’s Lane, two streets away, a pan has come off the heat by itself. Nobody there can account for it.' },
  { if: 'pan_lie', say: 'One of you slips out to Tanner’s Lane, and takes a pan off the heat. You’d said you had. Now you have.' },
  { if: 'pan & !pan_off & !pan_play & !pan_done & !pan_lie', say: 'One of you slips out to Tanner’s Lane, and takes a pan off the heat. You’d said you would.' },
]
const BET: Paragraph[] = [
  { if: 'book', say: 'Olive had a crown on “somebody nobody’s thought of”. You owe Olive a hundred crowns.' },
]
const ELEVEN: Paragraph[] = [
  { if: 'buttonhole', say: 'On her way off, Miss Fontaine counts the sweet peas in the jar. Then she looks at somebody’s buttonhole. “Eleven,” she says.' },
]
const WRAY: Paragraph[] = [
  { if: 'wray', say: 'On Mr Wray’s seat there’s a page out of his notebook. It says, “Stayed to the end.”' },
  { if: 'wray_cross & !wray', say: 'On Mr Wray’s seat there’s a page out of his notebook. It says, “{review}.” Under that it says, “But I stayed to the end.”' },
]

const adventure: Adventure = {
  id: 'house',
  title: 'The House Is Full Tonight',
  tagline: 'You may play anything you like. Anything but the end.',
  about: 'A theatre that has been shut for forty years, a contract with one rule in it, and eight hundred people who have kept their tickets.',

  opening: [
    'The Paragon Theatre has been shut for forty years. Tonight a man called Mr Pardoe is paying you nine hundred crowns to open it.',
    'You’ve read the contract twice. You may play anything you like. You may sing. You may bring the goat. There is one rule, and he has underlined it. You must not perform the last act.',
    { if: 'past.goose', say: 'It doesn’t mention the goose.' },
    'You asked him who was coming. He said it was sold out. It had been filling up for years, he said, and now they were asking for a show.',
    { if: 'past.signed_tib | past.own_names | past.as_nobles | past.ring', say: 'You’ve ended a war since you last did a play. You did mention it. He asked if you could sing.' },
    { if: 'past.nothing', say: 'He looked at your boots for some time. They’re very good boots. He didn’t ask.' },
    { if: 'past.uncle', say: 'He said he’d been sorry to hear about your Uncle Rupert.' },
    'You said yes, but who’s coming? He showed you the footlights. There are seven. When the house loses patience, he said, one goes out. When all seven are out, so are you. Then he gave you the key, and went to put the kettle on.',
    'So here you are backstage, in the dust, with {goat}. Nobody has swept since the night it closed. And on the other side of the curtain, quite close, eight hundred people have just stopped talking.',
  ],
  openingScene: 'wings',

  clock: {
    name: 'The footlights',
    size: 7,
    steps: ['seven footlights lit', 'six footlights lit', 'five footlights lit', 'four footlights lit', 'three footlights lit', 'two footlights lit', 'one footlight lit', 'dark'],
    full: {
      say: [
        'The last footlight goes out. It doesn’t make a fuss. It goes the way a guest goes who has seen you yawn.',
        'In the dark eight hundred people sigh, all together, and sit back. By the time you’ve found a match there are eight hundred empty seats, and you.',
      ],
      to: 'is-it-time',
    },
  },

  people: {
    pardoe: { name: 'Mr Wendell Pardoe', is: 'the stage manager, seventy-one and alive. Neat, dry, always standing up. Speaks in cues. Wants nothing in this building to change.' },
    fontaine: { name: 'Miss Evangeline Fontaine', is: 'a voice behind the door with the star on it. Very grand for one sentence, then not grand at all.' },
    kit: { name: 'Kit', also: ['call-boy'], is: 'the call-boy, a ghost. He is nine. He was forty-six before he was nine. Wants to finish a job he was given.' },
    olive: { name: 'Olive Tapp', also: ['usher'], is: 'the usher, a ghost with a torch. Whispers, calls everybody dear, and wants every seat filled.' },
    alf: { name: 'Alf Tunny', also: ['eel', 'eels'], is: 'an eel merchant, a ghost since Thursday. Shouts, but kindly. Has left a pan on.' },
    wray: { name: 'Mr Cuthbert Wray', also: ['critic'], is: 'a critic, a ghost with a notebook. Talks as if he were already in print. Wants the last word.' },
  },
  names: ['the Paragon Theatre', 'A Light at Marrow Point', 'Marrow Point', 'Tanner’s Lane', 'Row C', 'Row M', 'Ma Drum', 'Hither', 'Yon'],

  items: {
    sweets: { name: 'a bag of sweets nobody makes now', line: 'They taste of violets and coal. One of them is ticking.' },
    sweetpea: { name: 'a stolen sweet pea', line: 'Picked this morning. There ought to be eleven in the jar.' },
    ticket: { name: 'the ticket for Row A, Seat One', line: 'Paid for forty years ago and never collected. On the back it says GOOD FOR RE-ENTRY.' },
    pages: { name: 'pages one and nine', line: 'All that’s left of the last act. Damp along one edge.' },
    mallet: { name: 'Mr Pardoe’s mallet', line: 'Three bangs on the boards, and an act begins. It’s heavier than it looks.' },
  },

  scenes: {
    wings: {
      place: 'Backstage',
      draw: 'Back to front: a black brick wall hung with coils of rope and one stopped clock. Then the wrong side of an enormous red curtain, patched, filling most of the picture. It stops a hand’s breadth above the boards, and one blade of gold light comes under it. In front, the company in black silhouette, close together, with the goat last. What moves: dust falling through the blade of light.',
      paint: 'Backstage in an old abandoned theatre at night, the back of a huge patched red velvet curtain, one narrow blade of warm gold light coming under its hem across dusty boards, coils of rope on a black brick wall, deep shadow, layered cut-paper look, empty, no lettering',
    },
    footlights: {
      place: 'The stage of the Paragon',
      draw: 'Seen from behind the player, looking out. Back to front: a balcony and a gallery curving up into the dark. Row upon row of seats in dark red, each with a figure in tracing paper sitting in it, in a tall hat or a big bonnet, so the seat shows through. Along the front, seven big footlights in brass shells. They are the only light, from below, and they go out one at a time with the clock. What moves: paper bags of sweets, and now and then a whole row leaning forward.',
      paint: 'View from the stage of a grand old theatre at night, seven brass footlights glowing along the front edge, curved rows of worn dark red seats and two balconies rising into blackness, faint pale mist above the seats, light from below, layered cut-paper look, empty, no lettering',
    },
    stalls: {
      place: 'Row A',
      draw: 'Back to front: the glow of the stage at the far edge. A long row of folded red seats seen from the aisle, tracing-paper knees and hats all along it. Nearest to us, one empty seat with a small white card on it, solid, clean, in full colour. The light is one torch beam, round and yellow, resting on the empty seat. The torch is held by Olive, who is tracing paper too. What moves: the circle of torchlight.',
      paint: 'The front row of an old theatre seen from the aisle, one clean empty red velvet seat with a small blank white card on it, picked out by a round yellow torch beam, the other seats dim and worn, layered cut-paper look, empty, no lettering',
    },
    foyer: {
      place: 'The foyer bar',
      draw: 'Back to front: tall street doors with coloured glass and rain on the other side. A long curved bar with empty shelves and a mirror behind it, and nobody reflected in the mirror. Tracing-paper drinkers in two crowds, one at each end, with their backs to each other. Alf Tunny in the middle in an apron, the largest shape in the room. The light is green and red, through the door glass, on the floor. What moves: rain running down the glass.',
      paint: 'The foyer of an old theatre at night, a long curved bar with bare shelves and a tall mirror, street doors with red and green stained glass and rain behind them, coloured light pooled on a worn carpet, layered cut-paper look, empty, no lettering',
    },
    door: {
      place: 'The door with the star on it',
      draw: 'Back to front: black. Then a plain wooden door at the top of three steps, very upright, with a tin star on it. Outside it, a jam jar of sweet peas in pink and purple, the only bright colours in the building. A path worn clean through grey dust comes to the bottom step. The light is a thin warm line all round the edge of the door, from inside. What moves: a shadow crossing that line, once in a while.',
      paint: 'A closed wooden dressing-room door with a small tin star on it at the top of three wooden steps, thin warm light leaking all round its edges, a jam jar of pink and purple sweet peas on the top step, a clean path worn through thick grey dust, darkness around, layered cut-paper look, empty, no lettering',
    },
    corner: {
      place: 'Mr Pardoe’s corner',
      draw: 'Back to front: a wall of brass hooks with a labelled rope on every one, as neat as a kitchen drawer. A narrow shelf with a kettle, a stool with dust on it, and two cups. Mr Pardoe upright beside the stool in a brown shop coat, solid card, not tracing paper. The light is one shaded lamp, low down, making a small warm room out of a big dark one. What moves: steam from the kettle.',
      paint: 'A stage manager’s tidy corner in the wings of an old theatre, one shaded lamp over a narrow shelf with a kettle and two china cups, a dusty wooden stool, rows of neatly coiled ropes on brass hooks, steam, warm small light in a big dark space, layered cut-paper look, empty, no lettering',
    },
    under: {
      place: 'Under the stage',
      draw: 'Back to front: a brick wall with a coal hole in it. Big wooden wheels, drums and ropes, like the inside of a clock. In front, a boy in tracing paper on an upturned bucket, in a jacket with too many buttons, one hand up as if to knock. The light comes down in thin stripes between the boards of the stage overhead. What moves: one wheel, very slowly.',
      paint: 'The machinery room under the stage of an old theatre, large wooden wheels, drums and ropes, thin stripes of light falling between the boards overhead, an upturned bucket on a brick floor, a wicker basket in the corner, layered cut-paper look, empty, no lettering',
    },
    flies: {
      place: 'High above the stage',
      draw: 'Looking steeply down. Nearest to us, a huge round painted moon with a calm face, hanging by a single rope that has frayed to a few threads. Far below, the boards, three small steps, a door with a star, and Mr Pardoe in front of it with his arms out, very small. The light is on the moon’s face only. What moves: the moon, swinging a little.',
      paint: 'Looking down from the rafters of an old theatre at night, an enormous round painted wooden moon hanging by one fraying rope, far below it a bare stage and three small steps to a door, lit moon, everything else dark, layered cut-paper look, empty, no lettering',
    },
    rock: {
      place: 'Marrow Point',
      draw: 'A stage set, and it should look home-made. Back to front: a black sky with rain on strings. A lighthouse of patched canvas, leaning slightly, built round one real door with a tin star on it. A rock that is plainly a trunk with a grey cloth over it. Two rows of blue paper waves worked by hand. The light is the lamp at the top, a painted moon, throwing one long beam that goes round. What moves: the beam and the waves.',
      paint: 'A home-made theatre set of a lighthouse on a rock in a storm, patched canvas tower leaning slightly, a real wooden door at its foot, rows of blue paper waves, rain on strings, a painted moon used as the lamp and throwing one long beam, layered cut-paper look, empty, no lettering',
    },
  },

  facts: {
    speech: 'You made the ghosts a speech about a king and a flood, and never told them the end of it.',
    guessed: 'The house has been arguing for forty years about who knocked at the lighthouse door, and now it’s taking your guesses seriously.',
    sat: 'You sat in Row A, Seat One, which was reserved.',
    dusted: 'You went to dust Row A, Seat One, and found that somebody already does.',
    sold: 'You sold Row A, Seat One to a tall man in a hat, for six crowns.',
    pan: 'You promised Alf Tunny you’d see to his pan.',
    alf_job: 'You made Alf Tunny the Head of Weather.',
    watered: 'You gave your last cold tea to the sweet peas outside the door with the star on it.',
    card: 'You read the card on the sweet peas. It said, “With apologies for the short delay. W.P.”',
    buttonhole: 'You took one of the sweet peas for your buttonhole. There had been eleven.',
    said_no: 'You told the house no, there would be no last act tonight.',
    promised: 'You promised eight hundred ghosts the last act by dawn, and they wrote it down.',
    played: 'You played the ghosts the whole of “{play}”, and they asked what came next.',
    wray: 'Mr Wray the critic wrote something about you that wasn’t unkind.',
    wray_cross: 'Mr Wray the critic made another note about you, and you saw what it said.',
    prompt: 'When you lost your line, a woman’s voice from behind a shut door gave you a better one.',
    bribed: 'You took Mr Pardoe’s second envelope, to stop asking questions.',
    refused: 'You wouldn’t take Mr Pardoe’s second envelope, and he took back the key.',
    sly: 'You took Mr Pardoe’s second envelope, and went on asking questions.',
    book: 'You took bets in the bar, and gave Olive Tapp a hundred to one on somebody nobody had thought of.',
    peace: 'You got the Husband party and the Smuggler party to make it up.',
    ticket: 'Olive Tapp gave you the ticket for Row A, Seat One, which was paid for and never collected.',
    kit_told: 'Kit the call-boy told you that he was sent to call Miss Fontaine for the last act, and Mr Pardoe caught his hand.',
    kit_prop: 'You gave Kit a prop of your own, for good.',
    swore_kit: 'You swore to Kit the call-boy that he’d get to do his job.',
    pages: 'The goat ate the last act, and you saved pages one and nine.',
    lined: 'Each of you wrote a line that might make an eel merchant cry.',
    moon: 'You caught the painted moon one foot above Mr Pardoe’s head.',
    half_moon: 'The painted moon came down, and now it’s half a moon.',
    heard: 'You heard the woman behind the door with the star on it. She sounded quite happy.',
    note: 'You pushed a note under the door with the star on it, and it came back saying, “Is it time?”',
    tried: 'You tried the door with the star on it, and it wasn’t locked.',
    known: 'Mr Pardoe told you the truth. Miss Fontaine died quietly in her chair before the last act, forty years ago, and nobody has ever told her or called her.',
    told_him: 'You told Mr Pardoe to his face that you were going to play the last act.',
    behind: 'You told Mr Pardoe you wouldn’t play the last act, and went to find a hammer.',
    asked_house: 'You asked the house if it wanted the last act, and there were eight hundred ayes, twice.',
    pardoe: 'Mr Pardoe put down his mallet, and came over to your side.',
    mallet: 'You took Mr Pardoe’s mallet away from him, and he went and stood with his face to the ropes.',
    shed: 'The lighthouse fell on the sea, and what you put up instead was more of a shed.',
    one_family: 'You explained that everybody who might have been at the lighthouse door was one family.',
    hush: 'The whole house went quiet, and heard Miss Fontaine humming.',
    pan_off: 'You ran to Tanner’s Lane in the middle of the last act, and came back with Alf Tunny’s pan.',
    pan_lie: 'You told Alf Tunny that you’d taken his pan off the heat, and you hadn’t.',
    pan_play: 'You put Alf Tunny’s pan in the play, and somebody in it took it off the heat.',
    pan_done: 'You put Alf Tunny’s mind at rest about his pan.',
    by_pardoe: 'Mr Pardoe went up the steps and stood at Miss Fontaine’s door.',
    by_kit: 'Kit the call-boy got to call Miss Fontaine for the last act.',
    by_us: 'It was one of your own company at the lighthouse door.',
    nobody: 'Nobody knocked, and you told the house there would be a short interval.',
  },
  guards: [{ until: 'known', words: ['Evangeline', 'Dilly', 'actress', 'leading lady', 'never called', 'uncalled', 'in her chair'] }],

  secrets: {
    lead: {
      say: 'The review pinned up in the wagon says “{review}”. You’ve told the others it was about somebody else in the company. It was about you. Tonight Mr Wray, who wrote it, is in the third row. Get one kind word out of him, or own up.',
      ask: 'That review in the wagon. Who was it really about?',
    },
    stagehand: {
      say: 'You signed a second contract. Nobody else knows. If the last act isn’t played tonight, there’s a hundred crowns in it for you, and only you. You may earn it any way you like, so long as nobody asks why.',
      ask: 'There was a second contract. What did it say, and did you earn it?',
    },
    understudy: {
      say: 'Your grandmother is in Row G. She looks very well, considering. She thinks you work in a bank, and she has told Row G all about it. Get through the whole night as a banker, or stop and take one bow straight at her.',
      ask: 'Your grandmother is in Row G. What does she think you do for a living now?',
    },
    conjuror: {
      say: 'You used to hold séances in this town. A lady in Row H paid you two crowns for a message from her husband. Tonight he’s sitting next to her, and he says he never said any of it. Avoid Row H, or make it right.',
      ask: 'The lady in Row H would like her two crowns back. What do you tell her?',
    },
    musician: {
      say: 'You’ve always said you wrote your best tune yourself. You didn’t. Your grandfather brought it home from a job in the pit of this theatre. Tonight somebody behind a shut door is humming it, and humming it better. Get your name off it before dawn, or keep quiet.',
      ask: 'It’s a lovely tune. Whose is it?',
    },
    wardrobe: {
      say: 'You’ve already stolen a coat. It was on a hook by the kettle, and it’s a very good coat. It says W.P. inside the collar. Mr Pardoe has been rubbing his arms all evening and hasn’t liked to mention it. Get it back on to him without anybody noticing.',
      ask: 'That’s a very good coat. Where did you get it, and where is it now?',
    },
  },

  nobody: 'Behind the door with the star on it, somebody puts down a hairbrush. “Is it time?” she says. There are rather more than eight hundred of you now, and every one of you looks at {goat}.',

  mischief: [
    { say: '{goat} walks straight through a colonel and comes out of the other side chewing. The colonel checks his pockets.' },
    { say: '{goat} has eaten a rope. There’s a pause while everybody wonders what it was holding up. Then the sky comes down, quite slowly, on one side.', do: ['next harder'] },
    { say: '{goat} has found the lever for the trapdoor. Something goes down. Something else comes up. It’s a potted palm.' },
    { say: '{goat} sneezes on a dead footlight, and it comes back on. Nobody can explain it, and nobody is going to ask.', do: ['clock -1'] },
    { say: '{goat} has got into a ball gown two sizes too grand. What’s annoying is how well it hangs.' },
    { say: '{goat} stares at an empty bit of air until everybody else is staring at it too. Then {goat} wanders off.' },
    { say: '{goat} walks out to the middle of the stage and stands there. Eight hundred people go quiet. It took you years to learn that, and you still can’t do it.' },
    { say: '{goat} drinks somebody else’s tea, and leaves the saucer somewhere it’ll be trodden on. You tread on it.', do: ['heart -1'] },
    { say: 'Somebody in the circle offers {goat} a sweet that isn’t there. {goat} eats it anyway. The somebody is delighted, and wants to know how it was done.' },
    { say: '{goat} butts the scenery. A door falls flat with {goat} standing exactly where the doorway was. The gallery gives it nine out of ten.', do: ['next easier'] },
    { say: 'Somewhere behind you a small brass bell rings. Mr Pardoe hasn’t touched it. {goat} has, and does it again, and seven people come back early from the bar.' },
  ],

  acts: [
    {
      title: 'Anything but the End',
      goal: 'Keep the house happy until dawn. Anything but the last act.',
      before: 'You’ve been hired to open a theatre that has been shut for forty years. You’re told the house is full. Nobody has said what of.',
      beats: [
        {
          id: 'good-evening', kind: 'spot', key: true, scene: 'footlights',
          text: [
            'The curtain goes up by itself.',
            'It’s a full house. Eight hundred people in the hats of forty years ago, each with a paper bag of a sweet nobody makes now. You can see every one of them clearly. You can also see, through them, the seats they’re sitting on.',
            'A voice comes down from the gallery. “Did you find it, then?”',
            'Find what?',
            '“The other act.”',
            'Not yet, you say.',
            'The house thinks about this. “Then who’s the goat?”',
          ],
          gist: 'The curtain has just gone up on eight hundred polite, see-through ghosts who think the company is late. The player has to say or do something to start the evening.',
          whispers: [
            { to: 'light', say: 'There’s a cobweb across your face, from ear to ear. Everybody has seen it but you.' },
            { to: 'conjuror', say: 'You know how ghosts are done. You need a sheet, a wire and a fool. You’ve looked for the wire. There isn’t one.' },
          ],
          ask: 'Eight hundred ghosts are looking at you. How do you begin?',
          choices: [
            {
              say: 'Say good evening, as if you do this every Tuesday', way: 'warm',
              yes: { say: '“Good evening,” you say. Eight hundred people say it too. It comes back off the balcony cold. Then somebody near the front says, “Love the goat.”', do: ['encore +1'] },
              but: { say: '“Good evening,” you say. “We’ll be starting shortly.” The whole of the stalls leans forward. “With the last act?” Well, you did say shortly. One footlight goes out.', do: ['clock +1'] },
              wrong: { say: '“Good evening,” you say, and take a seat on the edge of the stage. That part of the stage went years ago. From the orchestra pit you can hear the gallery giving you marks.', do: ['heart -1'] },
            },
            {
              say: 'Make a speech', way: 'bold', hint: 'They’ll want the rest of it',
              yes: { say: 'You make a speech. There’s a king in it, and a flood, and you finish with one arm in the air. They love it. They want to know what becomes of the king. You say they’ll find out.', do: ['flag speech', 'encore +1'] },
              but: { say: 'It has a king in it, and a flood. What it hasn’t got is an end, so you walk off slowly, still talking. They think there’s more. They wait for it. A footlight goes out.', do: ['flag speech', 'clock +1'] },
              wrong: { say: 'You fling out one arm for the king, and a hundredweight of old curtain comes down on it. You do the flood from underneath. The gallery says it could follow you better before.', do: ['flag speech', 'heart -1'] },
            },
            {
              say: 'Look very hard at the front row', way: 'sharp',
              yes: { say: 'You look, and they let you. You can read the seat numbers through them, all along Row A. Forty, thirty-nine, thirty-eight, and so on down to two. There’s nobody sitting on number one.', do: ['encore +1'] },
              but: { say: 'A lady in pearls asks what it is you see in her. “Nineteen,” you say. It’s the number on her seat. She takes it badly, and so does a footlight.', do: ['clock +1'] },
              wrong: { say: 'You lean out for a better look at them, and they lean in for a better look at you. You meet in the middle. It’s like being hit in the face with January.', do: ['heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Nobody has ever done that in this theatre before. They’d remember. Eight hundred people put down their sweets so as to clap.', do: ['encore +1'] },
            but: { say: 'It goes down very well in the stalls. The gallery couldn’t see, and asks you to do it again, slower. By the third time a footlight has gone out.', do: ['clock +1'] },
            wrong: { say: 'There’s a long silence. Then there’s one cough, from the very back, forty years old. You feel it go through you. It does go through you.', do: ['heart -1'] },
          },
        },
        {
          id: 'guess', kind: 'ask', key: true, scene: 'footlights',
          text: [
            'It takes them a while to explain, because they all do it at once.',
            'Forty years ago they came to see a play called A Light at Marrow Point. There was a storm. There was a woman alone in a lighthouse. And at the very end of Act Two, there was a knock at the door.',
            'Then somebody came out in front of the curtain and said there would be a short interval.',
            'Row C has never agreed about that knock. Half of Row C says it was the husband, home from the sea. The other half says it was the smuggler. They’d like to hear from a professional.',
          ],
          gist: 'The ghosts explain that their play stopped forty years ago at a knock on a lighthouse door. They want the company’s guesses about who was knocking.',
          whispers: [
            { to: 'lead', say: 'Mr Pardoe is in the wings with his lips moving. He knows this play by heart, every part. When the gallery gets to the knock, he shuts his mouth.' },
          ],
          ask: 'A storm. A woman alone in a lighthouse. A knock at the door. Who was it?',
          as: 'guess',
          writing: 'thing',
          hint: 'the man about the rent',
          fallback: ['the man about the rent', 'her mother with the good umbrella', 'a very lost postman', 'the twin nobody had mentioned', 'a choir', 'somebody who wanted the other lighthouse'],
          after: [
            'The house takes this very seriously. So now there’s the husband, there’s the smuggler, and there’s {guess}.',
            'By the time it reaches the gallery there’s money on it.',
          ],
          do: ['flag guessed'],
        },
        {
          id: 'empty-seat', kind: 'spot', scene: 'stalls',
          text: [
            'An usher comes down the aisle with a torch. The torch is on. So is the usher, faintly.',
            'Her name is Olive Tapp. She has eight hundred and one seats, and there are people in eight hundred of them.',
            'The empty one is Row A, Seat One, on the aisle. There’s a card on it that says RESERVED.',
            '“There were two empty until Thursday,” whispers Olive. “Then a gentleman came in about eels. I do like a full house.” She rests her torch on the seat. “I never can fill that one.”',
          ],
          gist: 'The usher, Olive Tapp, shows the player the only empty seat in a full house of ghosts. It is Row A, Seat One, and it’s marked RESERVED.',
          whispers: [
            { to: 'understudy', say: 'Two ghosts behind you are arguing about the harvest. You listen for a bit. It isn’t some old harvest. It’s this year’s.' },
            { to: 'stagehand', say: 'There’s a stool in Mr Pardoe’s corner with dust on it. Come to think of it, you haven’t seen him sit down.' },
          ],
          ask: 'One empty seat in a full house, and a card on it: RESERVED. What do you do?',
          choices: [
            {
              say: 'Sit in it', way: 'bold', hint: 'Olive is watching',
              yes: { say: 'It’s the best seat in the house, and you give it the time it deserves. Olive doesn’t say a word. She keeps the torch on you until you’ve finished.', do: ['flag sat', 'encore +1'] },
              but: { say: 'It’s a lovely seat. When you get up, the card has changed. It used to say RESERVED. Now it says RESERVED, and under that, in small pencil, NOT FOR YOU.', do: ['flag sat', 'next harder'] },
              wrong: { say: 'The spring in that seat has been waiting forty years for somebody to sit on it. You go up as far as the circle. They’re kind about it up there, but they do put you back.', do: ['flag sat', 'heart -1'] },
            },
            {
              say: 'Dust it, for whoever it’s for', way: 'warm',
              yes: { say: 'You get your sleeve out, and there’s nothing to dust. Everything else in the Paragon is grey. This one seat is as clean as a plate. “Ah,” says Olive. “You noticed.” She gives you a sweet, and won’t say another word.', do: ['flag dusted', 'gain sweets'] },
              but: { say: 'The seat’s quite clean. You aren’t. You shake out your sleeve over Row A, thirty-nine people sneeze at once, and there goes a footlight. Olive says it’s the thought.', do: ['flag dusted', 'clock +1'] },
              wrong: { say: 'It’s already clean. You lean across to be sure of the far side, and put your knee through the gentleman in Seat Two. He’s decent about it. It’s like kneeling in a pond.', do: ['flag dusted', 'heart -1'] },
            },
            {
              say: 'Sell it', way: 'sharp', hint: 'Somebody may want it back',
              yes: { say: 'You get six crowns for it from a tall man in a tall hat, who has spent the whole play so far behind a pillar. He sits down. Row B, all forty of them, would like a word with you.', do: ['flag sold'] },
              but: { say: 'A tall man in a tall hat gives you six crowns for it. The crowns are about as solid as he is. They go into your pocket, through your pocket, and away under Row C. Row C gets up to look for them, and that’s another footlight.', do: ['flag sold', 'clock +1'] },
              wrong: { say: '“That’s not yours to sell, dear,” says Olive, and she turns her torch off. You find your own way back to the stage. You find most of Row B first, with your shins.', do: ['heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Olive watches you do it from start to finish. “Well,” she says, “there’s nothing in the rules about that either way.” She lets you off, and gives you a sweet for thinking of it.', still: '“Well,” says Olive, “there’s nothing in the rules about that either way.” She lets you off, and gives you a sweet for thinking of it.', do: ['gain sweets'] },
            but: { say: 'It’s going very well until the seat folds itself up, with some of you still in it. Seats here have been shut a long time, and they’ve got used to it.', do: ['heart -1'] },
            wrong: { say: 'The torch comes round and stops on you. So eight hundred people turn to see what you’re doing, and now you have to go on doing it. A footlight goes out before you’re allowed to stop.', do: ['clock +1'] },
          },
        },
        {
          id: 'pan', kind: 'spot', scene: 'foyer',
          text: [
            'Out in the foyer a large man in an apron is trying to pick up his hat. His hand keeps going through it. He hasn’t been doing this long.',
            'This is Alf Tunny, eels. He shouts, but kindly. He can’t stop for the play, he says. He’s left a pan on. He’s been home twice to see to it, and he can’t get hold of the handle.',
            'You ask him when he left it on.',
            '“Thursday,” shouts Alf.',
            'The queue for the cloakroom goes quiet, and studies the carpet.',
          ],
          gist: 'In the foyer a very new ghost, Alf Tunny the eel merchant, is worried about a pan he left on the heat on Thursday. His hands go through everything, so he can’t move it himself.',
          whispers: [
            { to: 'stagehand', say: 'You tried the street door on your way past. It isn’t locked. Any of them could walk out of here.' },
            { to: 'light', say: 'You smell slightly of eels now. It should wear off by Sunday.' },
          ],
          ask: 'Alf Tunny, eels, has left a pan on since Thursday. He can’t get hold of it. What do you do?',
          choices: [
            {
              say: 'Promise him you’ll see to it', hint: 'Then you’ll have to',
              sure: { say: '“You’re a gem,” shouts Alf. It’s the green door in Tanner’s Lane, two streets down, and mind the step. Then he goes in and finds his seat, and for the first time since Thursday he looks at the stage.', do: ['flag pan'] },
            },
            {
              say: 'Break it to him that he’s dead', way: 'bold',
              yes: { say: '“I know that,” shouts Alf. “It doesn’t take the pan off, does it?” Nobody in the queue has an answer to this. Several of them, you can see, are thinking about their own pans.' },
              but: { say: '“I know that,” shouts Alf. The lady behind him in the queue didn’t. She has to be sat down and fanned, and it takes so long that you’re a footlight down by the end of it.', do: ['clock +1'] },
              wrong: { say: 'Alf knew. The queue didn’t. A dozen of them faint, one after the other, and you’re standing where they land. It’s like being snowed on by a choir.', do: ['heart -1'] },
            },
            {
              say: 'Give him a job, to take his mind off it', way: 'sharp',
              yes: { say: 'You make him Head of Weather. Alf asks what it pays. You tell him. He takes it anyway, and goes off to practise thunder where it won’t disturb anybody. It disturbs everybody. They love it.', do: ['flag alf_job'] },
              but: { say: 'You make him Head of Weather, and he starts at once, just behind you. “Thunder!” shouts Alf. You go straight up. There was a lamp there. There isn’t now.', do: ['flag alf_job', 'heart -1'] },
              wrong: { say: 'You put him in charge of holding the door. He’s willing enough. But he can’t hold it, and it’s a big door on a strong spring, and you’re the only one there it can hit.', do: ['heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Alf turns it over in his mind. “I’d never have thought of that,” he shouts, and shakes your hand. It’s like putting your hand in a bucket. He goes in to find his seat, still talking about the pan, but quite cheerfully.' },
            but: { say: 'Alf is so grateful that he tells you about the pan again from the beginning, including who he bought it from. He’s only just got to the handle when a footlight gives up.', do: ['clock +1'] },
            wrong: { say: 'It might have worked on somebody who wasn’t thinking about a pan. Alf swings round to point out where he lives, and his arm goes in at one of your ears and out at the other.', do: ['heart -1'] },
          },
        },
        {
          id: 'jam-jar', kind: 'spot', scene: 'door',
          text: [
            'The dust backstage is as deep as a carpet, and somebody has worn a path in it.',
            'You follow the path. It goes along the back of the stage and up three steps, to a door with a star on it. Whoever had Dressing Room One liked to walk straight on.',
            'Outside the door there’s a jam jar of sweet peas. They’re pink and purple, and they were picked this morning. The jar’s nearly dry.',
          ],
          gist: 'At the back of the stage, up three steps, is a shut door with a star on it. In a theatre closed for forty years there are fresh sweet peas outside it, in a jam jar that needs water.',
          whispers: [
            { to: 'stagehand', say: 'The hinges on that door have been oiled. You can smell it. It was done this week.' },
            { to: 'wardrobe', say: 'You bend down to the keyhole. You can’t see anything, but you can smell a hot iron. Somebody has pressed a dress tonight.' },
          ],
          ask: 'Fresh flowers, outside a door that’s been shut for forty years. What do you do?',
          choices: [
            {
              say: 'Fill the jar from your flask', way: 'warm', hint: 'That’s the last of your tea',
              yes: { say: 'It’s only cold tea, but they aren’t proud. They stand up straight. When you turn round, Mr Pardoe is on the path behind you with a small watering can. He looks at the jar. He goes away again without a word.', do: ['flag watered', 'encore +1'] },
              but: { say: 'They get all of it, down to the last drop, and you’d been looking forward to it since breakfast. The sweet peas look a good deal better. You look a good deal worse.', do: ['flag watered', 'heart -1'] },
              wrong: { say: 'The jar tips over. It goes down all three steps, and you go with it to keep it company. You get everything back in, and the tea too, but they look like flowers that have been in a fight.', do: ['flag watered', 'heart -1', 'next harder'] },
            },
            {
              say: 'Read the card', way: 'sharp', hint: 'It isn’t addressed to you',
              yes: { say: 'It says, “With apologies for the short delay. W.P.” Behind it on the string there’s another card, and another behind that. It’s a stack as thick as a loaf. They all say the same thing.', do: ['flag card'] },
              but: { say: 'It says, “With apologies for the short delay. W.P.” You’re reading it for the second time when W.P. coughs, just behind you. “I don’t think that’s for you,” he says.', do: ['flag card', 'next harder'] },
              wrong: { say: 'You’ve just got hold of the card when you hear a shoe on the step. You put the card in the only place to hand, which is your mouth. Mr Pardoe wishes you good evening. You nod. It had a pin in it.', do: ['heart -1'] },
            },
            {
              say: 'Take one for your buttonhole', way: 'bold', hint: 'Somebody may be counting',
              yes: { say: 'You look very well in it. You’re only just round the corner when you hear Mr Pardoe get to the jar. He’s counting. He counts as far as ten. He stops. He starts again from one.', do: ['flag buttonhole', 'gain sweetpea'] },
              but: { say: 'You look very well in it. Mr Pardoe thinks so too. He looks at your buttonhole, and he looks at the jar, and he doesn’t say a word about it. He goes on not saying a word about it all evening.', do: ['flag buttonhole', 'gain sweetpea', 'next harder'] },
              wrong: { say: 'You look very well in it, until the bee comes out. It had come a long way for those sweet peas, and it had only just got to sleep.', do: ['flag buttonhole', 'gain sweetpea', 'heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Nothing dreadful happens. But on the other side of the door you hear somebody breathe in, the way people do when they’re about to speak. Then they think better of it.' },
            but: { say: 'It works, as far as it goes. It goes as far as Mr Pardoe, who’s behind you with a small watering can. He’s been there for some time.', do: ['next harder'] },
            wrong: { say: 'The third step has been loose for forty years, and everybody who works here knows to step over it. You find out the way everybody finds out.', do: ['heart -1'] },
          },
        },
        {
          id: 'programme', kind: 'vote', scene: 'footlights',
          text: [
            'You can’t put it off any longer. You’ll have to play them something, and the house has views.',
            'It starts up in the gallery, quite softly. “Last act.” Then the circle joins in. “Last act. Last act.” Then all of them, in time, like a train coming.',
            'Mr Pardoe is in the wings. He holds up the contract, and he points to the part that’s underlined.',
          ],
          gist: 'Eight hundred ghosts are chanting for the last act of their play. The company’s contract forbids it, and Mr Pardoe is watching from the wings.',
          whispers: [
            { to: 'musician', say: 'Somebody backstage is humming. It isn’t any of you. You’ve counted.' },
            { to: 'anyone', say: 'You’re the only one who noticed that {goat} has signed the contract too. It’s a clearer signature than yours.' },
          ],
          ask: 'They want the last act. You’ve signed a paper that says no. What do you tell them?',
          choices: [
            {
              say: 'No. Not tonight', hint: 'That’ll cost a footlight',
              sure: { say: '“No,” you say. Nobody has said no to this house in forty years. They’ve had “soon”, and “shortly”, and “any moment now”. A footlight goes out. Then somebody in the stalls says, “Well. At least that’s an answer.”', do: ['flag said_no', 'clock +1', 'all encore +1'] },
            },
            {
              say: 'Promise it to them by dawn', hint: 'They’ll hold you to it',
              sure: { say: '“By dawn,” you say. “You have our word.” You hear eight hundred pencils come out. In the wings Mr Pardoe folds up the contract. He goes on folding it for some time after there’s nothing left to fold.', do: ['flag promised'] },
            },
            {
              say: 'Play them “{play}”, and hope', hint: 'Everybody loses a heart',
              sure: { say: 'You give them the whole of “{play}”. It takes two hours, and it’s never gone better. At the end they’re on their feet, and you’re on your knees. “Very nice,” says the gallery. “And what happens in the last act?”', do: ['flag played', 'all heart -1'] },
            },
          ],
        },
        {
          id: 'wray', kind: 'spot', optional: true, scene: 'stalls',
          text: [
            'There’s a man on the end of Row C with a notebook, and one eyebrow up. You remember the eyebrow.',
            'This is Mr Cuthbert Wray, the critic. Two summers ago he came to see {company} in a barn. His whole notice was, “{review}”. He had a good deal more colour in him then.',
            '“I have thought about that notice since,” says Mr Wray, who talks as if he were already printed. “It was hurried.” He licks his pencil.',
          ],
          gist: 'Mr Wray, the critic who once gave the company its worst review, is in the audience tonight as a ghost. He has his notebook out again and is talking to the player.',
          whispers: [
            { to: 'sharp', say: 'Two summers ago Mr Wray was alive, and eating a pie in a barn. So he hasn’t been shut in here for forty years. So where has he been?' },
            { to: 'light', say: 'You can read his notes upside down. So far it just says “tall”. You can’t tell if he means it nicely.' },
          ],
          ask: 'The critic who wrote “{review}” is writing about you again. What do you do?',
          choices: [
            {
              say: 'Ask him what he’s enjoyed tonight', way: 'warm',
              yes: { say: 'It’s a while before he answers. “The goat,” says Mr Wray. He writes it down, and looks at it, and seems surprised. Then he turns back a page or two, to you, and takes out a “barely”.', do: ['flag wray', 'encore +1'] },
              but: { say: '“Enjoyed,” says Mr Wray. He tries the word a few times to see how it works, and that’s a footlight gone. But he does write down “goat”, and gives it a small tick.', do: ['flag wray', 'clock +1'] },
              wrong: { say: 'He tells you what he’s enjoyed. It wasn’t here, and it wasn’t you. It was in Yon, thirty years ago, and he does all the voices. You lose a footlight during the second one.', do: ['flag wray_cross', 'clock +1'] },
            },
            {
              say: 'Tell him he got it wrong', way: 'bold', hint: 'He’s writing this down',
              yes: { say: '“Wrong how?” says Mr Wray. So you show him how, with gestures. He watches the whole thing. “That,” he says, “is the first thing I’ve seen you do that wasn’t acting.” He writes for some time.', do: ['flag wray', 'encore +1'] },
              but: { say: 'He takes down every word. Then he reads it back to you, slowly, in his own voice. It’s all quite accurate. That’s what’s so awful about it.', do: ['flag wray_cross', 'next harder'] },
              wrong: { say: 'He makes a short note. You lean over to see what it is, and further over, and then you’re in Row B. The note says “leans”.', do: ['flag wray_cross', 'heart -1'] },
            },
            {
              say: 'Offer to dictate the new one yourself', way: 'sharp',
              yes: { say: '“Radiant,” you say. He writes it down. “Tireless.” He writes that too. He reads it through and says it doesn’t sound like him. But he doesn’t cross it out.', do: ['flag wray', 'encore +1'] },
              but: { say: 'You dictate, and Mr Wray writes, and it’s going beautifully until you find that he’s spelt your name wrong all the way through. Putting it right takes a footlight.', do: ['flag wray', 'clock +1'] },
              wrong: { say: 'You dictate for a good ten minutes. Mr Wray thanks you, and turns the page round so that you can see it. He’s been drawing a horse.', do: ['flag wray_cross', 'next harder'] },
            },
          ],
          own: {
            yes: { say: 'Mr Wray’s other eyebrow goes up to join the first one. He looks for the right word, and can’t find it, and shuts the notebook. “I shall have to think,” he says. You gather this is rare.', still: 'Mr Wray looks for the right word, and can’t find it, and shuts the notebook. “I shall have to think,” he says. You gather this is rare.', do: ['flag wray', 'encore +1'] },
            but: { say: 'He gives it one tick. Then he looks at the tick for so long that a footlight goes out. But he lets it stand.', still: 'Mr Wray gives it one tick. He looks at the tick for a long time. But he lets it stand.', do: ['flag wray', 'clock +1'] },
            wrong: { say: '“Ah,” says Mr Wray, and writes that down. He doesn’t write anything else. It’s only a small “ah”, but you’re still thinking about it an hour later.', still: '“Ah,” says Mr Wray, and writes that down. He doesn’t write anything else.', do: ['flag wray_cross', 'next harder'] },
          },
        },
        {
          id: 'hold-the-house', kind: 'all', scene: 'footlights',
          text: [
            'It’s gone two in the morning. The house has finished its sweets, and it’s starting to pass remarks.',
            'Somebody in Row C says husband. Somebody else in Row C says smuggler. A hat goes across. Then a shoe goes back. None of it can hurt anybody, but it’s spreading.',
            'You need something on that stage to look at. You haven’t got anything. So it’ll have to be everything, all at once.',
          ],
          gist: 'The ghosts are bored and quarrelling, and hats are being thrown. Everybody in the company has to do a turn on stage at the same moment to win them back.',
          // The same on every phone, on purpose. It comes out in the lighthouse beat.
          whisperEach: [
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
            'Mr Pardoe takes you aside. “You’re the only one of them who can act,” he says. “Do try not to let it show.”',
          ],
          ask: 'The house is throwing hats. Everybody on, now. What’s your turn?',
          jobs: [
            { say: 'Fight yourself, and lose', way: 'bold' },
            { say: 'Fall down the trapdoor, twice', way: 'bold' },
            { say: 'Saw {goat} in half', way: 'sharp' },
            { say: 'Do a very long card trick, very fast', way: 'sharp' },
            { say: 'Sing the one with nineteen verses', way: 'warm' },
          ],
          each: ['heart -1'],
          yes: { say: 'Nobody can follow it, and nobody can look away. By the end the gallery is throwing flowers. They’ve gone by the time they reach you, but nobody has ever thrown you any before.', do: ['flag flattered', 'all encore +1'] },
          but: { say: 'One turn backs into another, and that one goes down the trapdoor, and can be heard carrying on underneath. The house laughs until it’s worn out. A footlight goes out from the sheer amount of clapping.', do: ['flag flattered', 'clock +1'] },
          wrong: { say: 'Every turn runs into every other turn. The trapdoor takes the lot, and comes back up with only {goat} on it, chewing. The house gives {goat} a standing ovation, and gives you two footlights fewer.', do: ['flag flattered', 'clock +2'] },
        },
        {
          id: 'prompt', kind: 'tell', key: true, scene: 'wings',
          text: [
            'One of you goes back on to thank them. It’s that old speech, the one everybody knows, and halfway through it the next line isn’t there. It happens to everybody.',
            'Eight hundred people wait. So do you.',
            'Then behind you somebody says, quite clearly, “Come in out of the weather, whoever you are.”',
            'It’s a woman’s voice. It isn’t your line. It’s better than your line, so you say it, and a sigh goes all the way back to the gallery.',
            'In the wings Mr Pardoe has dropped his cup.',
            'You look round. There’s nobody there. There’s only the door with the star on it, and it’s shut.',
          ],
          gist: 'One of the company forgets a line on stage. A woman’s voice from behind the shut door with the star on it gives them a better one, and Mr Pardoe drops his cup.',
          whispers: [
            { to: 'musician', say: 'That humming has been going all night. It stopped just before she spoke.' },
          ],
          do: ['flag prompt'],
        },
      ],
    },
    {
      title: 'A Short Interval',
      goal: 'Find out who’s behind that door, and why nobody may play the last act.',
      before: [
        'You opened the Paragon Theatre for one night, for nine hundred crowns. The house was full, and every one of them was a ghost. They want the last act of a play that stopped forty years ago. Your contract says they mustn’t have it.',
        { if: 'promised', say: 'You promised it to them anyway, by dawn. They wrote it down.' },
        { if: 'pan', say: 'You also promised an eel merchant that you’d see to his pan.' },
        { if: 'sold', say: 'You also sold a seat that wasn’t yours.' },
        'Then you lost a line, and a woman’s voice gave you a better one, from behind a shut door with a star on it.',
      ],
      beats: [
        {
          id: 'envelope', kind: 'vote', key: true, scene: 'corner',
          text: [
            'Mr Pardoe is sweeping up a cup. It’s the first sweeping anybody has done here in forty years, and he’s doing it very fast.',
            'You ask him who’s behind the door with the star on it.',
            '“There’s nobody in there,” says Mr Pardoe, “and she’s not to be disturbed.”',
            { if: 'past.founder | past.ours', say: 'Out in the wagon, Ma Drum is whispering to know how the house is. You can hear her through two brick walls.' },
            { if: 'past.met & !past.ours', say: 'He changes the subject. Is it true that you found Ma Drum, and came away without her? It is, you say. “Ah,” says Mr Pardoe. “Then you’ll know how it’s done.”' },
            { if: '!(past.founder | past.ours | past.met)', say: 'He changes the subject. Is it true about Ma Drum, who founded your company? That she went out in the interval for a lemon? It is, you say. Seven years ago. “Ah,” says Mr Pardoe. “Early days.”' },
            'Then he puts an envelope on the shelf. It’s another nine hundred crowns, and it’s for not asking again.',
          ],
          gist: 'In his tidy corner backstage, Mr Pardoe offers the company a second nine hundred crowns if they stop asking about the door with the star on it.',
          whispers: [
            { to: 'wardrobe', say: 'There are two cups on his shelf. One’s his. The other has roses on it, and it’s been washed tonight.' },
            { to: 'conjuror', say: 'He said “nobody”, and then he said “she”. You were watching his face. He heard himself do it.' },
          ],
          ask: 'Another nine hundred crowns, to stop asking questions. Do you take it?',
          choices: [
            {
              say: 'Take it, and stop asking', hint: 'It’ll get about',
              sure: { say: 'It’s a lovely heavy envelope. Mr Pardoe pours tea for all of you, and it’s good tea. When you come out there’s a small boy sitting on the trapdoor. He looks at the envelope. Then he goes down through the trapdoor, without opening it.', do: ['flag bribed', 'all heart +1'] },
            },
            {
              say: 'Push it back across the shelf', hint: 'That’s nine hundred crowns',
              sure: { say: 'You push it back. He looks at it, and then at you, for some time. “No,” he says. “I don’t think I’d have taken it either.” Then he holds out his hand for the front door key. “All the same. I’ll have that.”', do: ['flag refused', 'all encore +1'] },
            },
            {
              say: 'Take it, and keep asking', hint: 'Don’t let him hear',
              sure: { say: 'You thank him. Then you go off on tiptoe to ask everybody else in the building, with nine hundred crowns in your pocket, going chink at every step.', do: ['flag sly', 'next harder'] },
            },
          ],
        },
        {
          id: 'bar', kind: 'spot', scene: 'foyer',
          text: [
            'The bar hasn’t had a bottle in it for forty years, and there’s still a queue.',
            'The Husband party is at one end. The Smuggler party is at the other. They aren’t speaking, and you can hear them not speaking from the stairs.',
            'You say to Olive Tapp, the usher, that it must be hard, being locked in all this time.',
            '“Nobody’s locked in, dear,” says Olive. “Nobody ever was. We all went home. I had thirty more years and a bungalow. Then you find yourself at a loose end, and you think, I never did see how that finished.” She lowers her voice. “It’s him that minds. If we ever see the end, we’ll go. And then where would he be?”',
          ],
          gist: 'In the foyer bar, half the ghosts believe in the husband and half in the smuggler, and they aren’t speaking. Olive Tapp has explained that the audience all went home, lived long lives, and came back later to see how the play ends.',
          whispers: [
            { to: 'lead', say: 'A gentleman at the end of the bar has bought you a drink. There isn’t one. He’s watching to see if you like it.' },
            { to: 'understudy', say: 'Olive looked at the stage door when she said “him”. She wasn’t cross. She looked the way people look at a dog tied up outside a shop.' },
          ],
          ask: 'Half the bar says husband. Half the bar says smuggler. What do you do with them?',
          choices: [
            {
              say: 'Stand on the bar and take bets', way: 'bold', hint: 'You’ll have to pay out',
              yes: { say: 'You take forty crowns, all told, and it’s the best temper this bar has been in for years. Last of all comes Olive, with one crown. She wants a hundred to one on “somebody nobody’s thought of”. You give it to her. It’s easy money.', do: ['flag book'] },
              but: { say: 'You take bets until the queue goes twice round the foyer, and the footlights are one short. Last of all comes Olive, with one crown. She wants a hundred to one on “somebody nobody’s thought of”. You give it to her. It’s easy money.', do: ['flag book', 'clock +1'] },
              wrong: { say: 'The bar has been waiting forty years for one person too many. You take the rest of the bets from the floor. Olive bends down and puts a crown on “somebody nobody’s thought of”, at a hundred to one. You’re in no position to argue.', do: ['flag book', 'heart -1'] },
            },
            {
              say: 'Get them to shake hands', way: 'warm',
              yes: { say: 'You get one from each end, and you make them shake on it. The hands go straight through each other. There’s a silence. Then one of them laughs, and that does it. They’re buying each other drinks that aren’t there.', do: ['flag peace', 'next easier'] },
              but: { say: 'They’ll shake hands, but neither side will come round you to do it. So they do it through you. It’s like swallowing a snowman. But it’s a good long shake, and they both mean it.', do: ['flag peace', 'heart -1'] },
              wrong: { say: 'They make it up. It takes them no time at all, because they find there’s something they agree about, and it’s you. That costs you a footlight, and the goodwill of the bar.', do: ['flag peace', 'clock +1', 'next harder'] },
            },
            {
              say: 'Ask Olive to show you her ticket', way: 'sharp', hint: 'She may ask for yours',
              yes: { say: ['On the back of it are three words: GOOD FOR RE-ENTRY. Then she finds you another one. It’s for Row A, Seat One. “Paid for that night, and never collected,” she says. “You might see that he gets it.” She won’t say who.', ...SEAT], do: ['flag ticket', 'gain ticket'] },
              but: { say: ['On the back it says GOOD FOR RE-ENTRY. She has another, for Row A, Seat One, paid for that night and never collected. “See that he gets it,” she says. She won’t say who, and finding that out takes a footlight.', ...SEAT], do: ['flag ticket', 'gain ticket', 'clock +1'] },
              wrong: { say: 'On the back it says GOOD FOR RE-ENTRY. “Now yours, dear,” says Olive. You haven’t got one. She’s very sorry, but rules are rules, and you’re put out in the rain. You come back in by the coal hole.', do: ['heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Both ends of the bar stop what they’re doing to watch. “I’ll say this for them,” says the Husband party. “I was about to say that,” says the Smuggler party. It’s the first conversation they’ve had in years.', still: '“I’ll say this for them,” says the Husband party. “I was about to say that,” says the Smuggler party. It’s the first conversation they’ve had in years.', do: ['flag peace'] },
            but: { say: 'One end of the bar is all for it. So the other end is against it, and has to be told why, and a footlight goes out before everybody has finished having the last word.', do: ['clock +1'] },
            wrong: { say: 'Everybody at the bar steps back to give you room. You step back too. There were stairs there. They’re good stairs, marble, and there are eleven of them.', do: ['heart -1'] },
          },
        },
        {
          id: 'kit', kind: 'spot', scene: 'under',
          text: [
            'Under the stage it’s all wheels and ropes. A small boy is sitting on a bucket, practising. He knocks twice on the air. He clears his throat. Then he sees you, and stops.',
            '“I’m Kit,” he says. “I’m the call-boy. I’m nine. I was forty-six before I was nine, but I was better at this.”',
            'He knows what happened on the night of the interval. He was there. He’s willing to tell you, but not for nothing.',
            { if: 'bribed', say: '“And I don’t take promises,” he says, “from people who take envelopes.”' },
          ],
          gist: 'Under the stage the player meets Kit, a ghost who was the call-boy here. He saw what happened on the night the play stopped, and he wants something in return for telling it.',
          whispers: [
            { to: 'light', say: 'Kit has just tied your laces together. He may have been forty-six, but he’s also nine.' },
          ],
          ask: 'Kit saw what happened that night. What will you give him to tell you?',
          choices: [
            {
              say: 'Carry him up to see the lights', way: 'bold', hint: 'He says he weighs forty-six',
              yes: { say: ['He weighs nothing on the first ladder, and forty-six by the third. But you get him up there, and he looks down at the house for a long time. “It’s full,” he says.', KIT_TELLS], do: ['flag kit_told', 'encore +1'] },
              but: { say: ['By the top he weighs all of forty-six, and your knees will never be the same. He looks down at the house for a long time. “It’s full,” he says.', KIT_TELLS], do: ['flag kit_told', 'heart -1'] },
              wrong: { say: ['Two ladders up, Kit remembers that he can float, and lets go. It turns out you were the one holding on. He comes down after you, very sorry, and pays up at the bottom.', KIT_TELLS], do: ['flag kit_told', 'heart -1', 'clock +1'] },
            },
            {
              say: 'Give him your prop, for good', hint: 'You won’t get it back',
              sure: { say: ['You give him the thing you came on with. He turns it over twice, and tries it out on the dark. He’s better with it than you are.', KIT_TELLS], do: ['flag kit_told', 'flag kit_prop', 'lose prop'] },
            },
            {
              say: 'Swear he’ll get to do his job', if: '!bribed', hint: 'Then he has to',
              sure: { say: ['You swear it. He makes you do it properly, with your hand up. “I get to knock,” says Kit, “and I get to say it.” You say he will.', KIT_TELLS], do: ['flag kit_told', 'flag swore_kit'] },
            },
            {
              say: 'Give him the envelope', if: 'bribed', hint: 'All nine hundred crowns',
              sure: { say: ['There’s an old well under the stage. Kit drops the crowns down it, one at a time, to hear how deep it is. It’s nine hundred crowns deep. Then he wipes his hands, and looks at you quite differently.', KIT_TELLS], do: ['flag kit_told', 'unflag bribed'] },
            },
          ],
          own: {
            yes: { say: ['Kit thinks about it as a boy, and then he thinks about it as a man of forty-six. It seems to be all right with both of them.', KIT_TELLS], still: KIT_TELLS, do: ['flag kit_told'] },
            but: { say: ['It’s nearly enough, says Kit, but he’d like to see it again. He’d like to see it four times. A footlight goes out. Then he pays up.', KIT_TELLS], still: KIT_TELLS, do: ['flag kit_told', 'clock +1'] },
            wrong: { say: 'Kit says no thank you. He goes back to his bucket, and knocks twice on the air. “Act Three, Miss Fontaine,” he says. Then he looks at his own wrist, as if somebody had hold of it. When you go to leave, you find out about your laces.', still: 'Kit says no thank you, and goes back to his bucket.', do: ['heart -1'] },
          },
        },
        {
          id: 'script', kind: 'spot', optional: true, scene: 'under',
          text: [
            'Behind the biggest wheel there’s a wicker basket, and in the basket somebody has found a script. It’s A Light at Marrow Point, Act Three, in beautiful handwriting, all twelve pages of it.',
            'You can see that it’s twelve pages, because you can see the bottom of page twelve. It’s sticking out of {goat}.',
          ],
          gist: 'Under the stage the goat has found the only copy of the last act of the ghosts’ play, twelve handwritten pages, and is eating it.',
          whispers: [
            { to: 'sharp', say: 'There’s pencil in the margin of page one. “Slower, Dilly.” It’s the same hand that underlined your contract.' },
          ],
          ask: 'The goat has found the last act, and is eating it. What do you do?',
          choices: [
            {
              say: 'Pull', way: 'bold',
              yes: { say: ['You pull. {goat} pulls. It’s a fair fight, and you come away with page one and page nine, which is more of the last act than anybody has seen in forty years.', ...PAGE_NINE], do: ['flag pages', 'gain pages'] },
              but: { say: ['You pull. {goat} pulls. You come away with page one, page nine, and a set of toothmarks that you’ll be able to show people.', ...PAGE_NINE], do: ['flag pages', 'gain pages', 'heart -1'] },
              wrong: { say: 'You pull. {goat} lets go. You go backwards through the thunder machine, which is a loud way to travel, and at the end of it you’re holding page seven. All it says is, “A pause.”', do: ['heart -1', 'next harder'] },
            },
            {
              say: 'Offer {goat} your left sleeve instead', way: 'warm', hint: 'You were fond of that sleeve',
              yes: { say: ['{goat} considers the sleeve. It’s a good sleeve. There’s a swap, conducted with dignity on both sides, and you’re left with page one and page nine.', ...PAGE_NINE], do: ['flag pages', 'gain pages'] },
              but: { say: ['{goat} accepts the sleeve, and then the other sleeve, and has a look at the collar. It takes some time. In the end you’re left with page one, page nine, and one footlight fewer.', ...PAGE_NINE], do: ['flag pages', 'gain pages', 'clock +1'] },
              wrong: { say: '{goat} takes the sleeve in with page eight, as a sandwich. Nothing is left of the last act but a smell of ink, and nothing is left of your sleeve but the button.', do: ['next harder'] },
            },
            {
              say: 'Lie down, and read it as it goes in', way: 'sharp',
              yes: { say: ['You read as fast as {goat} eats. You lose two to eight, but you get all of page one, and you catch up again at page nine.', ...PAGE_NINE], do: ['flag pages'] },
              but: { say: ['You get page one. You get page nine. You read them aloud, to make sure of them. {goat} takes your elbow for page ten.', ...PAGE_NINE], do: ['flag pages', 'heart -1'] },
              wrong: { say: 'You read as fast as you can. {goat} is a quicker reader. All you get is the last word on page twelve, as it goes. The word is “Curtain”.', do: ['next harder'] },
            },
          ],
          own: {
            yes: { say: ['{goat} is so surprised that it stops chewing. That’s all you need. You get two pages back, one and nine, and most of a corner of ten.', ...PAGE_NINE], still: ['You get two pages back, one and nine.', ...PAGE_NINE], do: ['flag pages', 'gain pages'] },
            but: { say: ['It half works. {goat} gives you back the half that didn’t taste of anything, which is page one and page nine. Then it walks across your foot.', ...PAGE_NINE], still: ['You get two pages back, one and nine.', ...PAGE_NINE], do: ['flag pages', 'gain pages', 'heart -1'] },
            wrong: { say: '{goat} watches you with interest, all the way through, like somebody at a play. Somebody at a play, with something to eat. When you’ve finished, so has {goat}.', still: 'And by the time you’ve finished, so has {goat}.', do: ['next harder'] },
          },
        },
        {
          id: 'eel-line', kind: 'ask', scene: 'foyer',
          text: [
            'Back in the bar, Alf Tunny, the eel merchant, is telling everybody that he’s never cried at a play. He’s never cried at a wedding. He’s been to eleven funerals, counting his own, and he’s only ever cried at an onion.',
            'The bar takes this as a challenge.',
            '“If you could make Alf cry,” whispers Olive, “I think they’d forgive you the wait.”',
          ],
          gist: 'Alf Tunny the eel merchant says no play has ever made him cry. The company is each writing one line that might do it, for use later.',
          whispers: [
            { to: 'musician', say: 'The Smuggler party is humming that tune now. So is the Husband party. They all stop at the same note, and look round, and start again.' },
          ],
          ask: 'Write one line that would make an eel merchant cry.',
          as: 'line',
          writing: 'saying',
          hint: 'I kept your chair',
          fallback: ['I kept your chair', 'they were never just eels to me', 'I left the lamp lit, in case', 'your hat’s still on the hook', 'I only ever wanted somebody to carry the bucket', 'you never said you could swim'],
          hidden: true,
          after: 'Good. Fold it up small. You’ll be needing it.',
          do: ['flag lined'],
        },
        {
          id: 'moon', kind: 'all', scene: 'flies',
          text: [
            'The gallery has found out that it can still stamp, if everybody does it together. Dust comes down. Then a bolt.',
            'High over the stage hangs a painted moon. It’s twelve feet across, it’s made of oak, and it’s on one rope. While you’re looking, it becomes half a rope.',
            'Mr Pardoe is right underneath it. He looks up. He doesn’t run for the wings. He runs up three steps, to the door with the star on it, and stands in front of it with his arms out.',
          ],
          gist: 'The gallery’s stamping is bringing down a huge painted oak moon from above the stage. Mr Pardoe has put himself between the moon and the door with the star on it, and won’t move. Everybody must act at once.',
          whispers: [
            { to: 'warm', say: 'Everybody else is watching the moon. You’re watching his face. It isn’t himself he’s frightened for.' },
            { to: 'bold', say: 'You once told the others that you knew all about ropes. Two people have just remembered that, and they’re both looking at you.' },
          ],
          ask: 'The moon is coming down, and Mr Pardoe won’t move. What do you do?',
          jobs: [
            { say: 'Grab the rope, and don’t let go', way: 'bold' },
            { say: 'Pick up Mr Pardoe, and run', way: 'bold' },
            { say: 'Swing {goat} up as a counterweight', way: 'sharp' },
            { say: 'Pile up every cushion in the circle', way: 'sharp' },
            { say: 'Sing the gallery something with no beat', way: 'warm' },
          ],
          each: ['heart -1'],
          yes: { say: 'The moon stops one foot above Mr Pardoe’s head. Nobody breathes. For most of the house that’s no trouble. Then it goes up again, hand over hand, and the gallery apologises to it. Mr Pardoe still has his arms out.', do: ['flag moon', 'all encore +1'] },
          but: { say: 'It stops, but it stops against a wall, and a large piece falls off. A footlight goes with it. It was a full moon. Now it’s more of a half. Mr Pardoe still has his arms out.', do: ['flag half_moon', 'clock +1'] },
          wrong: { say: 'It comes down. It misses Mr Pardoe. It misses the door. It takes out two footlights, and goes through the stage, and half of it stays there. Mr Pardoe still has his arms out.', do: ['flag half_moon', 'clock +2'] },
        },
        {
          id: 'dressing-room', kind: 'spot', scene: 'door',
          text: [
            'You only stop to tie your shoe. That’s when you hear it.',
            'Somebody is humming, behind the door with the star on it. It’s a good tune. It goes along, and it gets as far as one particular note, and it stops. There’s a little wait. Then it goes back to the beginning.',
            'There’s a cup of tea outside, on the top step. It’s still hot.',
          ],
          gist: 'The player is outside the door with the star on it. Somebody inside is humming a tune that always stops at the same note. There is a hot cup of tea on the step.',
          whispers: [
            { to: 'musician', say: 'You know why it stops there. It isn’t that she’s forgotten it. That note is a cue. She’s waiting for somebody else to do something.' },
            { to: 'stagehand', say: 'There’s no bolt on the outside of that door, and no lock. Nobody’s keeping anybody in.' },
          ],
          ask: 'Somebody is humming behind the door with the star on it. What do you do?',
          choices: [
            {
              say: 'Sit down on the step and listen', way: 'warm',
              yes: { say: 'After a while you can hear all the rest of it. A brush. A hairpin. Somebody doing up a shoe. And then a woman’s voice, to nobody, quite happily. “Any minute now.”', do: ['flag heard'] },
              but: { say: 'It’s such a good tune that you hear it eleven times, and a footlight goes out. After the eleventh there’s a woman’s voice, to nobody, quite happily. “Any minute now.”', do: ['flag heard', 'clock +1'] },
              wrong: { say: 'You put your ear to the door. {goat}, who’s fond of you, puts its head to the other ear. It’s a hard door. “Not yet, dear,” says a woman’s voice inside. “I haven’t had my call.”', do: ['flag heard', 'heart -1'] },
            },
            {
              say: 'Push a note under the door', way: 'sharp',
              yes: { say: 'You write, “Who are you?” It goes under. There’s a rustle, and it comes back. Below your writing, in a hand with a great many curls in it, somebody has put, “Is it time?”', do: ['flag note'] },
              but: { say: 'You write, “Who are you?” It comes back with the spelling corrected, and below that, “Is it time?” You turn round. Mr Pardoe is on the bottom step, and there’s nothing wrong with his eyes.', do: ['flag note', 'next harder'] },
              wrong: { say: 'You’ve got it halfway under when a well-polished shoe comes down on it. Your fingers are still there. “She’s resting,” says Mr Pardoe.', do: ['heart -1', 'next harder'] },
            },
            {
              say: 'Try the handle', way: 'bold', hint: 'He’ll hear it',
              yes: { say: 'It turns. It isn’t locked, and it never has been. “One does not go on until one is called,” says a woman’s voice, very grandly. Then, not grandly at all, “Is it nearly me?”', do: ['flag tried'] },
              but: { say: 'It turns. It isn’t locked. “Is it nearly me?” says a woman’s voice. Then there are feet on the path behind you, and Mr Pardoe takes your hand off the handle, one finger at a time.', do: ['flag tried', 'next harder'] },
              wrong: { say: 'You put your hand on the handle and your foot in the tea. You go down all three steps together, you and the cup. “Careful, dear,” says a woman’s voice, behind the door. “They’re steep.”', do: ['flag tried', 'heart -1'] },
            },
          ],
          own: {
            yes: { say: 'The humming stops. “Is that my call?” says a woman’s voice. There’s a pause, and it’s hard to know what to put in it. “No?” says the voice. “Never mind. I’m quite ready.”', still: 'The humming stops. “Is that my call?” says a woman’s voice, from behind the door. “No? Never mind. I’m quite ready.”', do: ['flag heard'] },
            but: { say: 'The humming stops. “Is that my call?” says a woman’s voice. You’d answer, but Mr Pardoe has come up behind you, and is shaking his head, and goes on shaking it until a footlight goes out.', still: 'The humming stops. “Is that my call?” says a woman’s voice, from behind the door. “No? Never mind. I’m quite ready.”', do: ['flag heard', 'clock +1'] },
            wrong: { say: 'The humming stops. So do you, because Mr Pardoe has got you by the collar. He’s seventy-one, and he’s been hauling ropes since he was twelve. It’s like being picked up by a gate.', do: ['heart -1', 'next harder'] },
          },
        },
        {
          id: 'twist', kind: 'tell', key: true, scene: 'door',
          text: [
            'Mr Pardoe comes along to fetch her teacup, and finds you on the steps. He looks at the cup. Then he sits down. Nobody at the Paragon has ever seen him sit.',
            '“Miss Fontaine asked me to watch from the front, for once,” he says. “Bought me the seat. So I took her tea in early. And she’d died. Quite quietly, in her chair, in her costume, ready to go on.”',
            '“The boy had his hand up to knock. I caught hold of it. And I went out and told them there’d be a short interval.”',
            'He looks at the door.',
            '“I never said how short.”',
            'Behind it a hairpin drops into a dish. Miss Fontaine has been ready for forty years. Nobody has told her. Nobody has called her.',
          ],
          gist: 'On the steps outside the door with the star on it, Mr Pardoe sits down and tells the company what happened on the night the play stopped.',
          whispers: [
            { to: 'warm', say: 'There’s room on the step beside him.' },
          ],
          do: ['flag known'],
        },
        {
          id: 'contract', kind: 'vote', scene: 'wings',
          text: [
            'So that’s who the rule is for. It was never eight hundred people he was keeping. It was one.',
            'If the last act is played, somebody has to call her. She’ll go on, and when it’s over she’ll go. So will everybody else.',
            '“Or you could not,” says Mr Pardoe.',
            'On the other side of the curtain, the house is asking Olive what the hold-up is.',
            { if: 'promised', say: 'You told them dawn. They have it in pencil.' },
          ],
          gist: 'The company knows the truth now. The house wants its last act, and playing it means calling Miss Fontaine, who will then be gone. Mr Pardoe is asking them not to.',
          whispers: [
            { to: 'stagehand', if: 'cast.stagehand', say: 'This would be a good moment to go back and read your secret again.' },
            { to: 'anyone', say: 'Mr Pardoe has buttoned his waistcoat up wrong. You’d bet he hasn’t done that in forty years.' },
          ],
          ask: 'You’re going to give them their last act. What do you tell Mr Pardoe?',
          choices: [
            {
              say: 'Tell him to his face that we’re playing it', hint: 'There goes the money',
              sure: { say: 'You tell him to his face. He gets out the contract, and he tears it in half along the fold, because he does everything neatly. “That’s nine hundred crowns,” he says. “I’d have given you a good deal more not to.”', do: ['flag told_him', 'all encore +1'] },
            },
            {
              say: 'Say “Of course not”, and build it behind his back', hint: 'He’ll find out',
              sure: { say: 'He thanks you. He shakes hands with every one of you, and then he shakes hands with {goat}. He goes off to put the kettle on. You wait until he’s round the corner, and then you go to look for a hammer.', do: ['flag behind', 'next harder'] },
            },
            {
              say: 'Put it to the house', hint: 'That’ll cost a footlight',
              sure: { say: 'You put your heads round the curtain and ask. There are eight hundred ayes. Somebody at the back asks what the question was. There are another eight hundred ayes. It costs you a footlight, and they can probably hear it in Yon.', do: ['flag asked_house', 'clock +1'] },
            },
          ],
        },
      ],
    },
    {
      title: 'Who’s There?',
      goal: 'Give the house its last act, before the footlights go out.',
      before: [
        'You opened the Paragon Theatre for a house full of ghosts who want the last act of a play that stopped forty years ago. Your contract says they mustn’t have it.',
        'Now you know why. Miss Fontaine, who was in it, died quietly in her chair that night, dressed and ready. Mr Pardoe never let anybody call her. She’s still waiting for the knock.',
        { if: 'told_him', say: 'You’ve told him you’re playing it.' },
        { if: 'behind', say: 'You’ve told him you aren’t playing it. You’ve borrowed his hammer.' },
        { if: 'asked_house', say: 'You asked the house, and the house said aye.' },
        { if: 'swore_kit', say: 'You’ve sworn to Kit, the call-boy, that he’ll get to do his job.' },
      ],
      beats: [
        {
          id: 'stair', kind: 'spot', key: true, scene: 'door',
          text: [
            'You’ve got one plank up when Mr Pardoe comes back. He’s finished with sitting down. He’s in front of the door with the star on it, and he’s holding the mallet.',
            'Every act at the Paragon begins with that mallet, three bangs on the boards. No mallet, no act. He’s seventy-one, and he’s never hit anything with it but the floor.',
            { if: 'told_him', say: '“You told me to my face,” he says. “I’ll give you that. You still aren’t having it.”' },
            { if: 'behind', say: '“I heard hammering,” he says. “I thought, that’s a loud way of not doing something.”' },
            { if: 'asked_house', say: '“I heard them,” he says. “I’ve heard them every night for forty years.”' },
            { if: 'bribed | sly', say: '“And I paid you,” he says. “Twice.”' },
          ],
          gist: 'Mr Pardoe is standing in front of Miss Fontaine’s door with the mallet that begins every act. The company can’t start the last act without the mallet, and it would go much better with him on their side.',
          whispers: [
            { to: 'light', say: 'He’s holding it by the wrong end.' },
            { to: 'wardrobe', say: 'He’s shivering. He seems to have come out without his coat.' },
          ],
          ask: 'Mr Pardoe is between you and the door, with a mallet. How do you get past him?',
          choices: [
            {
              say: 'Ask him what she was like', way: 'warm',
              yes: { say: 'Nobody has asked him that in forty years. It takes him a while to find the beginning. She was born Dilly Fitch. She put vinegar on everything. She could be grand for exactly one sentence. By the time he’s finished, he’s given you the mallet to hold, so that he can do her hands.', do: ['flag pardoe'] },
              but: { say: 'He tells you all of it. Dilly Fitch, and the vinegar on everything, and how she could be grand for exactly one sentence. He does the voice. It takes a footlight, and at the end of it he can’t think where he’s put the mallet. You’re holding it.', do: ['flag pardoe', 'clock +1'] },
              wrong: { say: '“She was always ready,” says Mr Pardoe, and that’s as far as he gets. He sits down against the door, and he won’t look round, and he pushes the mallet away along the step. You’ll have to build it over the top of him.', do: ['next harder'] },
            },
            {
              say: 'Take the mallet off him', way: 'bold', hint: 'You’ll have the mallet. You won’t have him',
              yes: { say: 'It comes out of his hand quite easily. He looks at the hand. Then he goes back to his corner, and stands there with his face to the ropes. You have a mallet.', do: ['flag mallet', 'gain mallet'] },
              but: { say: 'You get it, thumb first. He’s worried about the thumb. He finds a bandage, and he ties it for you. Then he goes back to his corner, and stands there with his face to the ropes.', do: ['flag mallet', 'gain mallet', 'heart -1'] },
              wrong: { say: 'He’s stronger than he looks, and he looks quite strong. You do end up with the mallet. You end up with it in the orchestra pit. By the time you’ve climbed out, he’s gone, and a footlight has gone too.', do: ['flag mallet', 'gain mallet', 'heart -1', 'clock +1'] },
            },
            {
              say: 'Say, “Stand by, Mr Pardoe”', way: 'sharp',
              yes: { say: '“Standing by,” says Mr Pardoe, before he can stop himself. He’s halfway to his corner, with one hand out for the ropes, when he sees what you’ve done. He stands there. “House lights,” he says, at last. “If we’re doing it, we’ll do it properly.”', do: ['flag pardoe'] },
              but: { say: '“Standing by,” says Mr Pardoe, before he can stop himself. Then he looks at you. “That was low,” he says. He does go to his corner, and he does take hold of the ropes. But for the next half an hour he’ll only speak to {goat}.', do: ['flag pardoe', 'next harder'] },
              wrong: { say: '“I’ve been standing by,” says Mr Pardoe, “for forty years.” You look for an answer to that, and a footlight goes out while you’re looking. He leaves the mallet on the step, and goes to stand in his corner.', do: ['clock +1'] },
            },
            {
              say: 'Give him the ticket for Row A, Seat One', if: 'ticket', hint: 'It’s the only one there is',
              sure: { say: 'He reads the front of it. He turns it over, and he reads the back. “She paid for this herself,” he says. “I said I’d come round. I said I’d only be a minute.” He puts down the mallet, because he needs both hands to hold it.', do: ['flag pardoe', 'lose ticket'] },
            },
            {
              say: 'Tell him who gave the flowers a drink', if: 'watered',
              sure: { say: 'It was only cold tea, you say. “I let them go dry,” says Mr Pardoe. “Forty years, and I’ve never once let them go dry. I was watching the show.” He looks at the mallet as if somebody had left it with him, and he hands it to you.', do: ['flag pardoe'] },
            },
          ],
          own: {
            yes: { say: 'Mr Pardoe has been getting ready for an argument. He hasn’t got anything ready for that. He looks at you, and he looks at the mallet. “Well,” he says, “you’ll want somebody on the ropes,” and he goes and stands by them.', still: '“Well,” says Mr Pardoe, “you’ll want somebody on the ropes.” He puts down the mallet, and goes and stands by them.', do: ['flag pardoe'] },
            but: { say: 'It’s a near thing. He gets as far as saying no. Then the humming starts up again behind him, and he loses his place. “Five minutes,” he says. It takes him ten, and it takes a footlight. But he puts down the mallet.', still: '“Five minutes,” says Mr Pardoe. It takes him ten. But he puts down the mallet, and goes and stands by the ropes.', do: ['flag pardoe', 'clock +1'] },
            wrong: { say: 'Mr Pardoe waits politely until you’ve finished. “Thank you,” he says. “We’ll let you know.” You’ve heard that at the end of every audition you’ve ever done. He puts the mallet down, and turns his back, and leaves you to it.', still: 'Mr Pardoe puts the mallet down, and turns his back, and leaves you to it.', do: ['next harder'] },
          },
        },
        {
          id: 'lighthouse', kind: 'all', scene: 'rock',
          text: [
            'Now you need a lighthouse. Every door in this building has gone as soft as cake, except for one. So the lighthouse goes up round that one.',
            'For two whole acts they saw this play from indoors, by the fire. Tonight they’ll see it from outside, on the rock, in the rain, with whoever it is that knocks.',
            {
              if: 'pardoe',
              say: 'Mr Pardoe is on the ropes. “Left a bit,” he says. “Mind the trap.”',
              else: 'Mr Pardoe has his back to you. Now and then he says, “Not there,” to the wall.',
            },
            { if: 'flattered', say: 'He’s told each of you tonight, in private, that you’re the only one who can act. Now you can hear him telling {goat}.' },
          ],
          gist: 'The company is building a home-made lighthouse on stage, round Miss Fontaine’s real door, so that the audience will see the last act from outside in the storm.',
          whispers: [
            { to: 'anyone', say: 'The paint on the rock is still wet. You’ve just sat on it. Nobody’s noticed yet.' },
          ],
          ask: 'You have half an hour to build a lighthouse. What’s your job?',
          jobs: [
            { say: 'Haul the tower up, hand over hand', way: 'bold' },
            { say: 'Stand at the top, and be the top', way: 'bold' },
            { say: 'Turn the trunk into a rock', way: 'sharp' },
            { say: 'Hang up the painted moon for a lamp', way: 'sharp' },
            { say: 'Talk Row F into being the sea', way: 'warm' },
          ],
          hard: '!pardoe',
          each: ['heart -1'],
          yes: {
            say: [
              'It’s the best thing you’ve ever built. It’s also the only thing you’ve ever built. The rock is the trunk, with a cloth over it, and something in there has shifted. It may be {trunk}. Row F makes a beautiful sea, once it’s been asked not to wave to people it knows.',
              { if: 'half_moon', say: 'And the lamp is only half a moon, so it goes dark every other time it comes round. That’s exactly what a lighthouse does.' },
            ],
            do: ['all encore +1'],
          },
          but: {
            say: [
              'It’s a lighthouse, so long as you stand over there. It leans a little, like somebody trying to hear. The rock is the trunk, with a cloth over it. Something in there has rolled to one end, possibly {trunk}, and the rock falls over. Putting it back takes a footlight.',
              { if: 'half_moon', say: 'But the lamp is only half a moon, so it goes dark every other time it comes round. That’s exactly what a lighthouse does.' },
            ],
            do: ['clock +1'],
          },
          wrong: { say: 'It goes up. It comes down again, on the sea. Row F is very brave about it. What goes up the second time is less of a lighthouse and more of a light shed. But it has a lamp, and it has the door, and it’s only cost you a footlight.', do: ['flag shed', 'clock +1'] },
        },
        {
          id: 'curtain-up', kind: 'spot', scene: 'footlights',
          text: [
            { if: 'mallet', say: 'You do the three bangs yourself. “Harder,” says Mr Pardoe, from his corner, without turning round.', else: 'Three bangs on the boards.' },
            'The curtain goes up on the last act. Nobody has ever seen it before. That includes you.',
            { if: 'peace', say: 'Row C is holding hands, husbands and smugglers both.' },
            { if: 'promised', say: 'Eight hundred people get out a list and tick something off.' },
            { if: 'said_no', say: '“I thought they said no,” says somebody. “Shh,” says everybody.' },
            { if: 'played', say: 'Somebody hopes aloud that it isn’t “{play}” again.' },
            { if: 'speech', say: 'Somebody in the gallery wants to know if this is the one with the king in it.' },
            'Then nobody says anything at all. It’s your line. There isn’t one.',
          ],
          gist: 'The last act has just begun in front of eight hundred ghosts. Nobody, on stage or off it, knows how it goes. The player has to open it, on the rock outside the lighthouse.',
          whispers: [
            { to: 'lead', say: 'Mr Wray has put his pencil down. You’ve never seen him do that. You don’t know what it means.' },
            { to: 'understudy', say: 'In Row G an old lady is pointing at the stage and telling the people on both sides of her something. She looks delighted.' },
          ],
          ask: 'The last act has begun, and nobody knows how it goes. How do you open it?',
          choices: [
            {
              say: 'With a storm they can feel in the gallery', way: 'bold',
              yes: { say: 'You give them so much weather that a slate comes off the real roof, and some real weather comes in after it. All over the house people turn their collars up. After that nobody needs telling where they are.', do: ['encore +1'] },
              but: { say: 'It’s a good storm. It’s so good that Row C gets under its seats, and has to be talked out again one hat at a time. A footlight goes out. The lighthouse stays up, though.', do: ['clock +1'] },
              wrong: { say: 'You take hold of the thunder sheet, which is ten feet of tin, and shake it. Then it has a turn. The house can’t tell which of you is winning, but it’s on the side of the tin.', do: ['heart -1'] },
            },
            {
              say: 'Quietly, as if you were telling a friend', way: 'warm',
              yes: { say: '“It was a bad night,” you say, “and she was on her own.” You don’t say it loudly. All the way up to the gallery you can hear them lean in.', do: ['encore +1'] },
              but: { say: '“It was a bad night,” you say, quietly, and they lean in to hear. When eight hundred ghosts lean in, it’s like opening every window in the street. You get through it with your teeth chattering. They think it’s acting.', do: ['heart -1'] },
              wrong: { say: 'You say it quietly. The gallery asks you to speak up. You speak up. The stalls ask you to speak down. By the time everybody’s happy a footlight has gone, and nobody can remember what you said.', do: ['clock +1'] },
            },
            {
              say: 'Say, “Forty years later”', way: 'sharp',
              yes: { say: '“Forty years later,” you say. There’s a silence, while eight hundred people work it out. Then they laugh, all of them, right up to the roof, and the dust comes down like snow. You hadn’t planned the snow. It’s perfect.', do: ['encore +1'] },
              but: { say: '“Forty years later,” you say. “Forty-one in March,” says Row C, and there has to be a discussion. It takes exactly one footlight.', do: ['clock +1'] },
              wrong: { say: '“Forty years later,” you say. The gallery thinks you mean another forty, and starts looking for its hat. A footlight goes out before you can get it to sit down.', do: ['clock +1', 'next harder'] },
            },
            {
              say: 'Play it exactly as it’s written', if: 'pages', hint: 'You only have pages one and nine',
              sure: { say: 'You play page one. Then you play page nine. The house sits very still, wondering what became of the seven in between. “Modern,” says Mr Wray, at last. You look round at {goat}, who knows the rest of it, and isn’t telling.', do: ['next harder'] },
            },
          ],
          own: {
            yes: { say: 'Nobody has ever begun a last act like that. Row C looks at Row D. Row D shrugs. Then the whole house shuffles forward to the edge of its seat, and stays there.', do: ['encore +1'] },
            but: { say: 'It’s a fine beginning. But there’s a late arrival, and he wants to know what he’s missed. It’s forty years. Telling him takes a footlight.', do: ['clock +1'] },
            wrong: { say: 'You’re just getting to the good part when the rock, which is a trunk with a cloth on it, rolls over. You go off sideways, with one arm still out. The house thinks that’s how it goes, and makes a note.', do: ['heart -1'] },
          },
        },
        {
          id: 'procession', kind: 'spot', if: 'guessed', scene: 'rock',
          text: [
            'This is where it gets out of hand.',
            'The house has had forty years to decide who was at that door, and it isn’t going to sit still for it now. Every party has sent up its own candidate. They come out of the wings one at a time, in your costumes, and stand on the rock in the rain.',
            'There’s the husband. There’s the smuggler. And there’s {guess}.',
            'The house roars for every one of them.',
            'Then, a bit at a time, it goes quiet. They’re all looking at the door with the star on it. It’s still shut. Not one of them has knocked.',
          ],
          gist: 'Everybody whom the house thinks might have been at the lighthouse door has come on stage in costume, all at once. The rock is crowded, the house has gone quiet, and nobody has knocked.',
          whispers: [
            { to: 'anyone', say: 'Don’t look now, but {guess.any} has just winked at you.' },
          ],
          ask: 'The rock is crowded, the door is shut, and not one of them has knocked. What do you do?',
          choices: [
            {
              say: 'March them all off again', way: 'bold',
              yes: { say: 'They go, in a line, like a school. The last one stops beside you, and looks back at the door. “It was never going to be me, was it?” You turn round to see which of them it was, but it’s too dark.', do: ['encore +1'] },
              but: { say: 'They go, in a straight line, and you’re standing on it. They all go through you, one after another, and every one of them says excuse me. By the end you can’t feel your knees.', do: ['heart -1'] },
              wrong: { say: 'They don’t weigh anything, and you do. So when it comes to pushing, there’s only one person on that rock who can be pushed over. You land in the sea. Row F says you’re heavier than you look.', do: ['heart -1'] },
            },
            {
              say: 'Explain that they’re all one family', way: 'sharp',
              yes: { say: 'It’s quite simple. The husband’s aunt married the smuggler, and {guess.any} is on the mother’s side. Row C draws it out on the back of a programme. And for the first time in forty years, Row C agrees.', do: ['flag one_family'] },
              but: { say: 'It’s quite simple until you get to the cousins. Row C wants to know how {guess.any} comes into it. It has to be drawn on a board, and a footlight goes out while somebody finds the chalk.', do: ['flag one_family', 'clock +1'] },
              wrong: { say: 'You get as far as the will. Then somebody asks who’s been left the lighthouse. It’s a real family fight, the kind with elbows, and you’re in the middle of it.', do: ['heart -1'] },
            },
            {
              say: 'Go up to the door, and just stand there', way: 'warm',
              yes: { say: 'You go up the steps and stand there, and you don’t do anything. In the quiet they can all hear what you can hear. Somebody’s humming. “She never went home,” whispers Olive. “Do you know, we never thought to ask.”', do: ['flag hush'] },
              but: { say: 'You go up the steps and stand there. The quiet has to go all the way up to the gallery and back, and a footlight goes out while it does. Then they can all hear the humming. “She never went home,” whispers Olive. “We never asked.”', do: ['flag hush', 'clock +1'] },
              wrong: { say: 'You go up the steps, and so does everybody else on the rock, all at once. They’re narrow steps. You’re the only one who bruises.', do: ['heart -1'] },
            },
          ],
          own: {
            yes: { say: 'The husband and the smuggler both turn round to look. Then they look at each other. “After you,” says the smuggler. They go off together, and the others go after them, and the rock is empty again.', still: '“After you,” says the smuggler to the husband. They go off together, and the others go after them, and the rock is empty again.' },
            but: { say: 'It clears the rock. They all go off. Then they all come back on, because they’ve left their hats, and a footlight goes out somewhere round the fourth hat.', still: 'They all go off, in the end. Then they all come back on, because they’ve left their hats.', do: ['clock +1'] },
            wrong: { say: 'It’s a small rock, and there’s a crowd on it. Somebody says, “Mind your backs.” Everybody minds their backs but you. You land in the sea, and Row F puts you back.', do: ['heart -1'] },
          },
        },
        {
          id: 'pan-back', kind: 'spot', scene: 'stalls',
          text: [
            'It’s going well. That’s when a large man stands up in the middle of Row M.',
            '“Sorry,” shouts Alf Tunny, eels. “Don’t mind me. Only I left a pan on, Thursday, and I can smell it.”',
            'Now that he’s said so, so can everybody. It smells of eels, and it’s getting worse.',
            { if: 'pan', say: '“Somebody did say they’d see to it,” he shouts, and he looks along the lot of you, quite kindly.' },
            'It’s two streets to Tanner’s Lane. The lamp is going round. Eight hundred people are waiting for the next line.',
          ],
          gist: 'In the middle of the last act Alf Tunny, the eel merchant’s ghost, stands up in Row M because he can smell the pan he left on at home, two streets away. The show has stopped for it.',
          whispers: [
            { to: 'light', say: 'Row M is looking at you as if you’d brought the eels.' },
          ],
          ask: 'Alf’s pan is still on, two streets away, in the middle of the last act. What do you do?',
          choices: [
            {
              say: 'Run for it: two streets there, two streets back', way: 'bold',
              yes: { say: 'You’re out by the coal hole, over a wall, in at a green door, and back before the thunder has finished. You’ve brought the pan. You put it at the front of the stage, where he can see it. Alf takes off his hat to it. It’s the first time he’s got hold of that hat since Thursday.', do: ['flag pan_off'] },
              but: { say: 'You’re there and back inside one long roll of thunder, and you’ve brought the pan. You minded the step going in. You forgot about it coming out.', do: ['flag pan_off', 'heart -1'] },
              wrong: { say: 'It turns out there are two green doors in Tanner’s Lane. You come back with two pans. One of them is Alf’s. The other was going to be somebody’s breakfast, and they’ve followed you as far as the foyer. A footlight goes out.', do: ['flag pan_off', 'clock +1'] },
            },
            {
              say: 'Tell him you took it off hours ago', way: 'sharp', hint: 'You didn’t',
              yes: { say: '“Oh!” shouts Alf. “You might have said!” He sits down, smiling all over his face. The smell gets worse. The whole of Row M turns and looks at you, and not one of them says a word.', do: ['flag pan_lie'] },
              but: { say: '“What colour was it?” shouts Alf. Black, you say. “That’s the one!” shouts Alf, and he sits down happy. It didn’t use to be black.', do: ['flag pan_lie', 'next harder'] },
              wrong: { say: '“Did you mind the step?” shouts Alf. What step, you say. It goes very quiet. “There’s a step,” says Alf. He doesn’t shout it. A footlight goes out.', do: ['flag pan_lie', 'clock +1'] },
            },
            {
              say: 'Put the pan in the play', way: 'warm',
              yes: { say: '“In the lighthouse,” you say, “there was a pan on. She’d clean forgotten it. And somebody leaned across, and took it off the heat, and said, there, that’s done.” Row M breathes out. Alf sits down. So does the smell.', do: ['flag pan_play', 'encore +1'] },
              but: { say: '“In the lighthouse,” you say, “there was a pan on, and somebody took it off the heat.” “What was in it?” shouts Alf. Eels, you say. “How were they?” It costs you a footlight. They were very good eels.', do: ['flag pan_play', 'clock +1'] },
              wrong: { say: 'You say there’s a pan on in the lighthouse, and you show them how it’s taken off the heat, with your bare hand. The pan isn’t there. The blister is.', do: ['flag pan_play', 'heart -1'] },
            },
          ],
          own: {
            yes: { say: 'Alf listens right to the end. “That’ll do,” he shouts. “That’s all I wanted. Somebody to take an interest.” He sits down, and after a bit you notice that the smell has gone.', still: '“That’ll do,” shouts Alf. “That’s all I wanted. Somebody to take an interest.” He sits down, and after a bit you notice that the smell has gone.', do: ['flag pan_done'] },
            but: { say: 'It settles him. He sits down. Then he stands up again to say thank you, and Row N has to ask him to sit down, and he has to say sorry to Row N. It’s all very civil, and it costs a footlight.', still: 'It settles Alf. He sits down. Then he stands up again to say thank you, and Row N has to ask him to sit down.', do: ['flag pan_done', 'clock +1'] },
            wrong: { say: 'Alf says not to trouble, he’ll go himself, and he sets off by the shortest way. The shortest way is through you. Row M fetches him back. He comes back by the same way.', do: ['heart -1'] },
          },
        },
        {
          id: 'storm', kind: 'all', scene: 'rock',
          text: [
            'There’s grey under the street doors. In Row M you can see the pattern on the seats.',
            'So it has to be now. This is the storm from the end of Act Two. They’ve had it in their heads for forty years, and it’s grown. You haven’t got a machine for that. You’ve only got you.',
            { if: 'alf_job', say: 'Alf Tunny, Head of Weather, has come down to the front, and is rolling up his sleeves.' },
          ],
          gist: 'Dawn is close, and the ghosts are getting thin. The whole company has to be the storm that ended Act Two, every part of it, with nothing but themselves.',
          whispers: [
            { to: 'conjuror', say: 'You know how all of this is done. You’ve just looked at the sea, and got your feet out of the way.' },
          ],
          ask: 'You’re the storm. Which part of it are you?',
          jobs: [
            { say: 'The thunder, jumping up and down in the wings', way: 'bold' },
            { say: 'The gull, and you mean it', way: 'bold' },
            { say: 'The rain, with a tray of dried peas', way: 'sharp' },
            { say: 'The lamp, going round and round', way: 'sharp' },
            { say: 'The wind, with everything in your lungs', way: 'warm' },
          ],
          hard: 'shed',
          each: ['heart -1'],
          yes: {
            say: [
              'Row A gets wet. Hats go in the circle. The lamp comes round, and the thunder comes in underneath it, and the gull is so good that somebody throws it a crust.',
              { if: 'alf_job', say: 'Alf does the last clap himself. They hear it in Tanner’s Lane.' },
              {
                if: 'lined',
                say: 'Then all of it stops at once. And into the quiet one of you says, all in one breath, “{line}.” There isn’t a sound. Then Alf Tunny, in Row M, wants to know who’s brought an onion.',
                else: 'Then all of it stops at once.',
              },
            ],
            do: ['all encore +1'],
          },
          but: {
            say: [
              'It’s a storm with some gaps in it. The rain has to stop and find its peas. The gull comes in twice. But Row A has turned its collars up, and you’re wet through, and you couldn’t say any more what with.',
              {
                if: 'lined',
                say: 'Then all of it stops at once. And into the quiet one of you says, all in one breath, “{line}.” Alf Tunny, in Row M, blows his nose. It’s louder than the thunder was.',
                else: 'Then all of it stops at once.',
              },
            ],
          },
          wrong: {
            say: [
              'The storm gets away from you, and goes round the rock the wrong way. A footlight goes out. For a minute or two it’s the realest storm any of you has ever been in, and nobody in the house can see a thing.',
              {
                if: 'lined',
                say: 'Then all of it stops at once. And out of the heap one of you says, all in one breath, “{line}.” It isn’t how you’d planned it. In Row M an eel merchant is looking for a handkerchief.',
                else: 'Then all of it stops at once.',
              },
            ],
            do: ['clock +1'],
          },
        },
        {
          id: 'who-knocks', kind: 'vote', key: true, scene: 'rock',
          text: [
            'And this is where the play stopped.',
            'A storm. A woman alone in a lighthouse. Now it wants a knock at the door.',
            'Behind the star, the humming has stopped too. Whoever knocks is who it was, all along. And when the act is over she’ll go, and so will the house.',
            'Kit, the call-boy, was sent to call her forty years ago. He’s still got his hand up.',
            { if: 'swore_kit', say: 'You gave him your word.' },
            { if: 'pardoe', say: 'Mr Pardoe has taken off his cap.' },
            { if: 'note', say: 'You’ve still got her note. “Is it time?”' },
            'Or it could be one of you. Or you could say there’ll be a short interval. It’s worked before.',
          ],
          gist: 'The last act has come to the knock on the lighthouse door, which is also Miss Fontaine’s call. The company must choose who knocks. When the play is over she and all the ghosts will be gone.',
          whisperEach: [
            'She’s happy in there. She doesn’t know. You could leave it like that.',
            'Everybody ought to be told when it’s time. You’d want to be.',
            'Mr Pardoe has never said goodbye to her. He’s never told anybody that he hasn’t.',
            'Kit has had one small job to do for forty years.',
            'Row C has had a lovely forty years. Somebody ought to say so.',
            'Nine hundred crowns would mend the wagon. Nobody would ever have to know.',
          ],
          ask: 'Somebody has to knock on that door. Who?',
          choices: [
            {
              say: 'Mr Pardoe', if: 'pardoe', hint: 'Then Kit never gets his turn',
              sure: { say: ['“Me?” says Mr Pardoe. “I’m not in it.” Nobody says anything. He looks at his boots. “No,” he says. “I suppose I am.”', { if: 'swore_kit', say: 'Kit puts his hand down. You gave him your word, and he doesn’t mention it.' }], do: ['flag by_pardoe', 'name least knocker'] },
            },
            {
              say: 'Kit, the call-boy', hint: 'It’s all that’s keeping him here',
              sure: { say: 'Kit wipes his hand on his jacket. He flattens his hair. “I know it,” he says. “I know it by heart.” Forty years ago Mr Pardoe caught hold of that hand. This time he looks at it as it goes past, and he lets it go.', do: ['flag by_kit', 'name least knocker'] },
            },
            {
              say: 'One of us', hint: 'She’s never met you. It could be any of you',
              sure: { say: 'She isn’t expecting any of you. So it might as well be any of you. It goes quiet in the wings, and everybody finds something to look at on the floor, and the light starts to go along the line.', do: ['flag by_us', 'name least knocker'] },
            },
            {
              say: 'Nobody. Tell them there’ll be a short interval', hint: 'She’ll never know. You do get paid',
              sure: { say: 'Nobody knocks. You can hear it. Eight hundred people are leaning forward, and they stay like that for a long time. Then, a row at a time, they lean back.', do: ['flag nobody'] },
            },
          ],
        },
        {
          id: 'knock', kind: 'spot', key: true, if: '!nobody', scene: 'door', light: 'knocker',
          text: [
            { if: 'by_pardoe', say: 'Mr Pardoe goes up the three steps as if there were thirty. He lifts his hand. It won’t knock. He looks round. “I’ll stand here,” he says. “Only, somebody give me the knock.”' },
            { if: 'by_kit', say: 'Kit goes up the steps. He clears his throat, and he knocks. His hand goes into the door up to the elbow, without a sound. He looks at it. Nobody had thought of that.' },
            { if: 'by_us', say: 'The light stops. It’s stopped on you, {who}. You go up the three steps. You lift your hand.' },
            'On a stage, a knock is never made on the door. It’s made out of sight, on whatever’s nearest.',
            'Eight hundred people are holding their breath. They haven’t needed it for years.',
          ],
          gist: 'The whole house is silent. One of the company has to make the sound of the knock that calls Miss Fontaine to the last act.',
          whispers: [
            { to: 'light', say: 'Take your time. They have.' },
          ],
          ask: 'Hush, everybody. {who}, knock twice on the table in front of you.',
          choices: [
            {
              say: 'Knock twice on the table in front of you',
              sure: {
                say: [
                  'Nothing.',
                  { if: 'by_kit', say: '“Act Three, Miss Fontaine,” says Kit. His voice only cracks once.' },
                  'Then a chair is pushed back. There are footsteps, four of them. And a voice says, “Come in out of the weather, whoever you are.”',
                  { if: 'prompt', say: 'It’s the line she gave you, hours ago, when you’d lost your own. It was hers. She’s been keeping it ready.' },
                  'The door with the star on it opens. She sees the rock, and the rain, and eight hundred people on the edge of their seats.',
                  '“Oh,” says Miss Fontaine. “You waited.”',
                ],
              },
            },
          ],
        },
        {
          id: 'is-it-time', kind: 'spot', key: true, if: 'full', scene: 'door',
          text: [
            'It’s very quiet. Somewhere in the dark {goat} is eating a programme.',
            'Then, behind the door with the star on it, somebody puts down a hairbrush.',
            '“Is it time?” says a woman’s voice.',
          ],
          gist: 'The footlights have gone out, the audience has faded with the dawn, and the show has failed. In the dark a voice behind the door with the star on it asks the player if it is time.',
          ask: 'In the dark, a voice behind a door asks, “Is it time?” What do you say?',
          choices: [
            {
              say: 'Say, “Nearly”',
              sure: { say: '“Nearly,” you say. “Thank you, dear,” says the voice. “No hurry. I’m quite ready.” And the humming starts again, from the beginning.' },
            },
            {
              say: 'Say, “Yes”',
              sure: { say: 'The door opens. There’s nobody there that you can see. But something goes past you with a rustle, right down to the front of the stage, and stops. “Oh,” says the voice. “They couldn’t wait.” There’s a good deal you could say to that. She goes back in, and shuts the door quite gently.' },
            },
            {
              say: 'Say nothing, and tiptoe away',
              sure: { say: 'You go on tiptoe. Everybody goes on tiptoe. It’s a thing that can’t be explained to a goat. “I can hear hooves,” says the voice, with interest.' },
            },
          ],
          own: {
            yes: { say: 'There’s a long pause on the other side of the door. “That’s kind of you,” says the voice. “I’ll be here.” And the humming starts again, from the beginning.' },
            but: { say: '“I’m so sorry,” says the voice, “I didn’t quite catch that. I was doing my hair.” You try to think how to put it. By the time you’ve thought, she’s humming.' },
            wrong: { say: 'You don’t get to the end of it. Mr Pardoe has come along the path with a cup of tea. He puts one finger to his lips, and he shows you the way to the coal hole.' },
          },
        },
      ],
    },
  ],

  endings: [
    {
      id: 'dark', title: 'Dark', if: 'full',
      say: [
        'You leave by the coal hole, with no fee and a good deal of coal.',
        { if: 'refused', say: 'Mr Pardoe still has the key.' },
        { if: '!known', say: 'It’s years before anybody tells you. She died in her chair, forty years ago, dressed and ready, and he’s never let them call her.' },
        'Behind you the Paragon looks just as it did when you came. There are boards on the windows, and a tree growing out of the box office. Through a gap in the boards you can see one small light going past, slowly, so as not to spill the tea.',
        ...PAN,
        'It was a job, and it didn’t come off. You’ve had others. You agree not to talk about it.',
        'But once a year, on that night, wherever the wagon has stopped, there’s a knock at the door. Two knocks, very polite. You open it, and there’s nobody there. There’s only a voice, saying, “Is it time?”',
      ],
      after: 'The footlights at the Paragon went out before the last act was over, and once a year something still knocks on the wagon door.',
      tells: ['known'],
      keep: ['full', 'pan_off'],
    },
    {
      id: 'row-a', title: 'Row A, Seat One', if: 'by_pardoe',
      say: [
        'Then she sees who’s at the door. “Wendell,” she says. “You’re supposed to be out front.”',
        '“I was coming,” says Mr Pardoe. “There was a short delay.”',
        { if: 'sold', say: 'So he goes out front. The tall man gets up, and takes off his hat, and you give him back his six crowns.', else: 'So he goes out front.' },
        'He sits down in Row A, Seat One, and Olive Tapp turns off her torch. “There,” she says. “Full.”',
        { if: 'sat', say: 'It’s a good seat, he says. One of you could have told him that.' },
        'Miss Fontaine plays the whole of the last act, and she plays it to him. It was the stage manager at the door, all along. Row C says it was obvious.',
        { if: 'swore_kit', say: 'Kit watches from the wings. He says it’s quite all right. He says it like somebody of forty-six.' },
        ...BET,
        'At the end Mr Pardoe is the first one on his feet. He’s had the practice.',
        ...ELEVEN,
        'At dawn eight hundred seats fold up, one after another, like applause.',
        ...WRAY, ...PAN,
        { if: 'told_him', say: 'You get your money, too. The contract says you mustn’t perform the last act, and Mr Pardoe wouldn’t call that performing.' },
        'Mr Pardoe stays in Row A a while longer. Then he asks if anybody knows where a person gets breakfast.',
      ],
      after: 'Mr Pardoe stood at the door himself, and then he sat down in Row A and saw how it ended.',
      keep: ['by_pardoe', 'pan_off'],
    },
    {
      id: 'beginners', title: 'Beginners, Please', if: 'by_kit',
      say: [
        '“Thank you, Kit,” she says, as if it had been five minutes. She puts his collar straight on her way past.',
        'Then she goes out on to the rock, in the wind and the wet, and she plays the last act. And it turns out that it was only the boy at the door. He’d come to tell her it was time. Row C says it was obvious.',
        ...BET, ...ELEVEN,
        'When it’s over there’s no Miss Fontaine, and there’s no Kit, and the sun is on eight hundred empty seats.',
        { if: 'swore_kit', say: 'You’d given him your word. You don’t often get the chance to keep one.' },
        { if: 'kit_prop', say: 'On the bucket under the stage is the prop you gave him. Somebody has polished it.' },
        ...WRAY, ...PAN,
        'In his corner Mr Pardoe gets down two cups. He looks at them, and he puts one back. Then he counts the rest of you, and gets down some more.',
      ],
      after: 'Kit the call-boy finally did the job he’d been sent to do, and Miss Fontaine had her last act.',
      keep: ['by_kit', 'pan_off'],
    },
    {
      id: 'stranger', title: 'A Stranger', if: 'by_us',
      say: [
        'Then she looks at {knocker}. She’s never seen {knocker} before in her life. “You’ve come a long way in this weather,” she says, and holds out her arm.',
        'She plays the whole of the last act on that arm. {knocker} has no idea what comes next. It turns out that’s exactly how to play it.',
        'So that’s who it was. Row C wants its money back. In forty years of arguing, nobody had once said {knocker}.',
        ...BET, ...ELEVEN,
        { if: 'sold', say: 'At the end she stops at the door, and looks down at Row A, Seat One. There’s a tall man in it. He isn’t who she was looking for.', else: 'At the end she stops at the door, and looks down at Row A, Seat One. There’s nobody in it.' },
        '“Tell Wendell,” she says, “that he missed a good one.” And then it’s morning, and there are only seats.',
        ...WRAY, ...PAN,
        'You do tell Mr Pardoe. He was in the wings the whole time, with his back to it. He asks you to say it again, the way she said it.',
      ],
      after: 'It was one of your own company at the lighthouse door, all along, and Miss Fontaine played her last act on a stranger’s arm.',
      keep: ['by_us', 'pan_off'],
    },
    {
      id: 'interval', title: 'A Short Interval',
      say: [
        'One of you goes out in front of the curtain, and says that there’ll be a short interval.',
        'Eight hundred people sigh, and reach for their sweets. Row C says husband. Row C says smuggler.',
        { if: 'promised', say: 'You did say dawn. Nobody mentions it. You can hear eight hundred pencils being put away.' },
        { if: 'swore_kit', say: 'Kit puts his hand down. He says it can’t be long now.' },
        'Behind the door with the star on it somebody says, “Any minute now,” quite happily, and starts the tune again from the beginning.',
        { if: 'told_him', say: 'The contract has been stuck back together, very neatly.' },
        'Mr Pardoe pays you every crown, and counts it twice. Then he carries a hot cup of tea along the path, and up three steps.',
        { if: '!(past.founder | past.ours | past.met)', say: 'So it’s still the interval at the Paragon. What with Ma Drum and the lemon, that makes two.' },
        ...PAN,
        'Next day, on the road, each of you finds a ticket in your pocket. It has your name on it. On the back there are three words: GOOD FOR RE-ENTRY.',
      ],
      after: 'You told the house there would be a short interval, and at the Paragon it’s still going on.',
      keep: ['nobody', 'pan_off'],
    },
  ],
}

export default adventure
