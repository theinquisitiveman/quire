import { uniqueName } from './model';
import { PLOTLINE_COLORS, type Beat, type EntityKind, type Plan } from './plan';

/** A story or argument structure: beats grouped into acts, with a hint for each, and starting plotlines. */
export interface Structure {
  name: string;
  kind: 'Fiction' | 'Nonfiction';
  plotlines: string[];
  beats: Beat[];
}

type Acts = [act: string, beats: [name: string, note: string][]][];

const structure = (name: string, kind: Structure['kind'], plotlines: string[], acts: Acts): Structure => ({
  name,
  kind,
  plotlines,
  beats: acts.flatMap(([act, beats]) => beats.map(([n, note]) => ({ name: n, act, note }))),
});

const FICTION = ['Main plot', 'Subplot'];

export const STRUCTURES: Structure[] = [
  structure('Three-act structure', 'Fiction', FICTION, [
    ['Act I: Setup', [
      ['Hook', 'Open on the protagonist in their world, with something that makes the reader lean in.'],
      ['Inciting incident', 'The event that disturbs the status quo and starts the story.'],
      ['First plot point', 'The protagonist commits to the journey; there is no going back.'],
    ]],
    ['Act II: Confrontation', [
      ['Rising action', 'Obstacles grow; allies and enemies take shape.'],
      ['Midpoint', 'A reversal or revelation that changes what the protagonist is fighting for.'],
      ['Crisis', 'Everything falls apart; the lowest point.'],
    ]],
    ['Act III: Resolution', [
      ['Climax', 'The final confrontation, where the protagonist acts on what they have learned.'],
      ['Resolution', 'The new normal, and what it cost.'],
    ]],
  ]),
  structure('Hero’s journey', 'Fiction', FICTION, [
    ['Departure', [
      ['Ordinary world', 'The hero’s everyday life, and what is missing from it.'],
      ['Call to adventure', 'A challenge or opportunity appears.'],
      ['Refusal of the call', 'Fear or duty holds the hero back.'],
      ['Meeting the mentor', 'Someone offers guidance, a gift or courage.'],
      ['Crossing the threshold', 'The hero leaves the known world.'],
    ]],
    ['Initiation', [
      ['Tests, allies, enemies', 'The hero learns the rules of the new world.'],
      ['Approach', 'Preparing for the central ordeal.'],
      ['Ordeal', 'The hero faces their greatest fear and is changed.'],
      ['Reward', 'What the hero gains by surviving.'],
    ]],
    ['Return', [
      ['The road back', 'The hero turns for home, often pursued.'],
      ['Resurrection', 'A final test where everything is at stake.'],
      ['Return with the elixir', 'The hero comes home transformed, bringing something to share.'],
    ]],
  ]),
  structure('Fifteen-beat sheet', 'Fiction', ['A story', 'B story'], [
    ['Act 1', [
      ['Opening image', 'A snapshot of the protagonist before the change.'],
      ['Theme stated', 'Someone hints at the lesson the protagonist must learn.'],
      ['Setup', 'The protagonist’s world, flaws and what they want.'],
      ['Catalyst', 'The life-changing event.'],
      ['Debate', 'Should they go? The protagonist hesitates.'],
    ]],
    ['Act 2', [
      ['Break into two', 'The protagonist chooses to act and enters a new world.'],
      ['B story', 'A relationship that carries the theme.'],
      ['Fun and games', 'The promise of the premise: what the reader came for.'],
      ['Midpoint', 'A false victory or false defeat; the stakes rise.'],
      ['Bad guys close in', 'Outside pressure and inner flaws tighten.'],
      ['All is lost', 'The opposite of the midpoint; something or someone is lost.'],
      ['Dark night of the soul', 'The protagonist hits bottom and reflects.'],
    ]],
    ['Act 3', [
      ['Break into three', 'The solution, found by uniting the A and B stories.'],
      ['Finale', 'The protagonist proves they have changed.'],
      ['Final image', 'A mirror of the opening image, showing the change.'],
    ]],
  ]),
  structure('Story circle', 'Fiction', FICTION, [
    ['Order', [
      ['You', 'A character in their zone of comfort.'],
      ['Need', 'But they want something.'],
    ]],
    ['Chaos', [
      ['Go', 'They enter an unfamiliar situation.'],
      ['Search', 'They adapt to it.'],
      ['Find', 'They get what they wanted.'],
      ['Take', 'They pay a heavy price for it.'],
    ]],
    ['Order restored', [
      ['Return', 'They go back to the familiar.'],
      ['Change', 'Having changed.'],
    ]],
  ]),
  structure('Seven-point structure', 'Fiction', FICTION, [
    ['', [
      ['Hook', 'The protagonist’s starting state, the opposite of the resolution.'],
      ['Plot turn 1', 'The call to adventure; the world changes.'],
      ['Pinch 1', 'Pressure from the antagonist forces action.'],
      ['Midpoint', 'The protagonist moves from reacting to acting.'],
      ['Pinch 2', 'More pressure; the plan fails and the protagonist is alone.'],
      ['Plot turn 2', 'The protagonist finds the last piece they need.'],
      ['Resolution', 'The climax and the protagonist’s final state.'],
    ]],
  ]),
  structure('Freytag’s pyramid', 'Fiction', FICTION, [
    ['', [
      ['Exposition', 'Characters, setting and the situation.'],
      ['Rising action', 'Complications build tension.'],
      ['Climax', 'The turning point.'],
      ['Falling action', 'Consequences unfold.'],
      ['Denouement', 'Loose ends are tied; the new equilibrium.'],
    ]],
  ]),
  structure('Mystery', 'Fiction', ['Investigation', 'Culprit’s story', 'Detective’s life'], [
    ['Act I', [
      ['The crime', 'The crime happens or is discovered.'],
      ['The detective engages', 'Why this detective takes this case.'],
      ['First clues', 'Suspects, motives and the first false lead.'],
    ]],
    ['Act II', [
      ['Red herrings', 'Promising leads that go nowhere.'],
      ['Twist', 'A second crime or discovery reframes everything.'],
      ['Closing in', 'The detective is in danger as the truth nears.'],
    ]],
    ['Act III', [
      ['Revelation', 'The detective explains who, how and why.'],
      ['Aftermath', 'Justice, or its failure, and what it costs.'],
    ]],
  ]),
  structure('Kishōtenketsu', 'Fiction', FICTION, [
    ['', [
      ['Introduction (ki)', 'Characters and setting.'],
      ['Development (shō)', 'The situation deepens without conflict.'],
      ['Twist (ten)', 'An unexpected turn or new perspective.'],
      ['Reconciliation (ketsu)', 'The parts come together into a whole.'],
    ]],
  ]),
  structure('Big-idea book', 'Nonfiction', ['Argument', 'Stories and examples', 'Research'], [
    ['Opening', [
      ['Hook', 'A story or surprising fact that shows the problem.'],
      ['The problem', 'What is wrong, and who it hurts.'],
      ['Why it matters now', 'The stakes for the reader.'],
    ]],
    ['The case', [
      ['The big idea', 'Your thesis in one sentence.'],
      ['Evidence', 'Research, data and cases that support it.'],
      ['Objections', 'The strongest counter-arguments, answered.'],
    ]],
    ['Application', [
      ['What to do', 'How the idea changes what readers do.'],
      ['Conclusion', 'The idea restated, and a call to action.'],
    ]],
  ]),
  structure('How-to framework', 'Nonfiction', ['Method', 'Examples', 'Exercises'], [
    ['Promise', [
      ['The promise', 'The result the reader will get.'],
      ['Where the reader starts', 'Their situation and the mistakes they make.'],
      ['The framework', 'An overview of the steps and why they work.'],
    ]],
    ['Steps', [
      ['Step 1', 'One step: what, why, how, and an example.'],
      ['Step 2', 'One step: what, why, how, and an example.'],
      ['Step 3', 'One step: what, why, how, and an example.'],
    ]],
    ['Mastery', [
      ['Pitfalls', 'Where people go wrong, and how to recover.'],
      ['Putting it together', 'The whole method on a real case.'],
      ['Next steps', 'What to do on Monday.'],
    ]],
  ]),
  structure('Memoir', 'Nonfiction', ['Then', 'Now (reflection)'], [
    ['', [
      ['Before', 'Who you were, and what you believed.'],
      ['Catalyst', 'What happened to change things.'],
      ['Struggle', 'Attempts, failures and what they taught you.'],
      ['Turning point', 'The moment of choice or realisation.'],
      ['Transformation', 'Who you became.'],
      ['Reflection', 'What it means, for you and for the reader.'],
    ]],
  ]),
  structure('Narrative history or biography', 'Nonfiction', ['Events', 'People', 'Themes'], [
    ['Background', [
      ['Setting the scene', 'The place and time, through a vivid moment.'],
      ['Context', 'The forces at work before the story starts.'],
    ]],
    ['The story', [
      ['Rise', 'The central figures and how they came to matter.'],
      ['Turning events', 'The decisions and accidents that changed everything.'],
      ['Crisis', 'Where it could have gone another way.'],
    ]],
    ['Meaning', [
      ['Consequences', 'What followed, intended and not.'],
      ['Legacy', 'Why it still matters, and the lesson for today.'],
    ]],
  ]),
  structure('27-chapter method', 'Fiction', FICTION, [
    ['Act I: Setup', [
      ['Introduction', 'The hero in their ordinary world, and what they lack.'],
      ['Inciting incident', 'Something happens that the hero cannot ignore.'],
      ['Immediate reaction', 'The hero reacts on impulse: refusal, panic or denial.'],
      ['Reaction', 'Thinking it over. What is at stake becomes clear.'],
      ['Action', 'The hero decides to act, and takes a first step.'],
      ['Consequence', 'The step has a result, good or bad, that raises the stakes.'],
      ['Pressure', 'Things tighten: the antagonist or the clock pushes harder.'],
      ['Pinch', 'The antagonist shows their power; the hero sees what they are up against.'],
      ['Push', 'The hero is pushed through a door they cannot go back through.'],
    ]],
    ['Act II: Conflict', [
      ['New world', 'The hero in unfamiliar territory, with new rules.'],
      ['Fun and games', 'Trying things out: allies, enemies, small wins and losses.'],
      ['Old life', 'A reminder of what they left; the pull to go back.'],
      ['Build up', 'Plans and preparation for a bigger move.'],
      ['Midpoint', 'A reversal or revelation that changes the hero’s understanding.'],
      ['Reversal', 'The hero acts on the new understanding; the game changes.'],
      ['Consequence', 'The change has a cost.'],
      ['Trials', 'Obstacles multiply; the hero is tested.'],
      ['Darkest moment', 'Everything falls apart. All seems lost.'],
    ]],
    ['Act III: Resolution', [
      ['Power within', 'The hero finds what they needed all along.'],
      ['Action', 'A new plan, born of the lesson learned.'],
      ['Ally', 'Help arrives, or a friendship is put to the test.'],
      ['Midpoint', 'A last twist raises the stakes once more.'],
      ['Darkest moment', 'The final obstacle seems impossible.'],
      ['Power within', 'The hero commits fully, changed.'],
      ['Climax', 'The final confrontation.'],
      ['Resolution', 'The outcome of the climax, and its cost.'],
      ['New world', 'Life after: how the hero and their world have changed.'],
    ]],
  ]),
  structure('Romancing the beat', 'Fiction', ['Romance', 'External plot'], [
    ['Setup', [
      ['Introduce the first lead', 'Their life, their wound, and what is missing.'],
      ['Introduce the second lead', 'Their life, their wound, and what is missing.'],
      ['Meet', 'The leads meet, with spark and friction.'],
      ['No way', 'Why this can never work.'],
      ['Adhesion', 'Something forces them to stay together.'],
    ]],
    ['Falling in love', [
      ['No way, part two', 'Resisting the attraction.'],
      ['Inkling of desire', 'A moment when one sees the other differently.'],
      ['Deepening desire', 'Closer: shared secrets and growing trust.'],
      ['Maybe this could work', 'Hope; they let their guard down.'],
      ['Midpoint of love', 'A kiss, a confession or a night together.'],
    ]],
    ['Retreat', [
      ['Inkling of doubt', 'The old wound speaks up.'],
      ['Deepening doubt', 'The reasons it cannot work come back.'],
      ['Retreat', 'One or both pulls away to protect themselves.'],
      ['Shields up', 'Defences rise; the outside conflict sharpens.'],
      ['Break up', 'The relationship falls apart.'],
    ]],
    ['Fighting for love', [
      ['Dark night of the soul', 'Alone, each faces what they lost and why.'],
      ['Wake up', 'Each realises what they must change.'],
      ['Grand gesture', 'One proves their love at real cost.'],
      ['What we’ve become', 'The happy ending, earned. The leads, changed, together.'],
    ]],
  ]),
  structure('Biography', 'Nonfiction', ['Life', 'Times', 'Work'], [
    ['Origins', [
      ['Prologue', 'A defining moment from the middle of the life, to draw the reader in.'],
      ['Family and birth', 'Where and to whom they were born; the world they entered.'],
      ['Childhood', 'The experiences and people that shaped them.'],
      ['Education', 'What they learned, from whom, and what they rejected.'],
    ]],
    ['The life', [
      ['First steps', 'Early work, ambitions and false starts.'],
      ['Breakthrough', 'The moment they became who they are remembered as.'],
      ['Height', 'At the peak: achievements, relationships, rivals.'],
      ['Struggle', 'Setbacks, failures, private troubles.'],
      ['Later years', 'How they changed, and what they made of their life.'],
    ]],
    ['Afterwards', [
      ['Death', 'The end, and how it was received.'],
      ['Legacy', 'What they left behind, and how they are seen now.'],
      ['Sources', 'Notes on sources, interviews and archives.'],
    ]],
  ]),
  structure('Book proposal', 'Nonfiction', ['Proposal'], [
    ['', [
      ['Overview', 'The book in two pages: the idea, why now, and why it matters.'],
      ['About the author', 'Why you are the one to write it: experience, credentials, platform.'],
      ['Target readers', 'Who will buy it, how many of them there are, and where they are.'],
      ['Competing titles', 'Five to ten similar books, and how this one differs.'],
      ['Marketing and platform', 'How you will reach readers: audience, media, events, partners.'],
      ['Chapter outline', 'A paragraph or two for each chapter.'],
      ['Sample chapter', 'One or two finished chapters, usually the first.'],
      ['Specifications', 'Length, delivery date, illustrations and anything special.'],
    ]],
  ]),
  structure('Self-help', 'Nonfiction', ['Teaching', 'Stories', 'Exercises'], [
    ['The problem', [
      ['Introduction', 'Who this book is for, and the change it promises.'],
      ['Your story', 'How you found the answer, briefly and honestly.'],
      ['The problem', 'What the reader is stuck in, and what it costs them.'],
      ['Why the usual advice fails', 'The common fixes and why they do not last.'],
    ]],
    ['The solution', [
      ['The big idea', 'The insight at the centre of the book.'],
      ['Principle 1', 'One principle: explanation, story, evidence and an exercise.'],
      ['Principle 2', 'One principle: explanation, story, evidence and an exercise.'],
      ['Principle 3', 'One principle: explanation, story, evidence and an exercise.'],
    ]],
    ['The new life', [
      ['Obstacles', 'What will get in the way, and how to keep going.'],
      ['The plan', 'A step-by-step plan for the next 30 days.'],
      ['Conclusion', 'Who the reader can become. A last encouragement.'],
    ]],
  ]),
  structure('Thesis', 'Nonfiction', ['Argument', 'Evidence'], [
    ['', [
      ['Abstract', 'The question, method, findings and contribution, in 300 words.'],
      ['Introduction', 'The question, why it matters, and how the thesis is organised.'],
      ['Literature review', 'What is known, the debate, and the gap this work fills.'],
      ['Methodology', 'How you studied it, and why this way.'],
      ['Results', 'What you found, without interpretation.'],
      ['Discussion', 'What the findings mean, their limits, and how they answer the question.'],
      ['Conclusion', 'The contribution, its implications, and future work.'],
      ['References', 'Every source cited.'],
      ['Appendices', 'Data, instruments and material too detailed for the main text.'],
    ]],
  ]),
];

