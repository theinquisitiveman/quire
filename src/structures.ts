import type { Beat, EntityKind } from './plan';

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
  { name: 'Blank', kind: 'note', fields: [] },
  { name: 'Research', kind: 'note', fields: ['Source', 'Link', 'Use in'] },
];
