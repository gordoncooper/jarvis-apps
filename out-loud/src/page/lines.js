// What Jarvis says when it can't answer, or while it can't yet. Each is recorded in sound/<name>.mp3 (tools/clips.py),
// so it can say that its voice is missing out loud.
export const LINES = {
  hello: 'Hello. I\u2019m listening.',
  yes: 'Yes?',
  anytime: 'Any time.',
  night: 'Good night.',
  look: 'Let me look.',
  still: 'Still thinking. Give me a moment.',
  late: 'That\u2019s taking too long, so I\u2019ve stopped. Ask me again in a bit.',
  waking: 'The model\u2019s still waking up. Try me again in a minute.',
  nomodel: 'I can\u2019t think right now. The model isn\u2019t answering.',
  noears: 'I can\u2019t make out words right now. You can type to me instead.',
  novoice: 'My voice is out, so I\u2019ll write instead.',
  neither: 'I can\u2019t hear or speak right now. You can type to me, and I\u2019ll write back.',
  nomic: 'I can\u2019t use the microphone here, so type to me instead.',
  echo: 'I can hear myself on this device, so hold me while you talk.',
  broke: 'Sorry, I\u2019ve lost my thread.',
  again: 'Sorry, I didn\u2019t catch that.',
  lost: 'I\u2019ve lost the connection to home. I\u2019ll keep trying.',
};

// Whether what was heard of an answer leaves something to say yes to: "Shall I go on?", "I can give you the recipe."
export function invites(answer) {
  const sentences = answer.split(/(?<=[.!?])\s+/).slice(-2);
  return sentences.some(sentence => /\?["\u201d]?$/.test(sentence)) || /\b(?:if you(?:'d)? (?:like|want)|let me know|just (?:ask|say)|want me to|i can(?!['\u2019]t))\b/i.test(sentences.at(-1) ?? '');
}
