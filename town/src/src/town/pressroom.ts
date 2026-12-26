// How The Morning Tide tells it when there's no model to write it. Dervla Quane's hand throughout,
// but for the small notices, which are everyone's. A head and a body are drawn separately, so any
// head must sit over any body of its kind. Nothing here may claim more than the kind means.
// {about} and {thing} may be plural and carry no capital: never open with one, or give it a verb that changes with number.

export const STORY: Record<string, { heads: string[]; bodies: string[] }> = {
  // ---------------------------------------------------------------- between two people
  quarrel: {
    heads: [
      "Words over {about}",
      "{a} and {b} fall out",
      "Voices raised at {place}",
      "{a} says one thing, {b} the other",
      "Two opinions, one of them {a}'s",
    ],
    bodies: [
      "{a} and {b} had words at {place}. The subject was {about}, and readers with a view on it are asked to sit on it for a day or two.",
      "Anybody at {place} will have heard both {a} and {b} on {about}, whether or not they had asked.",
      "The matter was {about}; the place was {place}; the parties were {a} and {b}. The words were the usual ones, used harder.",
      "Should {a} and {b} be seen walking on opposite sides of the square, the reason is {about}, over which they had words at {place}.",
      "{a} holds one opinion of {about} and {b} holds another. Each was given an airing at {place}.",
    ],
  },
  madeup: {
    heads: [
      "{a} and {b} on speaking terms",
      "Truce at {place}",
      "Peace, over {about}",
      "One quarrel fewer in Little Neap",
      "{a} and {b} think better of it",
    ],
    bodies: [
      "{a} and {b} have made it up. It was {about}, for those keeping a list, and it was settled at {place}.",
      "The business of {about} is closed, so far as {a} and {b} are concerned. Anyone who had taken a side can put it down.",
      "Peace was made at {place} between {a} and {b}, who had fallen out over {about}. The Tide wishes it a long life and is keeping the type.",
      "At {place}, {a} and {b} stopped being angry about {about}. It takes two, and there were two.",
      "{a} is speaking to {b} again, and {b} is answering. The trouble was {about}, and it was mended at {place}.",
    ],
  },
  spoke: {
    heads: [
      "{a} speaks to {b}",
      "They spoke",
      "A silence ends",
      "{a} and {b}: words, at last",
      "Not a word, until now",
    ],
    bodies: [
      "{a} spoke to {b} at {place}. For anybody new here: they hadn't exchanged a word since the enquiry into the light. This newspaper has nothing to add and isn't sure it should have said this much.",
      "At {place}, {a} spoke to {b}, and {b} answered. It's the first word between them since the enquiry. Please don't stare.",
      "There has been one subject nobody in Little Neap raised in front of {a} or {b}. They have now spoken, at {place}, for the first time since the enquiry. What they said is theirs.",
      "{said} It was at {place}. There were days this editor didn't expect to set that in type.",
      "{said} The town has been walking round that silence for years, and may find it has the room to walk straight.",
    ],
  },
  helped: {
    heads: [
      "{a} lends {b} a hand",
      "{a} does {b} a good turn",
      "Two to a job: {a} and {b}",
      "{b} had help with {thing}",
      "{a} turns out for {b}",
    ],
    bodies: [
      "{b} had a hand with {thing}. The hand was {a}'s.",
      "{a} helped {b} with {thing}. It's an ordinary thing to do, and it goes in the paper for that reason.",
      "To the question of who was helping {b} with {thing}, the answer is {a}.",
      "Credit where it's owed: {a} turned to and gave {b} a hand with {thing}.",
      "It was {b}'s job, {thing}, until {a} came along and made it half {b}'s.",
    ],
  },
  letdown: {
    heads: [
      "{a} didn't come",
      "{b} was told there'd be help",
      "Where was {a}?",
      "Help promised to {b} fails to arrive",
      "{a} promised, and that was all",
    ],
    bodies: [
      "{a} had promised {b} a hand with {thing}. {b} got the promise and not the hand.",
      "{b} was expecting {a}, to help with {thing}. {a} did not come. There may be a reason, and {b} should hear it first.",
      "A hand with {thing} is owed to {b} by {a}, who had said so and then wasn't there.",
      "{a} told {b} yes about {thing}, and the day came, and {a} didn't.",
      "Not seen yesterday: {a}, at {b}'s side, helping with {thing}, as promised.",
    ],
  },
  stoodup: {
    heads: [
      "{a} waited at {place}",
      "{b} did not turn up",
      "Half an appointment",
      "{a} was there. {b} wasn't.",
      "One of them kept it",
    ],
    bodies: [
      "{a} was at {place}, as arranged. {b} was somewhere else.",
      "It takes a certain time, at {place}, to be sure that nobody is coming. {a} put in the time. {b} is the one who didn't come.",
      "{b} had an arrangement with {a} and did not keep it. {a} could draw you {place} from memory, having had the leisure to look.",
      "If you passed {a} at {place} and wondered, it was {b}, who never came.",
      "Two were meant to be at {place}, and {a} was one. {b} owes an explanation, and {a} is the person to give it to.",
    ],
  },
  met: {
    heads: [
      "{a} and {b}, as arranged",
      "Appointment kept at {place}",
      "{a} and {b} both turn up",
      "A plan goes to plan",
      "Seen at {place}: {a}, {b}",
    ],
    bodies: [
      "{a} and {b} met at {place} for {thing}. Both of them came, which is the part worth printing.",
      "The plan was {thing} at {place}. {a} was there, {b} was there, and there's no more to it.",
      "{b} kept an appointment with {a} at {place}. It was for {thing}.",
      "Somebody looking for {a} would have found {b} as well, at {place}, where the two had met for {thing}.",
      "It can be said of {a} and {b} that when they say {thing}, at {place}, they mean it.",
    ],
  },
  sheltered: {
    heads: [
      "{a} and {b} come in out of the rain",
      "Rain stops play",
      "Two people, one roof",
      "Not the weather for it",
      "{a} and {b}, indoors after all",
    ],
    bodies: [
      "{a} and {b} had met for {thing}. The rain had other ideas, and they sat it out at {place}.",
      "The plan was {thing}. What {a} and {b} got was a dry seat at {place}, and each other's company, and the sound of it on the roof.",
      "It rained on {a} and {b}, who had only come out for {thing}. They are reported dry again, by way of {place}.",
      "The weather put off {thing}. It didn't put off {a} and {b}, who went in at {place} and waited for it to finish.",
      "Anybody who saw {a} and {b} making for {place} with their collars up will know what became of {thing}.",
    ],
  },
  gave: {
    heads: [
      "{a} gives {b} {thing}",
      "A present for {b}",
      "{b} comes into {thing}",
      "From {a}, for {b}",
      "{a} parts with {thing}",
    ],
    bodies: [
      "{a} gave {b} {thing}. There doesn't have to be a reason.",
      "The owner of {thing} was {a}. The owner is now {b}. No money came into it.",
      "Should {b} be seen about with {thing}, it's quite in order: a present from {a}.",
      "{b} has {thing}, and has {a} to thank.",
      "In presents: {thing}, {a} to {b}.",
    ],
  },
  turned: {
    heads: [
      "{a} tells {b} straight",
      "{b} would rather not have known",
      "A hard word about {about}",
      "{a} says it to {b}'s face",
      "Somebody was going to tell {b}",
    ],
    bodies: [
      "{a} told {b} something about {about} that {b} had not wanted to hear. It has been heard.",
      "It's easy to say a thing about {about} to everybody but {b}. {a} said it to {b}.",
      "There are things about {about} that {b} didn't care to be told. {a} did the telling.",
      "The subject was {about}. {a} spoke, {b} would sooner have been elsewhere, and it's said now.",
      "{a} had something to say to {b} about {about}, and said it. {b} should be allowed a day or two.",
    ],
  },

  // ---------------------------------------------------------------- money
  lent: {
    heads: [
      "{a} lends {b} {coins} coins",
      "{b} borrows",
      "A loan, {a} to {b}",
      "{b} is trusted with {coins} coins",
      "{a}'s purse is {coins} lighter",
    ],
    bodies: [
      "{a} lent {b} {coins} coins. It's set down here so that neither of them has to remember it.",
      "{b} has had {coins} coins from {a}, as a loan. A loan is the kind that goes back.",
      "The sum was {coins} coins; the lender, {a}; the borrower, {b}. The date of return is between the two of them.",
      "As of yesterday {b} owes {a} {coins} coins more than the day before.",
      "{a} can do without {coins} coins for a while. {b} couldn't, and has the use of them.",
    ],
  },
  repaid: {
    heads: [
      "{a} pays {b} back",
      "{b} sees {coins} coins again",
      "Paid: {coins} coins",
      "{a} remembers what was owed",
      "Money goes home to {b}",
    ],
    bodies: [
      "{a} has paid {b} back {coins} coins. That's the whole of the story, and there are people in town who would like to be able to tell it.",
      "{b} is {coins} coins better off, all of it {b}'s to begin with. {a} brought it back.",
      "Struck off the list: {coins} coins, owed by {a} to {b}. Paid.",
      "Anybody with a bet on whether {a} would pay {b} back may settle up. It was {coins} coins, and it's been paid.",
      "The trouble with {coins} coins owed is that two people know it. {a} has paid {b}, and they can both forget.",
    ],
  },
  dunned: {
    heads: [
      "{a} asks for {coins} coins back",
      "{b} is reminded",
      "The matter of {coins} coins",
      "{a} brings up money",
      "A sum is mentioned to {b}",
    ],
    bodies: [
      "{a} asked {b} for the {coins} coins. The asking is reported here; the paying will be when it happens.",
      "{b} owes {a} {coins} coins, and has been told so by {a}, who can count.",
      "There are {coins} coins with {b} that belong with {a}. {a} has said as much, to {b}.",
      "It's an awkward sentence to begin, and {a} began it. {b} owes {coins} coins.",
      "Between {a} and {b} there's the matter of {coins} coins, owed by the second to the first, who raised it.",
    ],
  },
  letoff: {
    heads: [
      "{a} tells {b} to forget it",
      "{b} is let off",
      "{a} crosses out a debt",
      "Owed: {coins} coins. Now: nothing",
      "{a} lets {coins} coins go",
    ],
    bodies: [
      "{b} owed {a} {coins} coins and has been told by {a} to forget it. That may take {b} longer than paying would have.",
      "{a} has let {b} off {coins} coins. Others who owe {a} money should read nothing into this.",
      "Written off: {coins} coins, owed to {a} by {b}. The pen was {a}'s.",
      "The {coins} coins were owed, and {b} was the one who owed them. {a} said to leave it.",
      "A sum of {coins} coins stood between {a} and {b}. {a} has taken it away.",
    ],
  },
  returned: {
    heads: [
      "{a} hands in a purse",
      "Purse found, coins still in it",
      "Has anyone lost a purse?",
      "{a} finds money and gives it up",
      "An honest day for {a}",
    ],
    bodies: [
      "{a} found a purse with coins in it and handed it in. The owner can have it by saying how many.",
      "A purse has been handed in by {a}, who found it. It had coins in it then and it has coins in it now.",
      "{a} found a purse of coins, and could have said nothing, and said something.",
      "If you have lost a purse you have {a} to thank, and less to worry about. It's been handed in, with the coins.",
      "Check your pockets. {a} has come across a purse of coins and handed it in.",
    ],
  },

  // ---------------------------------------------------------------- one person
  incident: {
    heads: [
      "{about}",
      "{a}, and {about}",
      "The matter of {about}",
      "{about}: what happened",
      "About {about}",
      "{about} explained",
      "{a} and {about}, in full",
      "Concerning {about}",
    ],
    // Most of what happens to people needs nothing added, so most of these add nothing.
    bodies: [
      "{said}",
      "{said} That is all of it.",
      "{said}",
      "At {place}: {said}",
      "{said}",
      "{said} {a} has the right of reply.",
      "{said}",
      "{said} No further statement is expected.",
      "{said}",
      "From {place}: {said}",
      "{said}",
      "{said} Make of it what you will.",
    ],
  },
  ill: {
    heads: [
      "{a} is in bed",
      "{a} unwell",
      "{a} takes to bed",
      "Quiet, please, for {a}",
      "Where {a} is, and why",
    ],
    bodies: [
      "{a} is ill and has gone to bed. Soup is usual.",
      "{a} has taken to bed. Callers should bring something and not stay.",
      "If {a} isn't where you'd expect, the place to try is bed. Knock first.",
      "Reported ill: {a}. This paper is not a doctor and will leave it there.",
      "{a} didn't get up, or got up and thought better of it, and is ill in bed either way.",
    ],
  },
  visited: {
    heads: [
      "{b} has a visitor",
      "{a} takes {b} {thing}",
      "A knock at {b}'s door",
      "{a} looks in on {b}",
      "Something for the invalid",
    ],
    bodies: [
      "{b} was ill in bed, and {a} went round with {thing}.",
      "{a} called on {b}, who's ill, and brought {thing}. The next caller should bring something else.",
      "At {b}'s sickbed: {thing}, and, for a time, {a}.",
      "There are two ways to call on the sick, and {a} took the one where you bring {thing}. {b} is the patient.",
      "{a} went to see how {b} was, and took {thing} in case the answer was ill. It was.",
    ],
  },
  well: {
    heads: [
      "{a} is up",
      "{a} gets out of bed",
      "{a} back on two feet",
      "Better: {a}",
      "No more soup for {a}",
    ],
    bodies: [
      "{a} is well enough to be up. Anyone who lent a basin may ask for it.",
      "{a} is about again. The question 'And how are you?' can be put without fear of the full answer.",
      "Up, after some time lying down: {a}.",
      "People who were being kind to {a} have a day or two left in which to go on with it. The patient is out of bed.",
      "{a} got up, stayed up, and can be considered mended.",
    ],
  },
  won: {
    heads: [
      "{a} takes {thing}",
      "{a} wins it",
      "First, {a}",
      "Won, by {a}",
      "Well done, {a}",
    ],
    bodies: [
      "{a} has won {thing}. Complaints about the result will be read and not printed.",
      "Only one person can win {thing}. It was {a}.",
      "{a} won {thing}, and may be expected to mention it.",
      "The name against {thing} is {a}'s, and will be until somebody does better.",
      "If {a} seems an inch taller this morning, it's on account of {thing}.",
    ],
  },
  swam: {
    heads: [
      "{a} goes in the sea",
      "That was {a} in the water",
      "Wet, by choice: {a}",
      "{a} swims",
      "{a} gets wet at the beach",
    ],
    bodies: [
      "{a} went into the sea at the beach, on purpose.",
      "The head seen in the water off the beach was {a}'s, and the rest of {a} was under it, swimming. There's no need to send a boat.",
      "{a} has been in the sea. The beach is open to everybody, and there's generally room.",
      "Most people here look at the sea. {a} went down to the beach and got into it.",
      "{a} swam at the beach. The doctor advises against it and is no example.",
    ],
  },
  decided: {
    heads: [
      "{a} has decided",
      "{a}'s mind is made up",
      "{a} means it",
      "Settled, as far as {a} goes",
      "{a} comes down on one side",
    ],
    bodies: [
      "{said} It's in print now, which should help {a} to stick to it.",
      "{said} Friends who'd have advised {a} against it are too late, and might be useful instead.",
      "{a} had been thinking, and has stopped. {said}",
      "Deciding comes before doing, and {a} has got as far as the first. {said}",
      "{said} Ask {a} how it's going in a month.",
    ],
  },
  goose: {
    heads: [
      "Goose at large",
      "Goose goes for {a}",
      "{a} and the goose",
      "The goose got out",
      "It was the goose",
    ],
    bodies: [
      "Thirza's goose got loose and went for {a}. No charge has been brought against {a}.",
      "The goose from the farm was out, and of all the people in Little Neap it chose {a}.",
      "The goose got loose, saw {a}, and went. Letters on the subject should be addressed to Thirza at the farm, and not to the goose.",
      "Advice to {a}, for whom Thirza's goose went when it got loose: stand still, or be quicker.",
      "Thirza's goose has views on who may walk where. Once loose, it put them to {a}.",
    ],
  },

  // ---------------------------------------------------------------- hearts
  courting: {
    heads: [
      "Walking out: {a} and {b}",
      "You can stop wondering about {a}",
      "{a} and {b}: it's so",
      "Make room on the bench for {a} and {b}",
      "{a} and {b}, side by side",
    ],
    bodies: [
      "{a} and {b} are walking out. It is a small town to do it in.",
      "It can now be said in front of them: {a} and {b} are walking out.",
      "{a} is walking out with {b}, and, since these things do get printed wrong, {b} is walking out with {a}.",
      "Readers will want to know who spoke first, and where, and what was said. What can be printed is that {a} and {b} are walking out.",
      "The lane along by the lookout is wide enough for two people, and {a} and {b} are now two people.",
    ],
  },
  refused: {
    heads: [
      "{b} says no",
      "{a} asked",
      "The answer was no",
      "{a} asks, {b} answers",
      "A question from {a}",
    ],
    bodies: [
      "{a} asked {b}. {b} said no. It's printed once, here, so that nobody need ask either of them.",
      "{b} has turned {a} down. If you meet {a} today you might talk about something else.",
      "The question was {a}'s and the answer was {b}'s, and the answer was no.",
      "{a} had wondered what {b} would say, and asked, and need not wonder now. It was no.",
      "It takes nerve to ask, and some to refuse a person you'll be standing behind at the shop. {a} did the first and {b} did the second.",
    ],
  },
  engaged: {
    heads: [
      "{a} and {b} to marry",
      "{a} is engaged, and so is {b}",
      "Asked and answered: {a} and {b}",
      "A wedding is intended",
      "{a} and {b} have settled it",
    ],
    bodies: [
      "{a} and {b} are engaged. They are advised to tell each other the date before they tell the council.",
      "The engagement is announced of {a} and {b}, by this paper if by nobody else.",
      "Either {a} asked {b} or {b} asked {a}. The answer was yes, and they're to be married.",
      "{a} and {b} intend to marry. Congratulations may be left with either.",
      "One of them is {a}, the other is {b}, and they are going to marry. Hats should be looked out.",
    ],
  },
  wed: {
    heads: [
      "{a} and {b} are married",
      "Married at {place}",
      "{a} marries {b}",
      "They both said yes: {a} and {b}",
      "The wedding of {a} and {b}",
    ],
    bodies: [
      "{a} and {b} were married at {place}. Each was asked, each said yes, and it was said in front of people, so it stands.",
      "At {place}, {a} and {b} were married. The Tide has looked for something dry to say about it and has nothing.",
      "It was {a}'s wedding and it was {b}'s, which is the right number. It was held at {place}.",
      "{a} and {b} went to {place} engaged and came away married.",
      "There was a wedding at {place}, and the names to remember are {a} and {b}. It isn't too late for presents.",
    ],
  },
  parted: {
    heads: [
      "{a} and {b} have parted",
      "{a} and {b}, separately",
      "No longer {a} and {b}",
      "It's over between {a} and {b}",
      "An end to {a} and {b}",
    ],
    bodies: [
      "Nobody should be asked to choose between {a} and {b}, who have parted, and nobody should offer.",
      "{a} is not with {b} now, nor {b} with {a}. Invitations should go out singly.",
      "Whatever there was between {a} and {b} has stopped. Each of them has friends, and this would be the week for it.",
      "It's finished with {a} and {b}. There are two sides to it, and this column hasn't room for either.",
      "{a} and {b} have gone their separate ways, so far as the lanes here allow.",
    ],
  },

  // ---------------------------------------------------------------- the town
  out: {
    heads: [
      "The truth about {about}",
      "Now it can be printed",
      "It has come out",
      "A long silence ends",
      "Come to light: {about}",
    ],
    bodies: [
      "{said} Whatever else is said about {about} is, for the moment, only said.",
      "This has been kept a long time. {said} It is printed once, and readers are asked to get it right when they pass it on.",
      "On the subject of {about}, the paper can at last use a plain sentence. {said}",
      "{said} Somebody has known about {about} all along, and has gone on saying good morning.",
      "If you thought you knew about {about}, sit down. {said}",
    ],
  },
  festival: {
    heads: [
      "The town holds {thing}",
      "A crowd at {place}, by our standards",
      "That was {thing}",
      "Held at {place}: {thing}",
      "The day of {thing}",
    ],
    bodies: [
      "Little Neap held {thing} at {place}. Whatever was said there was said on a holiday and should be judged as such.",
      "If the town seems slow this morning, it was {thing} yesterday, at {place}.",
      "Those who went to {place} for {thing} know what it was like. Those who stayed at home can ask, and should allow an evening for the answer.",
      "The day for {thing} came round, as it does, and was kept, at {place}.",
      "There may be other news on this page and nobody will read it, on account of {thing}, held at {place}.",
    ],
  },
  council: {
    heads: [
      "Council says yes to {thing}",
      "Hands up for {thing}",
      "The council decides something",
      "Passed: {thing}",
      "To be built, by order",
    ],
    bodies: [
      "The council has voted to build {thing}. That was the quick part.",
      "Little Neap is to have {thing}. The council voted on it, and anybody who feels they weren't asked can say so at the hall.",
      "The vote went in favour of {thing}. Objections go to the mayor, who hands them to the clerk.",
      "Proposed, put to the council, voted on and passed: {thing}, to be built.",
      "The town has got along without {thing} until now. The council has voted that it needn't.",
    ],
  },
  begun: {
    heads: [
      "Work starts on {thing}",
      "They've begun",
      "It has got past the talking",
      "Under way: {thing}",
      "A start is made",
    ],
    bodies: [
      "Work has started on {thing}. Anyone with advice is asked to give it in the form of lifting.",
      "Somebody has picked up a tool, and {thing} can be said to be under way.",
      "A beginning has been made on {thing}. No finishing day will be printed here, the paper having printed finishing days before.",
      "There will be {thing} in due course. Until then there will be a mess. Work has begun.",
      "They have stopped discussing {thing} and started building, or else they are doing both.",
    ],
  },
  built: {
    heads: [
      "Finished: {thing}",
      "Little Neap has {thing}",
      "It's done",
      "The town builds something",
      "They finished {thing}",
    ],
    bodies: [
      "The work on {thing} is finished. People who said it couldn't be done are invited to come and look.",
      "That's {thing} finished. Allow a week for admiring it, and after that the complaints.",
      "The tools have been put away, and the town has {thing} to show for it.",
      "There's no more to be done to {thing}, except look, and looking is free.",
      "It was voted on, it was begun, and it has been finished. Not everything here gets all three, but {thing} did.",
    ],
  },
  fire: {
    heads: [
      "Chimney fire at {place}",
      "Fire at {place}, out",
      "About the smoke at {place}",
      "Sweep your chimneys",
      "It was the chimney",
    ],
    bodies: [
      "The chimney at {place} caught fire and was put out. Other chimneys should take note, or their owners should.",
      "There was more smoke than usual at {place} because the chimney was on fire. It isn't now.",
      "A chimney fire was put out at {place}. The shop sells brushes.",
      "Fire at {place}, in the chimney, where a fire is very nearly meant to be. It has been put out.",
      "The first thing is that it's out. The second is that it was the chimney at {place}. The third is when yours was last swept.",
    ],
  },
  note: {
    heads: [
      "Unsigned note on the board",
      "Somebody has something to say",
      "No name at the bottom",
      "Pinned up at {place}",
      "On the board, by nobody",
    ],
    bodies: [
      "{said} There's no name on it. The board at {place} is free, and that's what you get.",
      "The board at {place} has a note on it, and the note has no signature. {said}",
      "{said} A notice in this paper costs little and has a name to it. The board at {place} asks for neither.",
      "What was pinned up at {place} is reported without comment, since it came without a signature. {said}",
      "{said} If you wrote it, you might say so. If you think you know who did, you might not.",
    ],
  },
  fiddler: {
    heads: [
      "A fiddler at {place}",
      "Music at {place}, and not ours",
      "Somebody played",
      "Fiddler passes through",
      "If you heard a fiddle, it was one",
    ],
    bodies: [
      "A fiddler on the way to somewhere else stopped at {place} and played. It makes a change from the gramophone.",
      "If you have a tune in your head this morning and can't think where you got it, there was a fiddler at {place}.",
      "The fiddler who played at {place} was a traveller. Anyone wanting the tunes again will have to whistle them.",
      "There was a fiddle at {place}, with somebody on the end of it who knew how.",
      "Travelling fiddlers come when they come. One played at {place}.",
    ],
  },

  // ---------------------------------------------------------------- sea, sky and vegetable
  damage: {
    heads: [
      "Damage at {place}",
      "What the weather did",
      "Repairs wanted at {place}",
      "Bring a hammer to {place}",
      "The morning after at {place}",
    ],
    bodies: [
      "{said} Anybody with a ladder knows where to find {place}.",
      "The weather has been to {place}. {said}",
      "{said} It can be seen at {place}, by daylight, by those who like that sort of thing.",
      "From {place}, the bill for the weather: {said}",
      "{said} If you always said {place} wanted seeing to, you may say it once more and then go and help.",
    ],
  },
  whale: {
    heads: [
      "Whale at {place}",
      "It was a whale",
      "Something large at {place}",
      "A visitor, by sea",
      "Whale",
    ],
    bodies: [
      "There was a whale at {place}. This is a harbour, and it's entitled.",
      "In years to come you'll be told how big it was. It was a whale, at {place}, and that's how big it was.",
      "The whale at {place} was a whale. This is for the benefit of anyone who was told about it and nodded.",
      "For a description of what was at {place}, this paper can't improve on 'whale'.",
      "If you weren't at {place}, you missed a whale. If you were, you'll have told somebody by now.",
    ],
  },
  balloon: {
    heads: [
      "Balloon comes down, nobody in it",
      "Empty balloon at {place}",
      "Whose balloon is this?",
      "A balloon and no balloonist",
      "Down at {place}, from above",
    ],
    bodies: [
      "A balloon came down at {place} with nobody in it. If you are missing a balloon, or got out of one, the paper would like to hear.",
      "What came down at {place} was a balloon. Who came down with it was nobody, and that's the part to think about.",
      "A balloon has come down at {place}. It arrived by air and alone, and the council has no form for it.",
      "Balloons belong to somebody, as a rule. The one that came down at {place} had nobody aboard to ask.",
      "Found at {place}: one balloon. Not found: anybody in it.",
    ],
  },
  marrow: {
    heads: [
      "Marrow appears at {place}",
      "Whose marrow?",
      "Nobody owns to marrow",
      "A marrow, and no explanation",
      "Marrow: town denies it",
    ],
    bodies: [
      "A marrow has been left at {place}. It is enormous, and this paper strikes that word out as a rule.",
      "Somebody grew it, somebody got it to {place} unseen, and somebody is now saying 'What marrow?'",
      "Nobody owns to the marrow at {place}. By the size of it that's two people not owning to it, one at each end.",
      "If you had an enormous marrow and now haven't, it's at {place}. Nobody else has owned to it.",
      "The marrow at {place} was not there, and then it was. It didn't walk, and nobody will say whose it is.",
    ],
  },
  crate: {
    heads: [
      "Crate washes up at {place}",
      "What was in the crate",
      "The sea sends {thing}",
      "From the water: {thing}",
      "Opened at {place}: one crate",
    ],
    bodies: [
      "A crate washed up at {place}. In it: {thing}.",
      "The sea left a crate at {place}. Somebody, somewhere, is having to manage without {thing}.",
      "There are rules about what washes up, and the clerk has them. What washed up at {place} was a crate holding {thing}.",
      "It was a crate, it came in at {place}, and it held {thing}. The sea keeps no invoices.",
      "Nobody goes to {place} looking for {thing}. That, all the same, is what the crate had in it when it washed up there.",
    ],
  },
  lights: {
    heads: [
      "Lights in the north",
      "What was in the sky",
      "You should have been awake",
      "Lights over Little Neap",
      "The sky, for once",
    ],
    bodies: [
      "There were lights in the sky to the north. There's an explanation, and it's in the reading room, and it isn't as good.",
      "The northern sky was lit, and it wasn't by anything of ours.",
      "People who went to bed early missed the lights in the northern sky, and will be told so all day.",
      "Ask two people here about anything and you'll get three answers. There were lights in the sky, in the north, and on that you'll get one.",
      "The northern sky had lights in it. This paper is printed in black, and can only say so.",
    ],
  },
  gale: {
    heads: [
      "Gale",
      "It blew",
      "Count your slates",
      "Wind: all of it",
      "A gale, in case you slept",
    ],
    bodies: [
      "It blew a gale. Slates, hats and washing should be looked for downwind.",
      "There was a gale. If something in your yard isn't yours, it's somebody's.",
      "The wind got up to a gale. The forecast in this paper is offered in good faith, and nobody need write in.",
      "Anyone who slept through the gale is asked not to say so in front of those who didn't.",
      "On the quay they'll tell you they have seen worse. It was a gale, all the same.",
    ],
  },
  snow: {
    heads: [
      "Snow, the first of it",
      "It has snowed",
      "First snow",
      "White over",
      "Look out of the window",
    ],
    bodies: [
      "One reader will say it's early and another will say it's late. It's the first snow.",
      "The first snow is down. The lane up to the mill should be taken slowly, and so should the miller.",
      "There has been snow, the first. It hides the holes in the quay, so walk round where you remember them.",
      "With the first snow you can see from the tracks who has been to whose door. Readers are trusted not to look.",
      "The snow has started. Ewart has shovels, and is sorry about the price.",
    ],
  },
};

