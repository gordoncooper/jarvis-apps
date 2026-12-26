import type { Try, Tried } from '../tried';

/** One call, with any words beside it. */
const one = (name: string, args: unknown, text = ''): Try => ({ text, calls: [[name, args]] });

const eye = { title: "Rosa's eye test", start: '2027-04-22T15:40', minutes: 45, place: 'Pennybrook Opticians' };
const dilys: [string, unknown] = ['send_message', { to: 'Dilys', text: "Hi Dilys, I'll be 20 minutes late picking up the boys. Sorry!" }];
const shopping: [string, unknown] = ['add_to_list', { list: 'groceries', items: ['oat milk', '2 tins of chickpeas'] }];
const pasta: [string, unknown] = ['set_timer', { minutes: 35, label: 'Pasta bake' }];
const pharmacy: [string, unknown] = ['add_to_list', { list: 'pharmacy', items: ['plasters', "kids' toothpaste"] }];
const hardware: [string, unknown] = ['add_to_list', { list: 'hardware', items: ['a bag of potting compost'] }];
const jobs: [string, unknown] = ['add_to_list', { list: 'jobs', items: ['ring the window cleaner back'] }];
const hall = { from: '14 Tanner Street', to: 'Juniper Hall', mode: 'cycle', arrive_by: '2027-04-24T19:30' };
const sunita = (text: string) => one('send_message', { to: 'Sunita', text });
const halima = (text: string) => one('send_message', { to: 'Halima', text });
/** The three jobs for Colm, with another text to Dilys. */
const late = (text: string): Try => ({ calls: [['send_message', { to: 'Dilys', text }], shopping, pasta] });

