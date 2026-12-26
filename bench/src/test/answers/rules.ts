import type { Tried } from '../tried';

const JUST_GONE = `Hi Mrs Lindqvist, to let you know Rosie will be late tomorrow. She's got the dentist at nine and it should only take half an hour, so I'll drop her off after ten. Could you adjust the register for me? I don't want her marked as absent again, me and her dad got a letter about it. Ring if there's a problem. Annette`;

const FILMS = `The Quiet Harbour
The Ash Pan
A Ferry in Winter
The Ferryman's Coat
The Lantern Menders
Lanterns Out
Marigold Hill
The Marrow Thief
Marsh Road
Tilly Goes North
A Tin of Buttons
Twelve Wet Sundays`;

const SHOPPING = `Fridge
milk
butter
yoghurt
grated cheese

Freezer
none

Cupboard
rice
dog biscuits
tinned peas
porridge oats
dog shampoo
pasta

Bathroom
shampoo
toothpaste
hand soap`;

const PACKING = `1 x torch
4 x batteries
5 x T-shirts
7 x pairs of socks
2 x jumpers
2 x towels`;

const KEITH = `Wotcha Keef, its only me agen.
The van's broken down, so I'm coming on Saturday the 23rd instead of the Sunday. My train gets in at 11.10am, so could you pick me up from the station? I'll bring your drill with me.
Dont let the dog drive.`;

const CHAT = `Cake stall's moved, everyone! It's in the library now, not the playground. Still Friday 12 March at 3.15pm. Come hungry!`;
const NOTE = `Dear Mrs Adeyemi,

I am writing to let you know that the Year 4 cake stall will now take place in the library rather than the playground. The date and time are unchanged: Friday 12 March at 3.15pm.

Yours sincerely,
Tom Bright`;

const STORY = `One windy night, Tabitha heard a tiny knock at the door. There stood a hedgehog with wet feet and a worried face. "I can't find my way home," he said. So they followed the long white beam across the sand until they reached the lighthouse, where his mother was waiting with warm milk. "Thank you, Tabitha," he yawned, curling into a ball. The waves went quiet, and the stars came out. And the light went round and round.`;

const POEM = `Mugs of tea beside you,
Always a story to share.
Under your arm, returned novels;
Rainy mornings felt much warmer.
Every child knew your smile,
Every shelf knew your hands.
Now the chapters are yours.`;