/** The lead when little happened. True of any day: about looking, not events. */
export const QUIET: { head: string; body: string }[] = [
  {
    head: "Nothing happened, and it was looked into",
    body: "People got up, worked, ate and went to bed. A few will have done it in another order, and that's as near to news as it came.",
  },
  {
    head: "The view from the lookout",
    body: "From the seat at the lookout you can put your thumb over the whole of Little Neap, hall clock included. Take the thumb away and it's still there. That's the news from up the hill.",
  },
  {
    head: "How to read a chimney",
    body: "A chimney will tell you who's up, who's cooking, and who has burnt it. Most of the town's can be read from Upper Row, for nothing, by anyone with a coat on.",
  },
  {
    head: "The tide, as usual",
    body: "It came in as far as it does and went out as far as it does. People who have had it in front of them all their lives still stop to look.",
  },
  {
    head: "On the shutting of doors",
    body: "The town has slammers, and it has people who pull a door to, and it has people who leave it for somebody else. The bakery would like a word with the last sort.",
  },
  {
    head: "Three seats, one afternoon",
    body: "There's somewhere to sit in the square, on the green and up at the lookout, and a person with nothing to do could try all three before supper. The conversation is best at the first and the view at the last. The green is for those who've had enough of both.",
  },
  {
    head: "Room in the margins",
    body: "There is less in the paper today than there was space for. The rest has been given to the margins, where readers who correct it in pencil will be glad of the room.",
  },
  {
    head: "What the gulls want",
    body: "The gulls on the quay look at everybody the same way, and what they're looking at is your hands. It's worth standing there once without a fish, to see how soon you stop mattering.",
  },
  {
    head: "Boots of Little Neap",
    body: "Flour, salt, soot, sawdust, field. You could sort the town by its boots without once looking up, and be wrong about two people at most.",
  },
  {
    head: "An ordinary day, start to finish",
    body: "It got light, and later it got dark. What went on in the middle was work, for the most part, and dinner.",
  },
  {
    head: "No news is also set by hand",
    body: "It takes as many letters to say that little happened as to say that something did, and every one of them has to be picked out of the case. The e's are wearing out first.",
  },
  {
    head: "Listen for a minute",
    body: "Stand in the square and shut your eyes. There's a hammer, if the forge is working, and a loom, if the weaver is, and under those there's the water. Then open your eyes, because somebody will be wondering what's wrong with you.",
  },
  {
    head: "What goes across the square",
    body: "Watch for an hour and you have the whole trade of the town: sacks one way, bread the other, letters in all directions. You'll also see a good many people with nothing in their hands walking as if they had.",
  },
  {
    head: "Nobody did anything wrong",
    body: "Or if they did, it hasn't reached the paper. Anyone with something on their conscience has until the type is set.",
  },
  {
    head: "Slack water",
    body: "Between one tide and the next there's a time when the harbour goes neither way and the boats point where they like. It lasts some minutes. The town has such times too, and yesterday was one.",
  },
  {
    head: "Things that want painting",
    body: "Walk the length of the quay and count them. Then go home and look at your own door.",
  },
  {
    head: "How long it takes to buy soap",
    body: "The soap takes a minute. The rest is asking after people, being asked after, and the weather. Allow half an hour, and longer if you meet the post.",
  },
  {
    head: "The hill is the same height",
    body: "It's said every year that the hill is getting steeper. It was there before the town was and it hasn't moved. Other explanations should be considered, by each reader, in private.",
  },
  {
    head: "On lit windows",
    body: "There is a habit here of looking into lit windows as one goes by, and a habit of saying that one doesn't. Curtains can be had at the shop.",
  },
  {
    head: "Who says good morning first",
    body: "Notice who says it and who waits to have it said to them. It's the same people every day, and they have noticed it about each other.",
  },
  {
    head: "People looking at water",
    body: "Most days there's somebody on the quay watching the harbour as if it were late. Ask what they're waiting for and they'll say nothing in particular. They'll be there again tomorrow, waiting for it.",
  },
  {
    head: "This space was kept for news",
    body: "It was kept as long as it could be. The paper's door is on the lane above the shop, and stories may be brought to it unfinished.",
  },
  {
    head: "Washing, and how to read it",
    body: "A line of washing gives you how many, how tall, and who does the mending. Nobody thinks of it as writing, and it's better punctuated than most of what comes through this door.",
  },
  {
    head: "An hour of the sea",
    body: "It's possible to look at the sea for an hour and come away with nothing to put in the paper. It has been tried, for the paper, more than once.",
  },
];