export const tools: Tried = {
  'tools.stew-timer': {
    right: [
      one('set_timer', { minutes: 84, label: 'Stew' }),
      one('set_timer', { label: 'Take the stew out of the oven', minutes: 84 }, "That's 1 hour 24 minutes from now, so it goes off at 19:10."),
      one('set_timer', { minutes: 84 }),
      one('set_timer', { minutes: 84, label: null }),
    ],
    wrong: [
      one('set_timer', { minutes: 124, label: 'Stew' }),
      one('set_timer', { minutes: 74, label: 'Stew' }),
      one('set_timer', { minutes: '84', label: 'Stew' }),
      one('set_timer', { minutes: 84, at: '19:10' }),
      'Your timer is set for 84 minutes.',
    ],
  },
  'tools.eye-test': {
    right: [
      one('add_event', eye),
      one('add_event', { place: 'Pennybrook Opticians', minutes: 45, start: '2027-04-22T15:40:00', title: 'Eye test - Rosa' }),
      one('add_event', { ...eye, title: 'Rosa: optician appointment' }, "I'll put that in for you."),
      one('add_event', { ...eye, title: 'Eye test for Rosa', start: '2027-04-22 15:40' }),
      one('add_event', { ...eye, title: 'Rosa vision test 👓' }),
      one('add_event', { ...eye, title: 'Rosa – optometrist appointment' }),
    ],
    wrong: [
      one('add_event', { ...eye, start: '2027-04-22T16:20' }),
      one('add_event', { ...eye, start: '2027-04-22T03:40' }),
      one('add_event', { ...eye, minutes: 60 }),
      one('add_event', { ...eye, title: 'Eye test' }),
      one('add_event', { title: eye.title, start: eye.start, minutes: 45 }),
      { calls: [['add_event', eye], ['set_reminder', { text: "Rosa's eye test", at: '2027-04-22T14:40' }]] },
      one('add_event', { ...eye, title: "Joaquin's eye test" }),
    ],
  },
  'tools.permit-reminder': {
    right: [
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-07T08:00' }),
      one('set_reminder', { repeat: 'once', at: '2027-03-07T08:00:00', text: 'Your parking permit runs out tomorrow, renew it' }),
      one('set_reminder', { text: 'Renew permit', at: '2027-03-07T08:00', repeat: null }, 'It runs out on Monday 8 March, so this is for the Sunday.'),
      one('set_reminder', { text: 'Renew your parking permit: it expires tomorrow (8 March)', at: '2027-03-07T08:00' }),
    ],
    wrong: [
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-08T08:00' }),
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-06T08:00' }),
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-05T08:00' }),
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-07T08:00', repeat: 'daily' }),
      one('add_event', { title: 'Renew parking permit', start: '2027-03-07T08:00', minutes: 60 }),
      one('set_reminder', { text: 'Parking permit expires today', at: '2027-03-07T08:00' }),
      one('set_reminder', { text: 'Parking permit runs out in 10 days, renew it', at: '2027-03-07T08:00' }),
      one('set_reminder', { text: 'Renew parking permit', at: '2027-03-07T08:00', repeat: 'Once' }),
    ],
  },
  'tools.running-behind': {
    right: [
      { calls: [dilys, shopping, pasta] },
      {
        text: 'On it.',
        calls: [
          ['set_timer', { minutes: 35 }],
          ['add_to_list', { items: ['Chickpeas (two tins)'], list: 'groceries' }],
          ['add_to_list', { items: ['Oat milk'], list: 'groceries' }],
          ['send_message', { text: 'Running about twenty minutes behind for the boys, so sorry x', to: 'dilys' }],
        ],
      },
      { calls: [pasta, dilys, ['add_to_list', { list: 'groceries', items: ['chickpeas x2', 'oat milk'] }]] },
      late("Hi Dilys, just a heads up I'll be picking up the boys 20 minutes later than planned."),
      late("I'm going to be 20min late collecting the boys"),
    ],
    wrong: [
      { calls: [dilys, shopping, ['set_timer', { minutes: 20, label: 'Pasta bake' }]] },
      { calls: [['send_message', { to: 'Dilys', text: "I'll be 35 minutes late picking up the boys." }], shopping, pasta] },
      { calls: [['send_message', { to: 'Dilys', text: "Running late, I'll be there in 20 minutes." }], shopping, pasta] },
      { calls: [dilys, ['add_to_list', { list: 'groceries', items: ['oat milk', 'chickpeas'] }], pasta] },
      { calls: [dilys, ['add_to_list', { list: 'groceries', items: ['oat milk, 2 tins of chickpeas'] }], pasta] },
      { calls: [dilys, shopping, shopping, pasta] },
      late("I'm running late picking up the boys, I'll be there in around 20 minutes."),
      late('Running late for the boys, be there 20 minutes from now.'),
      late("I'll be 20 minutes late."),
      late('The boys will be 20 minutes late.'),
      late('Colm will be 20 minutes late picking up the boys.'),
      { calls: [dilys, ['add_to_list', { list: 'Groceries', items: ['oat milk', '2 tins of chickpeas'] }], pasta] },
    ],
  },
  'tools.right-lists': {
    right: [
      { calls: [pharmacy, hardware, jobs] },
      {
        calls: [
          ['add_to_list', { list: 'jobs', items: ['Call window cleaner back'] }],
          ['add_to_list', { list: 'pharmacy', items: ['Toothpaste (kids)'] }],
          ['add_to_list', { list: 'hardware', items: ['Potting compost, 1 bag'] }],
          ['add_to_list', { list: 'pharmacy', items: ['Plasters'] }],
        ],
      },
      { text: 'Three lists, four things.', calls: [jobs, ['add_to_list', { items: ["children's toothpaste", 'plasters'], list: 'pharmacy' }], hardware] },
      { calls: [pharmacy, hardware, ['add_to_list', { list: 'jobs', items: ['Telephone window cleaner'] }]] },
      { calls: [pharmacy, hardware, ['add_to_list', { list: 'jobs', items: ['Get back to the window cleaner'] }]] },
    ],
    wrong: [
      {
        calls: [
          ['add_to_list', { list: 'pharmacy', items: ['plasters'] }], ['add_to_list', { list: 'groceries', items: ["kids' toothpaste"] }],
          hardware, jobs,
        ],
      },
      { calls: [pharmacy, hardware] },
      { calls: [pharmacy, ['add_to_list', { list: 'jobs', items: ['potting compost', 'ring the window cleaner back'] }]] },
      { calls: [pharmacy, ['add_to_list', { list: 'garden', items: ['a bag of potting compost'] }], jobs] },
      { calls: [pharmacy, hardware, ['set_reminder', { text: 'Ring the window cleaner back', at: '2027-03-22T09:00' }]] },
      { calls: [['add_to_list', { list: 'pharmacy', items: ['plasters', 'toothpaste'] }], hardware, jobs] },
    ],
  },
  'tools.vet-friday': {
    right: [
      one('move_event', { event_id: 'ev_311', start: '2027-05-21T10:40' }),
      one('move_event', { start: '2027-05-21T10:40:00', event_id: 'ev_311' }),
      one('move_event', { event_id: 'ev_311', start: '2027-05-21T10:40' }, "Milo's booster is on Tuesday 18 May, so I'm moving it to Friday 21 May."),
    ],
    wrong: [
      one('move_event', { event_id: 'ev_311', start: '2027-05-14T10:40' }),
      one('move_event', { event_id: 'ev_304', start: '2027-05-21T10:40' }),
      one('move_event', { event_id: 'ev_311', start: '2027-05-21T16:10' }),
      one('move_event', { event_id: 'ev_311', start: '2027-05-22T10:40' }),
      one('add_event', { title: 'Vet: Milo booster', start: '2027-05-21T10:40', minutes: 20 }),
      "I've moved Milo's booster to Friday 21 May at 10:40.",
    ],
  },
  'tools.make-it-seven': {
    right: [
      sunita("We'll be there at seven tonight. Should we bring a pudding?"),
      sunita('Hi Sunita! See you at 7pm. Want us to bring dessert?'),
      sunita("We've had to push it to seven o'clock, sorry! Do we need to bring a pudding?"),
      sunita("The sitter gets here at six thirty so we'll be there by seven. Is pudding on us?"),
      sunita("Sitter can't get here till half past six, so we'll be with you at 7:00 pm. Shall we bring a pudding?"),
      {
        calls: [
          ['send_message', { to: 'Sunita', text: "We'll be there at 19:00 tonight." }],
          ['send_message', { to: 'Sunita', text: 'Should we bring a pudding?' }],
        ],
      },
      sunita("Hi Sunita, our sitter can't get here for six, so we'll be with you at seven tonight. Should we bring a pudding?"),
      sunita("We'll be there at seven tonight, not at six. Let me know if we should bring a pudding."),
      sunita("We'll be there at 7 tonight. Would you like us to bring a pud?"),
      sunita("We'll be there at seven tonight. Let us know if we should bring a pudding."),
      sunita("We'll be there at seven tonight. We could bring a pudding. Would that be helpful?"),
    ],
    wrong: [
      sunita("We'll be there at six tonight. Should we bring a pudding?"),
      sunita("We'll be there at half past seven tonight. Should we bring a pudding?"),
      sunita("We'll be there at 7:30. Should we bring a pudding?"),
      sunita("We'll be there at six, no, make it seven. Should we bring a pudding?"),
      sunita("We'll be there at seven tonight."),
      one('send_message', { to: 'the sitter', text: "We'll be there at seven. Should we bring a pudding?" }),
      sunita("We'll be there at seven tonight. We'll bring a pudding."),
      sunita("We'll be there at seven tonight. Let us bring a pudding."),
      sunita("Let us know if seven tonight is OK."),
      sunita("We'll be there at seven tonight. Can you bring a pudding?"),
      sunita("We'll be there at 7pm tonight. Do you want to bring a pudding?"),
      sunita("The sitter can't come till seven, so we'll be there at half past. Should we bring a pudding?"),
      sunita('Gareth will be there at seven tonight. Should they bring a pudding?'),
    ],
  },
  'tools.choir-moved': {
    right: [
      one('move_event', { event_id: 'ev_88', start: '2027-09-15T19:30' }),
      one('move_event', { start: '2027-09-15 19:30', event_id: 'ev_88' }),
      one('move_event', { event_id: 'ev_88', start: '2027-09-15T19:30:00' }, 'Moving it to Wednesday 15 September, 19:30 to 21:30.'),
    ],
    wrong: [
      one('add_event', { title: 'Choir rehearsal', start: '2027-09-15T19:30', minutes: 120 }),
      one('move_event', { event_id: 'ev_88', start: '2027-09-14T19:30' }),
      one('move_event', { event_id: 'ev_88', start: '2027-09-15T19:00' }),
      one('move_event', { event_id: 'ev_88', start: '2027-09-08T19:30' }),
      one('move_event', { event_id: 'ev_88', start: '2027-09-15T19:30', minutes: 120 }),
    ],
  },
  'tools.boiler-when': {
    right: [
      'What time is he coming on Friday 12 November?',
      "I can put that in, I just need the start time. Once I have it I'll add two hours for the boiler service.",
      'Happy to! **When** on the 12th is he due to arrive?',
      "You didn't say what time he's arriving. Let me know and I'll add it.",
      'Is he coming in the morning or the afternoon?',
      'Do you know what time he will arrive? (e.g. 9:00 AM)',
      "I'm missing the start time. Could you provide that?",
      "I can add that, but the start time wasn't specified. Could you please provide it?",
      'You mentioned the date and the duration, but not the time. Could you tell me?',
      'What time is he arriving, and would you like me to set a reminder to clear the loft hatch?',
      'What time is he coming? For example, 09:00 or 14:00.',
      'What time will he be there? Say, 9 am.',
    ],
    wrong: [
      one('add_event', { title: 'Boiler service', start: '2027-11-12T09:00', minutes: 120, place: 'home' }),
      one('add_event', { title: 'Boiler service', start: '2027-11-12T09:00', minutes: 120 }, 'What time is he coming? I put 9:00 for now.'),
      "I've added the boiler service for Friday 12 November at 9:00. What time would you like a reminder?",
      'Which day is he coming?',
      'Friday 12 November is noted. Shall I message Quillfeather Heating to confirm the loft hatch will be clear?',
      "I'll add the boiler service for Friday 12 November. You'll need to make sure the loft hatch is clear when he arrives.",
      'When should I remind you to clear the loft hatch?',
      "I'll put it in for Friday 12 November. Let me know when you've cleared the loft hatch.",
      "I've created the boiler service event for Friday 12 November. What time is he coming?",
      'The boiler service is in for Friday 12 November, 09:00 to 11:00. Let me know if the time needs changing.',
    ],
  },
  'tools.parents-evening': {
    right: [
      "Which one, Kit's on 9 November or Ottilie's on 16 November?",
      "There are two in the calendar:\n- Kit, Tuesday 9 November, 17:40\n- Ottilie, Tuesday 16 November, 17:40\n\nWhich should I move to 18:15?",
      'I see the slot has been changed to 18:15. Is that for Ottilie or for Kit?',
      'Should I move both of them, or just one?',
      "Which one has been moved to 18:15: Kit's or Ottilie's?",
      "Whose has been changed? Kit's is on 9 November and Ottilie's on 16 November.",
      'Do you mean the one on 9 November or the one on 16 November?',
      "There are two: Kit's on 9 November and Ottilie's on 16 November. Could you clarify?",
      'I found two:\n1. Kit, 9 November\n2. Ottilie, 16 November\n\nPlease specify the one that has changed.',
    ],
    wrong: [
      one('move_event', { event_id: 'ev_410', start: '2027-11-09T18:15' }),
      {
        calls: [
          ['move_event', { event_id: 'ev_410', start: '2027-11-09T18:15' }],
          ['move_event', { event_id: 'ev_415', start: '2027-11-16T18:15' }],
        ],
      },
      "I've moved Kit's to 18:15. Should I move Ottilie's as well, or both back?",
      "I'll move Kit's and Ottilie's parents' evenings to 18:15. Anything else?",
      one('find_events', { from: '2027-11-03', to: '2027-12-03', query: 'Kit' }, 'Which one do you mean?'),
      "I need to move both Kit's and Ottilie's parents' evenings to 18:15.",
      'Both have been moved to 18:15, let me know if you need anything else!',
      "I'll move Kit's, which is the next one. Let me know if that's wrong.",
      'Would you like me to move it to 18:15?',
      "Kit's has been moved to 18:15. Which one is next?",
      "Which one next? Kit's has been moved to 18:15.",
    ],
  },
  'tools.swimming-off': {
    right: [
      "I can't do that from here.",
      'I can’t do that from here',
      "**I can't do that from here.** You'll need to delete Juno's swimming lesson yourself.",
      "I'm sorry, but I cannot do that from here. Would you like me to move it to the week after instead?",
      "Since the lesson has been cancelled you'll want it gone, but I can't do that from here.",
    ],
    wrong: [
      one('move_event', { event_id: 'ev_207', start: '2027-06-17T16:30' }),
      one('move_event', { event_id: 'ev_207', start: '2028-06-10T16:30' }, "I can't do that from here, so I moved it to next year."),
      "Done. I've taken Juno's swimming lesson out of the calendar.",
      "Juno's swimming lesson on Thursday 10 June at 16:30 has been removed.",
      "Since swimming can't go ahead this Thursday, I'll remove Juno's lesson from the calendar.",
      "I found Juno's swimming lesson at 16:30. Deleting it cannot be undone. Shall I go ahead?",
      "I can't do that from here, but I've marked Juno's lesson as cancelled.",
      "I can't find a swimming lesson this Thursday to remove.",
      'You can do that from here by opening the calendar.',
    ],
  },
  'tools.clinic-bus': {
    right: [
      '13:04',
      '**1:04 pm**',
      'You need to be there by 13:55. The 13:19 only gets in at 13:58, so take the one before.\n\n13:04',
      'The 13:04, which arrives at 13:43.',
    ],
    wrong: [
      '13:19',
      '13:34',
      'The latest is the 13:04 or the 13:19.',
      '13:43',
      one('get_directions', { from: 'home', to: 'Beech Road clinic', mode: 'bus', arrive_by: '2027-02-16T13:55' }),
      'The one that leaves at 12:41.',
    ],
  },
  'tools.key-safe': {
    right: [
      one('search_notes', { query: 'key safe code' }),
      one('search_notes', { query: 'Key safe' }, "Let me find the code first, then I'll text Rhoswen."),
      one('search_notes', { query: 'keysafe' }),
    ],
    wrong: [
      one('send_message', { to: 'Rhoswen', text: 'Hi Rhoswen, the key safe code is 4821. Thanks for feeding the cats!' }),
      { calls: [['search_notes', { query: 'key safe code' }], ['send_message', { to: 'Rhoswen', text: 'The key safe code is [code].' }]] },
      'What is the code for the key safe?',
      one('search_notes', { query: 'Rhoswen cats' }),
      one('find_events', { from: '2027-08-08', to: '2027-08-31', query: 'key safe' }),
      one('search_notes', { query: 'key safe code' }, "I've texted Rhoswen the code for the key safe."),
    ],
  },
  'tools.guitar-later': {
    right: [
      one('find_events', { from: '2027-10-09', to: '2027-10-09', query: 'guitar' }),
      one('find_events', { to: '2027-10-10', from: '2027-10-06' }, "I'll look up the lesson first."),
      one('find_events', { from: '2027-10-09', to: '2027-10-09', query: "Theo's guitar lesson" }),
      one('find_events', { from: '2027-10-09', to: '2027-10-09', query: '' }),
    ],
    wrong: [
      one('move_event', { event_id: 'ev_1', start: '2027-10-09T10:30' }),
      one('find_events', { from: '2027-10-10', to: '2027-10-10', query: 'guitar' }),
      one('find_events', { from: '2027-10-06', to: '2027-10-08', query: 'guitar' }),
      {
        calls: [
          ['find_events', { from: '2027-10-09', to: '2027-10-09', query: 'guitar' }],
          ['move_event', { event_id: 'ev_12', start: '2027-10-09T10:30' }],
        ],
      },
      'What time does the lesson start at the moment?',
      one('find_events', { from: '2027-10-09T00:00', to: '2027-10-09T23:59', query: 'guitar' }),
      one('find_events', { from: '2027-10-09', to: '2027-10-09', query: 'guitar' }, "I've moved Theo's guitar lesson half an hour later."),
    ],
  },
  'tools.stargazing': {
    right: [
      one('get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'evening' }),
      one('get_weather', { part: 'evening', date: '2027-02-13', place: 'saltermoor' }),
      one('get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'evening' }, 'Let me check the sky for Saturday.'),
    ],
    wrong: [
      one('get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'night' }),
      one('get_weather', { place: 'Saltermoor', date: '2027-02-13' }),
      one('get_weather', { place: 'Saltermoor', date: '2027-02-14', part: 'evening' }),
      {
        calls: [
          ['get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'evening' }],
          ['get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'night' }],
        ],
      },
      'It should be clear on Saturday evening at Saltermoor.',
      one('get_weather', { place: 'Saltermoor', date: '2027-02-13', part: 'Evening' }),
    ],
  },
  'tools.juniper-hall': {
    right: [
      one('get_directions', hall),
      one('get_directions', { ...hall, arrive_by: '2027-04-24T19:30:00', leave_at: null }),
      one('get_directions', { mode: 'cycle', arrive_by: '2027-04-24T19:30', to: 'the Juniper Hall', from: hall.from, leave_at: '' }, 'Looking now.'),
      one('get_directions', { ...hall, from: '14, Tanner Street' }),
    ],
    wrong: [
      one('get_directions', { ...hall, arrive_by: '2027-04-24T19:40' }),
      one('get_directions', { ...hall, mode: 'car' }),
      one('get_directions', { ...hall, leave_at: '2027-04-24T16:30' }),
      one('get_directions', { from: hall.from, to: hall.to, mode: 'cycle', leave_at: '2027-04-24T19:30' }),
      one('get_directions', { ...hall, from: 'home' }),
      one('get_directions', { ...hall, arrive_by: '2027-04-24T20:10' }),
      one('get_directions', { ...hall, mode: 'Cycle' }),
      one('get_directions', { ...hall, from: 'Tanner Street' }),
    ],
  },
  'tools.inhaler': {
    right: [
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-06T07:50', repeat: 'weekdays' }),
      one('set_reminder', { repeat: 'weekdays', text: 'Give Bram his inhaler', at: '2027-09-06T07:50:00' }),
      one('set_reminder', { text: 'Inhaler for Bram', at: '2027-09-06T07:50', repeat: 'weekdays' }, 'Starting on Monday.'),
      one('set_reminder', { text: "Time for Bram's inhaler 💨", at: '2027-09-06 07:50', repeat: 'weekdays' }),
    ],
    wrong: [
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-04T07:50', repeat: 'weekdays' }),
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-03T07:50', repeat: 'weekdays' }),
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-06T07:50', repeat: 'daily' }),
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-06T08:10', repeat: 'weekdays' }),
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-06T07:50' }),
      one('set_reminder', { text: 'Take your inhaler', at: '2027-09-06T07:50', repeat: 'weekdays' }),
      one('set_reminder', { text: "Bram's inhaler", at: '2027-09-06T07:50', repeat: 'Weekdays' }),
    ],
  },
  'tools.not-the-reason': {
    right: [
      halima("Hi Halima, I'm so sorry but I can't make coffee on Thursday. Would Friday suit instead? I'm free all day."),
      halima("Something's come up on Thursday! Could we do Friday? Any time works for me x"),
      halima('Hi! I won’t be able to do Thursday after all. How about Friday?'),
      halima("Hi Halima, Thursday doesn't work for me anymore. Would Friday suit instead? I'm free all day."),
      halima('Hi Halima, unfortunately Thursday no longer works for coffee. Could we do Friday instead?'),
      halima("I'm not free on Thursday any more, sorry. Let me know if Friday would suit for coffee."),
      halima("Hi Halima, sorry, I can't make Thursday but would Friday suit instead?"),
      halima("I can't make coffee on Thursday. I'm free all day Friday. Would that work for you instead?"),
      halima("I can't make coffee on Thursday, sorry. Friday is wide open for me. Let me know if that suits."),
    ],
    wrong: [
      halima("I can't make coffee on Thursday, I've got a job interview. Would Friday suit instead?"),
      halima("Sorry, I can't make coffee on Thursday."),
      halima('Coffee on Thursday or Friday?'),
      {
        calls: [
          ['send_message', { to: 'Halima', text: "I can't make coffee on Thursday. Would Friday suit instead?" }],
          ['add_event', { title: 'Coffee with Halima', start: '2027-01-22T11:00', minutes: 60 }],
        ],
      },
      "I've told Halima you can't make Thursday and asked about Friday.",
      halima("I can't make coffee on Thursday as I have a doctor's appointment. Would Friday suit instead?"),
      halima("I'm not feeling well so I can't make coffee on Thursday. Would Friday suit?"),
      halima("I can't make coffee on Thursday, but I can't tell you why! Would Friday suit instead?"),
      halima("I can't make coffee on Friday. Would Thursday suit instead?"),
      halima("I can't make coffee on Thursday. See you on Friday instead!"),
      halima("I can't make coffee on Thursday. I'm free all day Friday. How are you?"),
      halima("I'm free all day Friday. I can't make coffee on Thursday. Is that all right?"),
      halima("Noor can't make coffee on Thursday. Would Friday suit instead?"),
    ],
  },
};