/** Field sets for new bible entries. */
export interface EntryTemplate {
  name: string;
  kind: EntityKind;
  fields: string[];
}

export const ENTRY_TEMPLATES: EntryTemplate[] = [
  { name: 'Basic', kind: 'character', fields: ['Role', 'Age', 'Appearance', 'Personality'] },
  { name: 'Goal, motivation, conflict', kind: 'character', fields: ['Role', 'Goal', 'Motivation', 'Conflict', 'Flaw', 'Arc', 'Backstory'] },
  { name: 'Antagonist', kind: 'character', fields: ['Goal', 'Motivation', 'Methods', 'Weakness', 'Relationship to protagonist'] },
  { name: 'Interview', kind: 'character', fields: ['What they want', 'What they need', 'Greatest fear', 'Secret', 'Voice', 'Habits'] },
  { name: 'Real person', kind: 'character', fields: ['Role', 'Dates', 'Why they matter', 'Key quote', 'Sources'] },
  { name: 'Basic', kind: 'place', fields: ['Type', 'Sights', 'Sounds', 'Smells', 'Significance'] },
  { name: 'Historical place', kind: 'place', fields: ['Era', 'Significance', 'Sources'] },
  { name: 'World-building', kind: 'place', fields: ['Climate', 'Culture', 'Government', 'Economy', 'History', 'Dangers'] },
  { name: 'Basic', kind: 'object', fields: ['Type', 'Owner', 'Appearance', 'Significance'] },
  { name: 'Magic or technology', kind: 'object', fields: ['Type', 'Origin', 'Powers', 'Limits', 'Cost'] },
  { name: 'Basic', kind: 'organization', fields: ['Type', 'Leader', 'Members', 'Goal', 'Headquarters'] },
  { name: 'Family or house', kind: 'organization', fields: ['Head', 'Seat', 'Motto', 'Allies', 'Enemies', 'History'] },
  { name: 'Setup and payoff', kind: 'plant', fields: ['What is planted', 'How it pays off'] },
  { name: 'Blank', kind: 'note', fields: [] },
  { name: 'Research', kind: 'note', fields: ['Source', 'Link', 'Use in'] },
];

/** The plan with a structure's beats added after its own, and its plotlines if it has none. */
export function withStructure(p: Plan, s: Structure): Plan {
  const beats = [...p.beats];
  for (const b of s.beats) beats.push({ ...b, name: uniqueName(b.name, beats.map((x) => x.name)) });
  const plotlines = p.plotlines.length ? p.plotlines : s.plotlines.map((name, i) => ({ name, color: PLOTLINE_COLORS[i % PLOTLINE_COLORS.length] }));
  return { ...p, beats, plotlines };
}

/** A chapter for each beat: titled after it, with its guidance kept in the chapter's notes. */
export const templateChapters = (s: Structure) =>
  s.beats.map((b) => ({ title: b.name, notes: [b.act, b.note].filter(Boolean).join(': ') }));