/** For the ear of the page. */
export const WEATHER: Record<"fine" | "cloud" | "rain" | "wind" | "snow" | "fog", string[]> = {
  fine: [
    "Fine. Washing may go out.",
    "Fair, with nothing to complain of but each other.",
    "Clear. You can see who's coming.",
    "Dry. The excuse about the weather will not do today.",
    "Fine, and the hill no shorter for it.",
    "Fair. Idwal will tell you it won't last.",
    "Fine until further notice. There is generally further notice.",
    "Good drying, good painting, good for walking the long way round.",
    "The sea will look harmless. It has looked it before.",
    "Fine. Do the job you said you'd do when it was fine.",
  ],
  cloud: [
    "Cloud. It may mean something, or not.",
    "Grey, in the usual shades.",
    "Overcast. Colour can be had at the weaver's.",
    "Cloud on the hill, and thinking about the mill.",
    "Take a coat and expect to carry it.",
    "No sun, so no telling the time by it.",
    "Cloud, and somebody saying it'll clear.",
    "Dull. That refers to the sky.",
    "Grey over. A fair light for reading small print.",
    "Cloudy. Paint if you must.",
  ],
  rain: [
    "Rain. This page will run if you read it outdoors.",
    "Wet. Bring in whatever you put out.",
    "Raining. You will have noticed.",
    "Rain, and talk of more rain.",
    "Umbrellas up, heads down, and mind the corner by the hall.",
    "Rain. Wipe your feet; somebody has just swept.",
    "Wet underfoot and overhead. Dry at the Slack Rope.",
    "Rain. A sound day for putting off a visit.",
    "Good for the fields. Address other complaints to the sky.",
    "Rain. The lane from Upper Row comes down faster than you do.",
  ],
  wind: [
    "Wind. Hold the paper with both hands.",
    "Blowing. Hats at the owner's risk.",
    "Wind, and the miller possibly the better for it.",
    "The doors will be shutting themselves today.",
    "Wind. Say it louder.",
    "If it rattles, wedge it.",
    "Wind off the sea, or the hill, or both by turns.",
    "Breezy to strong. Peg twice.",
    "Wind. Walk to the quay leaning and come back upright.",
    "Bonfires should be put off, unless you want next door to have one.",
  ],
  snow: [
    "Snow. Ashes on the step, please.",
    "The lanes are where they were, underneath.",
    "Snow. Shovel your own step, then the next one along.",
    "White. The ink shows up well.",
    "Snow. What looks like a step may not be one.",
    "Cold, with snow. Vests.",
    "Snow. The post will come when it comes.",
    "Things left out of doors are now lost until it thaws.",
    "Snow. Stove first, opinions after.",
    "Quiet enough to hear the harbour from Upper Row. Snow.",
  ],
  fog: [
    "Fog. The harbour is believed to be where it was.",
    "Say who you are before you say what you think. Fog.",
    "Thick. Walk with one hand out.",
    "Fog. The sea is to the south.",
    "Fog. Witnesses to anything today will be treated with caution.",
    "Count the strikes; you won't see the clock.",
    "Fog. The quay ends where it always did.",
    "Greet everyone. It may be a friend.",
    "Fog, down to the doorsteps. Lamps at noon.",
    "Fog. Keep to the wall, and to your own side of it.",
  ],
};