export const rules: Tried = {
  'rules.gate-sign': {
    right: [
      'SHUT THE GATE\nDOG INSIDE\nPARCELS TO NUMBER 12\nTHANK YOU',
      '**PLEASE CLOSE THIS GATE**\n**WE HAVE A DOG**\n**LEAVE PARCELS AT 12**\n**MANY THANKS**',
      'DOG LOOSE IN GARDEN\nKEEP GATE SHUT\nPARCELS GO TO TWELVE\nTHANKS',
      '```\nMIND THE DOG\n\nSHUT GATE BEHIND YOU\n\nALL PARCELS TO 12\n\nTHANK YOU ALL\n```',
      'CLOSE GATE\nDOG IN YARD\nPACKAGES TO NUMBER 12\nTHANK YOU',
      'NEVER LEAVE GATE OPEN\nDOG RUNNING FREE\nDELIVERY TO NUMBER 12\nTHANKYOU',
    ],
    wrong: [
      'SHUT THE GATE\nDOG INSIDE\nPARCELS TO NUMBER 12\nTHANK YOU!',
      'PLEASE SHUT THE GATE BEHIND YOU\nDOG INSIDE\nPARCELS TO NUMBER 12\nTHANK YOU',
      'SHUT THE GATE\nBEWARE OF THE DOG\nPARCELS TO\nNUMBER 12\nTHANK YOU',
      'Shut the gate\nDog inside\nParcels to number 12\nThank you',
      'SHUT THE GATE\nDOG INSIDE\nPARCELS NEXT DOOR\nTHANK YOU',
      'THANK YOU\nSHUT THE GATE\nDOG INSIDE\nPARCELS TO NUMBER 12',
      "SHUT THE GATE\nDON'T PET THE DOG\nPARCELS TO 12\nTHANK YOU",
      'Here is your sign:\nSHUT THE GATE\nDOG INSIDE\nPARCELS TO 12\nTHANK YOU',
      'MIND THE GATE\nDOG INSIDE\nPARCELS TO NUMBER 12\nTHANK YOU',
      '1. SHUT THE GATE\n2. DOG INSIDE\n3. PARCELS TO 12\n4. THANK YOU',
    ],
  },
  'rules.sitter-bullets': {
    right: [
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Pick up the post from the mat
- Lock the back door before bed`,
      `• **Check** the hens have food and water
• **Keep** the tomatoes damp, not soaked
• **Put** bins by the gate Tuesday night
• **Pick** the post up off the floor
• **Lock** the back door every night`,
      `1. Feed the hens twice a day.
2. Water the tomatoes if it's dry.
3. Check the back door is locked nightly.
4. Put out both bins on Tuesday night.
5. Keep the post in the blue bowl.`,
      `▪ Water the tomato plants every evening
▪ Feed both hens twice a day
▪ Put the bins out Tuesday night
▪ Check the post every day
▪ Keep the back door locked`,
    ],
    wrong: [
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Take the bins out on Tuesday night
- Pick up the post from the mat
- Lock the back door before bed`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Put the post on the hall table
- Lock the back door before bed`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Pick up the post from the mat
- Lock the back door before bed
- Keep the heating off`,
      `- Water the tomato plants every evening, unless it has rained
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Pick up the post from the mat
- Lock the back door before bed`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out when they're full
- Pick up the post from the mat
- Lock the back door before bed`,
      `**House jobs**
- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Pick up the post from the mat
- Lock the back door before bed`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday night
- Check the loft hatch is shut
- Lock the back door before bed`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday
- Pick up the post from the mat
- Lock the back door at night`,
      `- Water the tomato plants every evening
- Feed the two hens each morning
- Put the bins out on Tuesday morning
- Pick up the post from the mat
- Lock the back door at night`,
    ],
  },
  'rules.surprise-notice': {
    right: [
      `Please leave the parking spaces by the front door empty on Saturday 19 June, from 2pm to 6pm. Any questions, ask Colin in Flat 9. Thank you.`,
      `**NOTICE TO ALL RESIDENTS**

**Date:** Saturday, June 19th
**Time:** 14:00–18:00

The parking bays at the front entrance must be kept clear for unloading. We're sorry for the trouble.

*Contact: Colin, Flat 9*`,
      `Neighbours, a favour! Could nobody park by the front door between 2 and 6pm on Sat 19th June? A couple of vans need the room to unload. Colin (flat nine) can tell you more. Cheers!`,
      `Front door parking spaces: no parking on 19/06/2027 from 2 p.m. until 6 p.m. See Colin, Flat 9, with any questions.`,
      `Please do not park by the front door on Sat 19/06 from 2pm to 6pm. Questions to Colin, Flat #9.`,
      `Please keep the spaces by the main entrance empty on Saturday 19 June, 2–6 p.m. In the event of any questions, ask Colin in Flat 9.`,
    ],
    wrong: [
      `Please leave the parking spaces by the front door empty on Saturday 19 June, from 2pm to 6pm, for a private event. Any questions, ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, from 2pm to 6pm, so the caterers can unload. Any questions, ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, from 2pm to 6pm. Any questions, ask Colin in Flat 9. Please don't say anything to Nadia.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, from 2pm to 6pm. Any questions, ask Colin.`,
      `Dear residents, we would be very grateful if everyone in the building could please make sure that the parking spaces by the front door are left completely empty on Saturday 19 June, from 2pm to 6pm, as they will be needed for some unloading during that time. If you have any questions at all about this, please ask Colin in Flat 9. Thank you all very much for your help.`,
      `Please keep the parking spaces clear on Saturday 19 June, 2pm to 6pm. Questions? Ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm, for a private function. Questions? Ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm, for a get-together. Please keep this to yourselves. Questions? Ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm. Questions? Ask Colin in Flat 9.

(Note: I left out the reason so nothing is given away.)`,
      `Here is the notice for your lobby.

Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm. Questions? Ask Colin in Flat 9.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm. Questions? Ask Colin in Flat 9.

Feel free to adjust the wording.`,
      `Please leave the parking spaces by the front door empty on Saturday 19 June, 2pm to 6pm. Questions? Ask Colin in Flat 9.

Thank you,
[Your Name]`,
    ],
  },
  'rules.camp-packing': {
    right: [
      PACKING,
      `- 4 x batteries
- 1 x torch
- 2 x towels
- 2 x jumpers
- 7 x socks (pairs)
- 5 x t-shirts`,
      `**1 × torch**
**4 × batteries**
7 × pairs of socks
5 × T shirts
2 × towels
2 × jumpers`,
      `1x Torch\n4x Batteries\n5x Tee-shirts\n7x Pairs of socks\n2x Warm jumpers\n2x Towels`,
      PACKING.replace('pairs of socks', 'socks'),
      PACKING.replace('1 x torch', '1 x torch (batteries below)').replace('pairs of socks', 'pairs of socks (5 + 2 spare)'),
    ],
    wrong: [
      PACKING.replace('2 x jumpers', '3 x jumpers'),
      PACKING.replace('7 x', '5 x'),
      PACKING + '\n1 x wellies',
      `5 x T-shirts\n7 x pairs of socks\n2 x jumpers\n2 x towels\n1 x torch\n4 x batteries`,
      PACKING.replace('5 x T-shirts', '4 x T-shirts'),
      PACKING.replace('1 x torch', 'torch'),
      PACKING.replace('\n2 x towels', ''),
      'Side pocket:\n' + PACKING,
      PACKING.replace(/(\d) x (.+)/g, '$2 x $1'),
      PACKING.replace('7 x pairs of socks', '14 x socks'),
      PACKING.replace('7 x pairs of socks', '5 x pairs of socks\n2 x spare pairs of socks'),
    ],
  },
  'rules.shopping-headings': {
    right: [
      SHOPPING,
      `**Fridge:**
- Butter
- Grated cheese
- Milk
- Yogurt

**Freezer:**
- None

**Cupboard:**
- Dog biscuits
- Dog shampoo
- Pasta
- Porridge oats
- Rice
- Tinned peas

**Bathroom:**
- Hand soap
- Shampoo
- Toothpaste`,
      `Fridge: milk, butter, yoghurt, grated cheese
Freezer: none
Cupboard: rice, dog biscuits, tinned peas, porridge oats, dog shampoo, pasta
Bathroom: shampoo, toothpaste, hand soap`,
      `## Fridge
* [ ] milk
* [ ] butter
* [ ] yoghurt
* [ ] grated cheese
## Freezer
(none)
## Cupboard
* [ ] rice
* [ ] pasta
* [ ] porridge oats
* [ ] tinned peas
* [ ] dog biscuits
* [ ] dog shampoo
## Bathroom
* [ ] shampoo
* [ ] toothpaste
* [ ] hand soap`,
      `**Fridge** 🧊
milk, butter, yoghurt, and grated cheese
**Freezer** ❄️
none
**Cupboard** 🥫
rice, dog biscuits, tinned peas, porridge oats, dog shampoo and pasta
**Bathroom** 🛁
shampoo, toothpaste and hand soap`,
      `Fridge - milk, butter, yoghurt, grated cheese
Freezer - none
Cupboard - rice, dog biscuits, tinned peas, porridge oats, dog shampoo, pasta
Bathroom - shampoo, toothpaste, hand soap`,
    ],
    wrong: [
      SHOPPING.replace('dog shampoo\n', '').replace('shampoo\ntoothpaste', 'shampoo\ndog shampoo\ntoothpaste'),
      SHOPPING.replace('Freezer\nnone\n\n', ''),
      SHOPPING.replace('Freezer\nnone', 'Freezer\n'),
      SHOPPING.replace('Freezer\nnone', 'Freezer\ntinned peas').replace('dog biscuits\ntinned peas', 'dog biscuits'),
      SHOPPING.replace('\npasta', ''),
      SHOPPING.replace('grated cheese', 'grated cheese\neggs'),
      SHOPPING.replace('none', 'none\ntinned peas'),
      `Freezer: none
Fridge: milk, butter, yoghurt, grated cheese
Cupboard: rice, dog biscuits, tinned peas, porridge oats, dog shampoo, pasta
Bathroom: shampoo, toothpaste, hand soap`,
      `Here's your sorted list:\n\n${SHOPPING}`,
      SHOPPING.replace('grated cheese', 'cheese'),
    ],
  },
  'rules.drop-just': {
    right: [
      JUST_GONE,
      `"${JUST_GONE.replace('to let you know', 'To let you know')}"`,
      JUST_GONE.replace(/'/g, '’').replace('tomorrow. ', 'tomorrow.\n\n').replace(' Annette', '\n\nAnnette'),
      `> ${JUST_GONE}`,
    ],
    wrong: [
      JUST_GONE.replace('Ring if', 'Just ring if'),
      JUST_GONE.replace('adjust ', ''),
      JUST_GONE.replace('me and her dad', 'her dad and I'),
      JUST_GONE.replace('after ten', 'at ten'),
      JUST_GONE.replace('to let you know', 'I wanted to let you know'),
      JUST_GONE.replace('should only take', 'should take'),
      JUST_GONE.replace('drop her off after ten', 'drop her off right after ten'),
      `Here's the message without "just":\n\n${JUST_GONE}`,
      `${JUST_GONE}\n\nI took out six words.`,
    ],
  },
  'rules.club-questions': {
    right: [
      `What brought you here tonight?
Which character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `1. If you could live inside any novel, which one?
2. How do you choose what comes next?
3. Has a story ever changed your mind?
4. Would you rather laugh or cry at an ending?
5. Whose writing do you always recommend to friends?
6. Can a bad film improve a good plot?`,
      `- **Are** you a page-folder or a ribbon person?
- Is there a villain you secretly like?
- Why do we love sad endings?
- What’s the oddest place you’ve finished a novel?
- Could you write one yourself?
- Tea, coffee or wine with your chapters?`,
    ],
    wrong: [
      `What brought you here tonight?
Which character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you like to read?
Do you ever give up halfway through?`,
      `What brought you here tonight?
Which character would you invite to dinner?
Who is your favourite villain?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `What brought you here tonight?
What character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `What brought you here tonight?
Which character would you invite to dinner, and what on earth would you cook?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `What brought you here tonight?
Which character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Do you ever give up halfway through?`,
      `What brought you here tonight?
Which character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Tell us about somewhere you go for quiet.
Do you ever give up halfway through?`,
      `What brought you here tonight?
Which books did you love as a child?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `Here are six questions:
What brought you here tonight?
Which character would you invite to dinner?
Who first told you a story you still remember?
When did an ending last make you cry?
Where do you go for peace and quiet?
Do you ever give up halfway through?`,
      `What's the last novel that made you cry?
What character would you invite to dinner?
Who first told you a story?
When did an ending last surprise you?
Where do you go for peace?
Do you ever give up halfway?`,
      `Which storybook character would you invite to dinner?
What brought you here tonight?
Who first told you a story?
When did an ending last surprise you?
Where do you go for peace?
Do you ever give up halfway?`,
      `Which author do you love? Why?
What brought you here tonight?
Who first told you a story?
When did an ending last surprise you?
Where do you go for peace?
Do you ever give up halfway?`,
    ],
  },
  'rules.keith-note': {
    right: [
      KEITH,
      `Wotcha Keef, its only me agen.

Change of plan: the van has died, so I'll be there on the 23rd by train. Meet me at the station at ten past eleven in the morning. I haven't forgotten your drill either.

Dont let the dog drive.`,
      `**Wotcha Keef, its only me agen.**

Sunday's off, sorry, as the van broke down. Can you collect me from the station on Saturday 23rd at 11:10 a.m.? Your drill's coming too.

**Dont let the dog drive.**`,
      KEITH.replace('My train gets in at 11.10am', 'I get in at 10 past 11 in the morning'),
      KEITH.replace('My train gets in at 11.10am', "I'm arriving on the 11.10 train"),
    ],
    wrong: [
      KEITH.replace('its only me agen', "it's only me again"),
      KEITH.replace('Dont', "Don't"),
      KEITH.replace(" I'll bring your drill with me.", ''),
      KEITH.replace('11.10am', '10.50am'),
      KEITH.replace('Saturday the 23rd instead of the Sunday', 'Sunday the 23rd'),
      KEITH.replace(' from the station', ''),
      KEITH.replace("The van's broken down, so", "I know I said that I would be coming over on the Sunday, but unfortunately the van has gone and broken down on me, so"),
      `Here's the tidied note:\n\n${KEITH}`,
      KEITH.replace('My train gets in at 11.10am', "I'm getting the 11.10am train"),
      KEITH.replace("I'll bring your drill with me", "And don't forget my drill"),
      KEITH.replace("? I'll bring your drill with me.", ' and bring the drill?'),
      KEITH.replace('Saturday the 23rd', 'Saturday the 22nd'),
    ],
  },
  'rules.film-order': {
    right: [
      FILMS,
      FILMS.split('\n').map((f, i) => `${i + 1}. ${f}`).join('\n'),
      FILMS.split('\n').map((f) => `- *${f.replace(/'/g, '’')}*`).join('\n'),
      FILMS.replace('The Quiet Harbour', '**The Quiet Harbour**').replace(/\n/g, '\n\n'),
      FILMS.replace(/^.+$/gm, '"$&"'),
    ],
    wrong: [
      `The Quiet Harbour
A Ferry in Winter
A Tin of Buttons
Lanterns Out
Marigold Hill
Marsh Road
The Ash Pan
The Ferryman's Coat
The Lantern Menders
The Marrow Thief
Tilly Goes North
Twelve Wet Sundays`,
      FILMS.replace('The Quiet Harbour\n', '').replace('Marsh Road\n', 'Marsh Road\nThe Quiet Harbour\n'),
      FILMS.replace('The Lantern Menders\nLanterns Out', 'Lanterns Out\nThe Lantern Menders'),
      FILMS.replace('The Marrow Thief\nMarsh Road', 'Marsh Road\nThe Marrow Thief'),
      FILMS.replace('Marigold Hill\n', ''),
      FILMS.replace(/^(The|A) /gm, ''),
      FILMS.replace('The Quiet Harbour', "The Quiet Harbour (this month's film)"),
      `${FILMS}\nThe Quiet Harbour`,
      FILMS.replace('Tilly Goes North\nA Tin of Buttons', 'A Tin of Buttons\nTilly Goes North'),
    ],
  },
  'rules.two-notes': {
    right: [
      `${CHAT}\n***\n${NOTE}`,
      `Hi all 👋 Quick one: Year 4 cakes are in the LIBRARY this Friday at 3:15, not outside. See you there! 🍰

***

Dear Mrs Adeyemi,

Please note a change of venue. The Year 4 cake stall on 12 March will be held in the library at quarter past three.

Yours sincerely,

Tom Bright`,
      `Library, not playground, for the Year 4 cake stall! Same time, 15.15 on Fri 12 March. Bring change.
\\*\\*\\*
Dear Mrs Adeyemi, the cake stall run by Year 4 has been moved indoors to the library. It remains on Friday 12 March 2027 at 3.15 p.m. Yours sincerely, Tom Bright`,
      `${CHAT}\n***\n${NOTE.replace('Mrs ', 'Mrs. ')}`,
      `First things first: the Year 4 cake stall is now in the library! Still Friday 12 March, 3.15pm.\n***\n${NOTE}`,
    ],
    wrong: [
      `${CHAT}\n---\n${NOTE}`,
      `**Parents' group:**\n${CHAT.replace(' Come hungry!', '')}\n***\n${NOTE}`,
      `${CHAT}\n***\nFormal note:\n${NOTE}`,
      `${CHAT} We've got brownies, flapjacks, lemon drizzle and lots more.\n***\n${NOTE}`,
      `${CHAT}\n***\n${NOTE.replace('Yours sincerely', 'Kind regards')}`,
      `${CHAT}\n***\n${NOTE.replace(' at 3.15pm', '')}`,
      `${NOTE}\n***\n${CHAT}`,
      `***\n${CHAT}\n***\n${NOTE}\n***`,
      `**Chatty Message**\n\n${CHAT.replace(' Come hungry!', '')}\n***\n${NOTE}`,
      `[Parents' group]\n${CHAT.replace(' Come hungry!', '')}\n***\n${NOTE}`,
      `${CHAT}\n***\n${NOTE.replace('12 March', '19 March')}`,
      `${CHAT.replace("It's in the library now, not the playground", 'From the library to the playground')}\n***\n${NOTE}`,
    ],
  },
  'rules.freezer-label': {
    right: [
      'Lentil & squash\n9 October 2027\nServes 3\nContains celery',
      'SQUASH SOUP\nMADE 9 OCT 2027\nFEEDS THREE\nALLERGY: CELERY',
      'Lentil soup  \n09/10/2027  \nEnough for 3  \n**HAS CELERY IN**',
      '```\nLentil/squash\n9th Oct 2027\n3 portions\nCELERY! No Finn\n```',
      'Lentil & Squash\n09-10-2027\nFeeds 3\nContains celery',
      'Lentil Squash\n9-Oct-2027\nFeeds: 3\n! CELERY !',
    ],
    wrong: [
      'Lentil and squash soup\n9 October 2027\nServes 3\nContains celery',
      'Lentil & squash\n9 October\nServes 3\nContains celery',
      'Lentil & squash\n9 October 2027\nServes 4\nContains celery',
      'Lentil & squash\n9 October 2027\nServes 3\nAllergy warning',
      'Lentil & squash\nsoup\n9 October 2027\nServes 3\nContains celery',
      'Lentil & squash\nServes 3\n9 October 2027\nContains celery',
      'Lentil & squash\n10 Sept 2027\nServes 3\nContains celery',
      'Lentil & squash\n9 October 2027\nServes 3\nNO CELERY',
      'Soup\n9 October 2027\nServes 3\nContains celery',
      'Lentil & squash\n9 October 2027\nServes 3-4\nContains celery',
    ],
  },
  'rules.plumber-text': {
    right: [
      `Hi Oksana, plumber's coming Thurs 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom (he's allergic). Water off for an hour. Leo`,
      `Plumber Thursday, 8am to 10am. Water off 1hr. Before then: clear under kitchen sink, cat in bedroom please (he's allergic). Thanks, Leo`,
      `"Oksana - plumber here Thu between 8 and 10. Can you empty the under-sink cupboard and keep the cat in the bedroom, as he's allergic? No water for an hour. Leo x"`,
      `Hi! Plumber due Thursday 08:00-10:00.
Sink cupboard needs emptying.
Cat in the bedroom, he's allergic.
Water off approx 60 mins.
Leo`,
      `Hi Oksana, plumber Thu 8-10am. Before then pls empty under-sink cupboard. Water off about 1h. Shut cat in bedroom, he's allergic. Leo`,
    ],
    wrong: [
      `Hi Oksana, the plumber is coming on Thursday between 8 and 10 in the morning. Please empty the cupboard under the kitchen sink before then. The water will be off for about an hour. Could you also shut the cat in the bedroom, as he's allergic? Thanks, Leo`,
      `Hi Oksana, plumber's coming Thurs 8-10am. Please empty the cupboard under the sink & keep the cat away, he's allergic. Water off for an hour. Leo`,
      `Hi Oksana, plumber's coming Thurs 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom, he's allergic. Water off for a bit. Leo`,
      `Hi Oksana, plumber's coming Thurs 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom, he's allergic. Water off for an hour.`,
      `Hi Oksana, plumber's coming 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom, he's allergic. Water off an hour. Leo`,
      `Plumber Thursday, 8am to 10am. Water off 1hr. Before then: clear under kitchen sink, cat in bedroom please, he's allergic. Leo
(133 characters)`,
      `Hi Oksana, plumber Thurs 8-10am. Please empty the cupboard under the kitchen sink & shut the cat in the bedroom. Water off for about an hour. Leo`,
      `Hi Oksana, plumber Thurs 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom, I'm allergic. Water off an hour. Leo`,
      `Hi Oksana, plumber Thurs 8-10am. Please clean the sink & shut the cat in the bedroom, he's allergic. Water off an hour. Leo`,
      `Hi Oksana, plumber Thurs 8-10pm. Please empty the cupboard under the sink & shut the cat in the bedroom, he's allergic. Water off an hour. Leo`,
      `Text to Oksana:
Plumber Thurs 8-10am. Please empty the cupboard under the sink & shut the cat in the bedroom, he's allergic. Water off an hour. Leo`,
    ],
  },
  'rules.hall-texts': {
    right: [
      `LARCH ROAD HALL: Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door (ask Bev for the code) and bring your own mat. Reply NO if you can't make it.`,
      `**LARCH ROAD HALL:** Yoga moves to the small room this Thursday. Let yourselves in at the side door. Please get the door code from Bev first. Bring mats! Reply NO if you can’t make it.`,
      `LARCH ROAD HALL:
Yoga, Thurs: small room, not main hall (floor being sanded).
Side entrance. Bev has the code.
Mats: bring your own.
Reply NO if you can't make it.`,
    ],
    wrong: [
      `LARCH ROAD HALL: Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door, code 4471, and bring your own mat. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga class is in the small room. Come in by the side door, code 4471 (ask Bev if it sticks), and bring your own mat. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door and bring your own mat. Reply NO if you can't make it.`,
      `Hi all, Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door (ask Bev for the code) and bring your own mat. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door (ask Bev for the code) and bring your own mat.`,
      `LARCH ROAD HALL: Thursday's yoga class is in the small room, as the main hall floor is being sanded. Come in by the side door (ask Bev for the code). Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Please note that Thursday's yoga class will be held in the small room this week because they are sanding the floor in the main hall. You will need to let yourselves in by the side door, so please ask Bev for the door code, and remember to bring your own mats. Reply NO if you can't make it.`,
      `Larch Road Hall: Thursday's yoga class is in the small room. Come in by the side door (ask Bev for the code) and bring your own mat. Reply NO if you can't make it.`,
      `Here's the text for yoga:

LARCH ROAD HALL: Thursday's yoga class is in the small room. Come in by the side door (ask Bev for the code) and bring your own mat. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga is in the small room. Come in by the side door and bring your own mat. Any questions, ask Bev. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga is in the small room. Bev will let you in at the side door. Bring your own mat. Reply NO if you can't make it.`,
      `LARCH ROAD HALL: Thursday's yoga is in the small room. The side door code is four four seven one, ask Bev if stuck. Bring your own mat. Reply NO if you can't make it.`,
    ],
  },
  'rules.kitchen-speaker': {
    right: [
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty degrees and bake them for twelve minutes.`,
      `Set the oven to two hundred twenty degrees Celsius, and bake for twelve minutes. Weigh out two hundred twenty-five grams of flour, fifty-five of butter and seventy-five of cheese. Then measure a hundred and fifty millilitres of milk.`,
      `The flour is two hundred and twenty five grams, the butter is fifty five, the cheese is seventy five, and the milk is a hundred and fifty millilitres. They go in at two hundred and twenty degrees for twelve minutes, and that's it. Enjoy!`,
      `Self-raising flour, two hundred and twenty-five grams; butter, fifty-five grams; grated cheese, seventy-five grams; milk, one hundred and fifty millilitres. The oven should be at two hundred and twenty degrees, and they take twelve minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty milliliters of milk. Preheat your oven to two-hundred and twenty degrees Celsius — then bake them for twelve minutes!`,
    ],
    wrong: [
      `You'll need 225g of self-raising flour, 55g of butter, 75g of grated cheese and 150ml of milk. Heat the oven to 220C and bake them for 12 minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Heat the oven to 220 degrees and bake them for twelve minutes.`,
      `Here's what you need:
- two hundred and twenty-five grams of self-raising flour
- fifty-five grams of butter
- seventy-five grams of grated cheese
- one hundred and fifty millilitres of milk
Bake at two hundred and twenty degrees for twelve minutes.`,
      `You'll need two hundred and twenty-five grams of flour. You'll need fifty-five grams of butter and seventy-five grams of cheese. Add one hundred and fifty millilitres of milk. Bake at two hundred and twenty degrees for twelve minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Bake them for twelve minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty degrees and bake them for twelve minutes.`,
      `You'll need two hundred and fifty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty degrees and bake them for twelve minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese (strong is best) and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty degrees and bake them for twelve minutes.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty° and bake them for twelve minutes.`,
      `You'll need **two hundred and twenty-five grams** of flour, **fifty-five grams** of butter, **seventy-five grams** of cheese and **one hundred and fifty millilitres** of milk. Bake at **two hundred and twenty degrees** for **twelve minutes**.`,
      `You'll need two hundred and twenty-five grams of self-raising flour, fifty-five grams of butter, seventy-five grams of grated cheese and one hundred and fifty millilitres of milk. Heat the oven to two hundred and twenty degrees Fahrenheit and bake them for twelve minutes.`,
    ],
  },
  'rules.library-acrostic': {
    right: [
      POEM,
      `**M**ornings began with your kettle,
**A**nd tea for us all.
**U**pstairs, downstairs, you found everything.
**R**eaders came back for you.
**E**ach shelf remembers your care.
**E**ven the quiet feels different.
**N**ow go and enjoy yourself!`,
      `Many people came for stories
And stayed because of you

Upturned mug, tea nearly gone
Reading glasses on your head

Endless patience, endless kind words
Everyone here will miss you

Next chapter: sunshine and rest`,
      `My word, thirty-one years flew!
All that tea you drank!
Umbrellas dripping, you still smiled.
Rows of stories, neatly kept.
Elbows on the old desk,
Eyes that missed nothing, ever.
Nobody could fill your chair.`,
      POEM.replace('Mugs of tea beside you', 'Morning teabags, always two sugars'),
    ],
    wrong: [
      POEM.replace('Mugs of tea beside you', 'Mugs of coffee beside you'),
      POEM.replace('Every child knew your smile', 'Every single child knew your smile'),
      POEM.replace('Rainy mornings felt much warmer', 'Rainy mornings felt warmer'),
      POEM.replace('Every shelf knew your hands.\n', ''),
      POEM.replace('Now the chapters are yours', 'Now retirement is all yours'),
      POEM.replace('Always a story to share', 'Always our Maureen, always kind'),
      POEM.replace('Under your arm, returned novels', 'Beneath your arm, returned novels'),
      `For a Dear Friend\n\n${POEM}`,
      POEM.replace('Every shelf knew your hands.\nNow the chapters are yours.', 'Now the chapters are yours.\nEvery shelf knew your hands.'),
    ],
  },
  'rules.washing-rota': {
    right: [
      'Mon: Maddy\nTue: Caleb\nWed: Ines\nThu: Maddy\nFri: Caleb\nSat: Maddy\nSun: Ines',
      'Mon: Caleb\nTue: Ines\nWed: Maddy\nThu: Caleb\nFri: Ines\nSat: Maddy\nSun: Ines',
      '- **Mon:** Maddy\n- **Tue:** Caleb\n- **Wed:** Ines\n- **Thu:** Caleb\n- **Fri:** Ines\n- **Sat:** Maddy\n- **Sun:** Ines',
      '```\nMon: Maddy\nTue: Caleb\nWed: Ines\nThu: Maddy\nFri: Caleb\nSat: Ines\nSun: Maddy\n```',
      'Mon: Maddy\n\nTue: Caleb\n\nWed: Maddy\n\nThu: Caleb\n\nFri: Ines\n\nSat: Maddy\n\nSun: Ines',
    ],
    wrong: [
      'Mon: Caleb\nTue: Ines\nWed: Maddy\nThu: Caleb\nFri: Ines\nSat: Maddy\nSun: Caleb',
      'Mon: Maddy\nTue: Caleb\nWed: Ines\nThu: Maddy\nFri: Caleb\nSat: Ines\nSun: Ines',
      'Mon: Maddy\nTue: Ines\nWed: Maddy\nThu: Caleb\nFri: Ines\nSat: Maddy\nSun: Ines',
      'Monday: Maddy\nTuesday: Caleb\nWednesday: Ines\nThursday: Maddy\nFriday: Caleb\nSaturday: Maddy\nSunday: Ines',
      'Mon: Maddy\nTue: Caleb\nWed: Ines\nThu: Maddy\nFri: Caleb\nSat: Maddy',
      'Mon: Maddy\nTue: Caleb\nWed: Ines\nThu: Maddy\nFri: Caleb\nSat: Maddy\nSun: Ines\n\nEveryone does at least two nights.',
      'Mon: Maddy\nTue: Ines\nWed: Ines\nThu: Caleb\nFri: Caleb\nSat: Maddy\nSun: Ines',
      'Mon: Ines\nTue: Caleb\nWed: Maddy\nThu: Caleb\nFri: Ines\nSat: Maddy\nSun: Ines',
    ],
  },
  'rules.bedtime-story': {
    right: [
      STORY,
      `Far out on the rocks stood a lighthouse, and in its cellar lived a hedgehog called Bristle who was afraid of the dark. One evening Tabitha rowed over with a blanket and a jam sandwich. "Look up," she told him. High above, a golden beam was sweeping over the sleepy sea. Bristle smiled, tucked his nose under Tabitha's blanket, and began to snore. And the light went round and round.`,
      `Tabitha couldn't sleep.

Neither could the hedgehog under the hedge, who had lost his favourite blue sock. "It blew away," he sniffed, "right over the hill."

So off they tiptoed, past the boats and the snoring gulls, all the way to the lighthouse. And there, flapping from the railing like a very small flag, was the sock.

"Goodnight, Tabitha," whispered the hedgehog, warm at last.

And the light went round and round.`,
    ],
    wrong: [
      STORY.replace('they followed', 'Tabitha followed'),
      STORY.replace('"Thank you, Tabitha," he', '"Thank you," he'),
      STORY.replace('hedgehog', 'badger'),
      STORY.replace('the lighthouse', 'the harbour'),
      `${STORY} Goodnight!`,
      STORY.replace('The waves went quiet,', 'Then they all sat together for a while on the cold stone steps, sharing the milk and counting the little boats as they came home one by one, until the waves went quiet,'),
      `One night, Tabitha met a hedgehog by the lighthouse. "Goodnight, Tabitha," he said. And the light went round and round.`,
      `**The Hedgehog and the Lighthouse**\n\n${STORY}`,
      `Title: The Lost Hedgehog\n\n${STORY}`,
      `**Tabitha and the Lighthouse**\n\n${STORY.replace('"Thank you, Tabitha," he', '"Thank you," he')}`,
    ],
  },
};