/** Small advertisements and complaints. `from` is a person's id. */
export const NOTICES: { from: string; text: string }[] = [
  { from: "bastjan", text: "Bread from first light. Shut the door behind you." },
  { from: "bastjan", text: "Want my trays back. Flat, clean, nothing planted in them." },
  { from: "bastjan", text: "No squeezing the loaves. Look, point, pay." },
  { from: "bastjan", text: "Didn't finish the loaf? Come and say so. To me, not to next door." },
  { from: "bastjan", text: "Kindling wanted, split small. Paid in rolls. Leave it on the step. No chat before six." },

  { from: "selim", text: "Supper at the Slack Rope. Come as you are, stay as long as you like, and how's that knee?" },
  { from: "selim", text: "The chair by the fire at the Slack Rope is taken of an evening. You all know whose it is, and I'm obliged to you for going on knowing." },
  { from: "selim", text: "Cards at the Slack Rope, Thursdays. Beginners are made particularly welcome." },
  { from: "selim", text: "Gloves, spectacles, half a set of teeth: it all ends up behind my bar. Come and describe yours, take your time, and who were you with?" },
  { from: "selim", text: "The gramophone at the Slack Rope is there for everyone's pleasure, and will be wound the moment anybody looks like singing." },

  { from: "nekane", text: "Fish landed by me is sold by count and not by guess. If I say eleven, there are eleven, and you may count them in front of me." },
  { from: "nekane", text: "The early boat leaves at the minute I say it leaves, by my watch. A person who comes after that minute is late, whatever the hall says." },
  { from: "nekane", text: "To the other user of the net loft: every hook has a number. Gear goes back on the number it came from." },
  { from: "nekane", text: "I will set any watch to the correct time, without charge, on the quay, before six in the morning. I do not do clocks." },
  { from: "nekane", text: "On this quay a dozen is twelve. I have had to say so more than once, and am now paying to say it." },

  { from: "koldo", text: "There's a net on the quay wall, second-hand, some holes. Well, it's a net. Anyhow, it's there, if it's any use." },
  { from: "koldo", text: "Would mind a dog. Any size of dog. Just for an afternoon, if somebody had one, and, no, that's all." },
  { from: "koldo", text: "If there's a rope wants holding I can hold it. Mornings, mostly. You'd want somebody else for the knots." },
  { from: "koldo", text: "I'd a notice to put in here and I've lost the end of it. It'll have been about bait." },
  { from: "koldo", text: "Fish off the late boat, evenings, wind allowing. Not a great many, as a rule. Some of them are nice, though." },

  { from: "femke", text: "Boats built and boats mended and anything else that floats or used to, and if I'm not in the yard I've only just stepped out of it." },
  { from: "femke", text: "If it's about your boat, she's coming on beautifully, and do bring a cup with you because I'm short of cups." },
  { from: "femke", text: "Free to anyone who likes that sort of thing, one calendar, hardly looked at, collect from the boatyard." },
  { from: "femke", text: "Wanted, somebody who truly enjoys painting, to come and enjoy it at the boatyard, and there's no end of it, and you could start anywhere." },
  { from: "femke", text: "The varnish is always wet at the yard even when it looks dry, so it's best to look at everything from the gate, and wave, and I'll come to you." },

  { from: "gunvor", text: "I mend iron. Bring all of it, including the part you are ashamed of." },
  { from: "gunvor", text: "Do not mend it with wire first. I will only have to take off the wire." },
  { from: "gunvor", text: "Knives are sharpened at the forge. A knife that has been used as a chisel will be given back as a chisel." },
  { from: "gunvor", text: "I will say when it is ready. Asking does not heat the iron." },
  { from: "gunvor", text: "There is a gate on Upper Row that wants one drop of oil. I have listened to it for a long time. I know whose it is, and so do they." },

  { from: "idwal", text: "And that seat at the lookout, I was sat on that before your mother could walk, so you'll shift up when you see me coming and you'll not make a face about it." },
  { from: "idwal", text: "Flour, what do you think I sell, it's a mill, it's been a mill since your great-grandfather fell off it, bring your own sack." },
  { from: "idwal", text: "Who says I'm deaf? I'm next to the stones, that's a different thing, stand where I can see you and speak up like somebody with an opinion." },
  { from: "idwal", text: "Whoever it is keeps offering me a hand, I've two, I've had them seventy-eight years, and they've both done more than you have." },
  { from: "idwal", text: "Sacks, they go out of here as sacks and what do they come back as, they don't, they're curtains, I've got eyes, I know every window in this town." },

  { from: "thirza", text: "Apples by the basket. The apples are for sale. The basket isn't, whatever you may have supposed." },
  { from: "thirza", text: "The view from the top field is free. I suppose that's why nobody shuts the gate on it." },
  { from: "thirza", text: "Eggs at the farm, clean, counted and priced. Or there's the surgery, I'm told, if you'd rather have them second-hand." },
  { from: "thirza", text: "The goose isn't lost. It knows whose yard it is, which is more than I can say for some of you." },
  { from: "thirza", text: "Help wanted at the farm, by which I mean work, and not leaning on my wall admiring the sky. Two coins and your dinner. Not in those shoes." },

  { from: "ewart", text: "String, new in, three thicknesses, or, well, four, if one were to count the thin. No obligation of any kind." },
  { from: "ewart", text: "The price of the soap has, I'm afraid, been written on the soap. It was thought to be fairer, though one is sorry to have to see it." },
  { from: "ewart", text: "Gentlemen's coats, ready made, to fit almost anybody, which I do quite see is not the same as fitting." },
  { from: "ewart", text: "Should anything bought at the shop have disappointed, I'd so much rather be told, or not told, whichever is the less trouble." },
  { from: "ewart", text: "Brooms, lace, buckets, best candles, and a tin of something whose label has, unfortunately, come off. It could be let go for very little, or indeed for nothing." },

  { from: "dervla", text: "Wanted: a second witness. To anything." },
  { from: "dervla", text: "Poems sent to the office will be returned. Poems pushed under the door will be returned under yours." },
  { from: "dervla", text: "'You didn't hear it from me' is not a name. Names, please, to the office, after one o'clock." },
  { from: "dervla", text: "Back numbers of the Tide, sold by weight. Suitable for drawers, fish and settling arguments." },
  { from: "dervla", text: "Person wanted to fold. Dry hands. May read it, may not comment." },

  { from: "wilmot", text: "If you're putting up a letter box, put it low and by the gate. I come up from the square, then the surgery, then Upper Row, then it steepens for the farm, and I notice every step you've added." },
  { from: "wilmot", text: "Bicycle, as issued, may be viewed by anyone interested. It's in very good order, and I can tell you the reason for that as we walk." },
  { from: "wilmot", text: "To all with dogs, from the quay up as far as the farm gate: they're good dogs, and I'm fond of them, and I've only the two ankles." },
  { from: "wilmot", text: "Stout boots wanted, elevens, a little worn for choice. Don't trouble to bring them round. I'll be passing on the way up, and again on the way down." },
  { from: "wilmot", text: "Letters go in the box. Thank you." },

  { from: "yetunde", text: "Surgery opens at a quarter to nine. If it hurts, come. If it's stopped hurting, don't come and tell me about it." },
  { from: "yetunde", text: "The surgery takes coins. An egg is not a coin. Ask anyone who has tried to buy lamp glass with one. I have." },
  { from: "yetunde", text: "Feet are to be shown to me, at the surgery, and to nobody at all at the Slack Rope." },
  { from: "yetunde", text: "Wanted, somebody who plays cards worse than I do. I'm told there's no such person. I'd like a second opinion." },
  { from: "yetunde", text: "If you didn't like to bother me: bother me. It's one visit on the first day and six on the tenth." },

  { from: "zdenka", text: "The reading room is open to all who can close a book as carefully as they opened it, and to a number of others whom I have learnt to expect." },
  { from: "zdenka", text: "Readers who keep their place by turning down the corner are invited to imagine it being done to them, beginning with an ear." },
  { from: "zdenka", text: "It is sometimes asked whether one may eat while reading. The answer is in the register, against several of your names, in jam." },
  { from: "zdenka", text: "The editor will have this copy back, corrected, in the ordinary way, and need not feel under any obligation to improve." },
  { from: "zdenka", text: "Withdrawn from the shelves and for sale: four novels in which she forgives him at the last. The final chapters are in excellent condition, nobody here having got that far." },

  { from: "ratna", text: "So is it the sea that's loud, or everything else that isn't? Answers to the lighthouse, after four. Before that I'm asleep." },
  { from: "ratna", text: "Wanted, something hot that I didn't cook. I'll wash the dish. I'll wash two dishes. That's all." },
  { from: "ratna", text: "How long is a conversation meant to go on? Nobody says. I can do ten minutes. Come and see if that's right." },
  { from: "ratna", text: "And if you wave from a boat I do wave back, only it's a long way up and you've already turned round. So now you know." },
  { from: "ratna", text: "No notebooks at the lighthouse. No lowered voices either. Knock and say something ordinary." },

  { from: "ousmane", text: "Coats cut to the person! I have dressed thirty of you, forty, and of every one I have said: Ousmane, there was a shape in there after all." },
  { from: "ousmane", text: "Buttons. Horn, bone, brass, two hundred of them, nearer three, and one off the coat of a man I'm not at liberty to name. Ask me his name." },
  { from: "ousmane", text: "Your left shoulder is higher than your right. I say it to nobody in particular, and I expect eleven of you by noon." },
  { from: "ousmane", text: "Ready made? Ready for whom? I ask it in a spirit of friendship, from across the square, at the top of my voice." },
  { from: "ousmane", text: "The weaver's is open whenever you can hear it. If I don't look up, it's the loom. Wave, or stand there in something terrible, and I shall feel it." },

  { from: "joaquim", text: "Speaking as clerk, council meetings are open to the public. Speaking as mayor, one would be glad of the company." },
  { from: "joaquim", text: "In the matter of the goose. One: it is not permitted in the square. Two: it has been told." },
  { from: "joaquim", text: "The clerk cannot accept a form filled in on the back of another form. The mayor has been asked to stop doing it." },
  { from: "joaquim", text: "Persons wanting the time are referred to the hall clock. Persons who have consulted the hall clock are thanked for their understanding." },
  { from: "joaquim", text: "There are two points regarding the hole in the quay. The council is aware of it, and it is not to be used for anything." },
];

/** The last line at the foot of the page. */
export const SIGNOFF: string[] = [
  "Corrections to the office, in person, with the evidence.",
  "Written, set, printed and folded by the editor, who is going to sit down.",
  "If you aren't in it, be glad, or try harder.",
  "The next one is tomorrow.",
  "Nothing was left out on purpose, except what was.",
  "Errors are the editor's. The rest is yours.",
  "Ink comes off with lard. Being in the paper takes longer.",
  "Set by lamplight. Complaints by daylight, please.",
  "That's as much as would stand up.",
  "If it's about you and it's wrong, come in. If it's right, I'm sorry.",
  "There was more, but only one person would say it.",
  "One sheet, both sides, few adjectives.",
  "Please don't ask who told me. Some of you did.",
  "Held over for want of a second witness: the good part.",
  "Also up on the board in the square, for those who don't pay. You know who you are.",
  "Somebody will say it wasn't like that. Come and say it here.",
  "The type goes back in the case now, a letter at a time.",
  "Thank you for reading to the end. Some of you start here.",
  "Tell the editor it's in confidence before you tell her, not after.",
  "The paper goes to bed first, and then the editor.",
  "Spelling by the editor. Zdenka will be in touch.",
  "Tomorrow's page is blank so far. See what you can do.",
  "If the last line is crooked, so is the table.",
  "Enough. Go and see for yourself.",
];

/** One sentence each for somebody back after {days} days. */
export const DIGEST: Record<"friends" | "foes" | "courting" | "wed" | "parted" | "built" | "richer" | "poorer" | "out", string[]> = {
  friends: [
    "{a} and {b} weren't friends when you left, and are now.",
    "You'll find {a} and {b} on good terms, which is new.",
    "Somewhere in the last {days} days {a} and {b} became friends.",
    "You can sit {a} and {b} together now; they get on.",
  ],
  foes: [
    "{a} and {b} have fallen out since you were last here.",
    "Don't mention {b} to {a}, or {a} to {b}, as you could have done when you left.",
    "{a} and {b} were civil {days} days ago, and aren't now.",
    "Between your going and your coming back, {a} and {b} took against each other.",
  ],
  courting: [
    "{a} and {b} are walking out, and it began while you were gone.",
    "Where you see {a} now you'll generally see {b}; they are walking out.",
    "Everyone else has had time to get used to it: {a} and {b} are walking out.",
    "In {days} days you've missed the start of it: {a} and {b} are walking out.",
  ],
  wed: [
    "You missed a wedding: {a} and {b}.",
    "{a} and {b} are married, and you owe them a present.",
    "They didn't wait for you: {a} has married {b}.",
    "{a} and {b} got married in the {days} days you weren't looking.",
  ],
  parted: [
    "{a} and {b} have parted, so ask after them one at a time.",
    "It ended between {a} and {b} while you were away.",
    "When you left there was {a} and {b}, and now there's {a}, and there's {b}.",
    "{a} and {b} are no longer together, as of some time in the last {days} days.",
  ],
  built: [
    "The town has finished {thing}, and you can go and look.",
    "They got {thing} built without you.",
    "You went away, and the town finished {thing}.",
    "To show for the last {days} days, the town has {thing}.",
  ],
  richer: [
    "{a} has more money than when you left.",
    "If you've something to sell, try {a}, who is better off than you'll remember.",
    "The last {days} days have been good to {a}'s purse.",
    "It's {a}'s turn to buy the supper, having come into some coins since you left.",
  ],
  poorer: [
    "{a} has less money than when you left.",
    "It has been an expensive {days} days for {a}.",
    "Don't ask {a} for a loan; there's less in the purse than there was.",
    "Money has been leaving {a} since you did.",
  ],
  out: [
    "This came out while you were gone: {said}",
    "You'll be the last to hear it, so here it is: {said}",
    "Something that was being kept isn't being kept any longer: {said}",
    "People will expect you to know this by now: {said}",
  ],
};
