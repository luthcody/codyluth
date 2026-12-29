/**
 * The questions for Family Fibs. Each is asked twice: `you` to the person it is about, who
 * types the true answer, and `ask` to everyone else, with {name} swapped for that person.
 * `decoys` are spare fibs, used only when a small group hasn't written enough of their own.
 */
export type Question = { id: string; you: string; ask: string; decoys: string[] };

export const QUESTIONS: Question[] = [
  {
    id: 'eaten',
    you: "What's the strangest thing you've ever eaten?",
    ask: "What's the strangest thing {name} has ever eaten?",
    decoys: ['A whole stick of butter', 'Dog biscuits, twice', 'A candle that smelled like cake'],
  },
  {
    id: 'first-job',
    you: 'What was your very first job?',
    ask: "What was {name}'s very first job?",
    decoys: ['Dressing up as a hot dog', 'Counting cars for the county', 'Untangling Christmas lights'],
  },
  {
    id: 'fear',
    you: "What's something silly you were scared of as a kid?",
    ask: 'What silly thing was {name} scared of as a kid?',
    decoys: ['The vacuum cleaner', 'Cotton balls', 'The man on the oatmeal box'],
  },
  {
    id: 'trouble',
    you: "What's the most trouble you ever got into at school?",
    ask: 'What got {name} into the most trouble at school?',
    decoys: ['Selling homework answers', 'Letting the class hamster go', 'Gluing a desk shut'],
  },
  {
    id: 'talent',
    you: "What's a hidden talent of yours that most people don't know about?",
    ask: "What's {name}'s hidden talent?",
    decoys: ['Juggling oranges', 'Perfect duck calls', 'Reciting every state capital backwards'],
  },
  {
    id: 'celebrity',
    you: "Who's the most famous person you've ever met or stood near?",
    ask: "Who's the most famous person {name} has ever met or stood near?",
    decoys: ['A weatherman from channel 4', 'The guy from the mattress ads', 'A backup dancer for Cher'],
  },
  {
    id: 'collect',
    you: "What's something you collected, now or as a kid?",
    ask: "What's something {name} has collected?",
    decoys: ['Hotel soaps', 'Bottle caps', 'Rocks shaped like states'],
  },
  {
    id: 'nickname',
    you: "What's a nickname you've had that most people here don't know?",
    ask: "What's a nickname {name} once had?",
    decoys: ['Noodle', 'Captain Crunch', 'Squeaky'],
  },
  {
    id: 'injury',
    you: "What's the dumbest way you've ever hurt yourself?",
    ask: "What's the dumbest way {name} ever got hurt?",
    decoys: ['Sneezing too hard', 'Racing a shopping cart', 'High-fiving a ceiling fan'],
  },
  {
    id: 'dream-job',
    you: 'What did you want to be when you grew up?',
    ask: 'What did {name} want to be when they grew up?',
    decoys: ['A professional wrestler', 'A dolphin trainer', 'The person who names paint colors'],
  },
  {
    id: 'purchase',
    you: "What's the most ridiculous thing you've ever bought?",
    ask: "What's the most ridiculous thing {name} has ever bought?",
    decoys: ['A six-foot inflatable flamingo', 'A banjo, never played', 'Forty pounds of gummy bears'],
  },
  {
    id: 'lost',
    you: "What's the worst thing you've ever lost?",
    ask: "What's the worst thing {name} has ever lost?",
    decoys: ['A rental car', 'One ski, on the lift', 'A wedding cake'],
  },
  {
    id: 'pet',
    you: "What's the name of a pet you had, or wished you had?",
    ask: "What's the name of a pet {name} had, or wished for?",
    decoys: ['Mister Pickles', 'Toaster', 'Gary the goat'],
  },
  {
    id: 'food-hate',
    you: "What's a food everyone loves that you can't stand?",
    ask: "What popular food can {name} not stand?",
    decoys: ['Pancakes', 'Watermelon', 'Mashed potatoes'],
  },
  {
    id: 'song',
    you: 'What song do you secretly know every word to?',
    ask: 'What song does {name} secretly know every word to?',
    decoys: ['The Macarena', 'Ice Ice Baby', 'A cat food jingle'],
  },
  {
    id: 'movie-cry',
    you: 'What movie or show made you cry that should not have?',
    ask: 'What movie or show made {name} cry when it should not have?',
    decoys: ['Cars 2', 'A baking show final', 'A truck commercial'],
  },
  {
    id: 'vacation',
    you: "What's the worst thing that ever happened to you on a trip?",
    ask: "What's the worst thing that happened to {name} on a trip?",
    decoys: ['Got on the wrong ferry', 'A goat ate the map', 'Slept through the whole tour'],
  },
  {
    id: 'broke',
    you: "What's something you broke and never owned up to?",
    ask: "What did {name} break and never own up to?",
    decoys: ["Grandma's gravy boat", 'The garage door', 'A museum gift shop snow globe'],
  },
  {
    id: 'record',
    you: "What's something you're weirdly proud of doing?",
    ask: "What's {name} weirdly proud of doing?",
    decoys: ['Eating eleven tacos', 'Parallel parking a moving truck', 'Winning a hula hoop contest'],
  },
  {
    id: 'superstition',
    you: "What's a superstition or lucky habit you have?",
    ask: "What's {name}'s superstition or lucky habit?",
    decoys: ['Lucky socks on game day', 'Never steps on the third stair', 'Knocks twice on the fridge'],
  },
  {
    id: 'fridge',
    you: "What's something that's always in your fridge?",
    ask: "What's always in {name}'s fridge?",
    decoys: ['Four kinds of mustard', 'A single old lime', 'Emergency string cheese'],
  },
  {
    id: 'kid-belief',
    you: 'What did you believe as a kid that turned out to be wrong?',
    ask: 'What did {name} believe as a kid that turned out to be wrong?',
    decoys: ['That cows give chocolate milk', 'That the moon followed our car', 'That teachers lived at school'],
  },
  {
    id: 'haircut',
    you: "What's the worst haircut or outfit you've ever had?",
    ask: "What's the worst haircut or outfit {name} has ever had?",
    decoys: ['A home perm gone wrong', 'Bangs cut with kitchen scissors', 'A full denim suit'],
  },
  {
    id: 'sport',
    you: "What's a sport or hobby you tried once and quit?",
    ask: 'What sport or hobby did {name} try once and quit?',
    decoys: ['Unicycling', 'Fencing', 'Competitive yo-yo'],
  },
  {
    id: 'smell',
    you: 'What smell takes you straight back to being a kid?',
    ask: 'What smell takes {name} straight back to being a kid?',
    decoys: ['Wet dog and sunscreen', 'Burnt toast', 'The inside of a tackle box'],
  },
  {
    id: 'caught',
    you: "What's the funniest thing you've been caught doing?",
    ask: "What's the funniest thing {name} has been caught doing?",
    decoys: ['Singing to the dog', 'Eating frosting from the tub', 'Practicing an award speech'],
  },
  {
    id: 'snack',
    you: "What's your strangest snack combination?",
    ask: "What's {name}'s strangest snack combination?",
    decoys: ['Pickles and peanut butter', 'Fries dipped in a milkshake', 'Ketchup on popcorn'],
  },
  {
    id: 'phobia-now',
    you: "What's something harmless that still gives you the creeps?",
    ask: 'What harmless thing still gives {name} the creeps?',
    decoys: ['Wet paper', 'Mannequins', 'Balloons that are almost out of air'],
  },
  {
    id: 'million',
    you: "What's the first thing you'd buy if you won a million dollars?",
    ask: "What's the first thing {name} would buy with a million dollars?",
    decoys: ['A soft serve machine', 'A boat named after the dog', 'Every seat in a movie theater'],
  },
  {
    id: 'gift',
    you: "What's the worst gift you've ever been given?",
    ask: "What's the worst gift {name} has ever been given?",
    decoys: ['A used toaster', 'Socks with someone else’s name', 'A gift card with nothing on it'],
  },
  {
    id: 'car',
    you: 'What was your first car, bike or ride, and what was wrong with it?',
    ask: "What was wrong with {name}'s first car, bike or ride?",
    decoys: ['The horn went off on left turns', 'No reverse gear', 'A door held on with rope'],
  },
  {
    id: 'sleep',
    you: "What's the strangest place you've ever fallen asleep?",
    ask: "What's the strangest place {name} has ever fallen asleep?",
    decoys: ['In a canoe', 'At their own birthday party', 'Standing up in a line'],
  },
  {
    id: 'argue',
    you: "What's a tiny thing you will argue about forever?",
    ask: 'What tiny thing will {name} argue about forever?',
    decoys: ['How to load the dishwasher', 'Whether a hot dog is a sandwich', 'The right way to hang toilet paper'],
  },
  {
    id: 'cook',
    you: "What's the worst thing you've ever cooked?",
    ask: "What's the worst thing {name} has ever cooked?",
    decoys: ['Soup that set like concrete', 'A turkey still frozen inside', 'Brownies made with salt'],
  },
  {
    id: 'tv-show',
    you: 'What TV show were you obsessed with as a kid?',
    ask: 'What TV show was {name} obsessed with as a kid?',
    decoys: ['A fishing show', 'The weather channel', 'A puppet show about vegetables'],
  },
  {
    id: 'party-trick',
    you: "What's your party trick?",
    ask: "What's {name}'s party trick?",
    decoys: ['Touching nose with tongue', 'Naming a song in two notes', 'A perfect cartwheel'],
  },
  {
    id: 'never-again',
    you: "What's something you did once and will never do again?",
    ask: 'What did {name} do once and swear never to do again?',
    decoys: ['Ride a mechanical bull', 'Eat gas station sushi', 'Go camping in March'],
  },
  {
    id: 'alarm',
    you: "What's the first thing you do every morning?",
    ask: "What's the first thing {name} does every morning?",
    decoys: ['Checks the bird feeder', 'Hits snooze five times', 'Talks to the coffee maker'],
  },
  {
    id: 'wish-skill',
    you: 'What one skill do you wish you had?',
    ask: 'What one skill does {name} wish they had?',
    decoys: ['Whistling with two fingers', 'Backflips', 'Speaking whale'],
  },
  {
    id: 'embarrass',
    you: "What's your most embarrassing moment that you can laugh about now?",
    ask: "What's {name}'s most embarrassing moment?",
    decoys: ['Waving back at a stranger for a full minute', 'Falling into a wedding cake', 'Calling the teacher Mom'],
  },
  {
    id: 'argue-won',
    you: "What's the pettiest thing you've ever done to win?",
    ask: "What's the pettiest thing {name} has done to win?",
    decoys: ['Hid the last puzzle piece', 'Read the rule book out loud', 'Flipped the board and blamed the cat'],
  },
  {
    id: 'island',
    you: 'What one thing would you bring to a desert island?',
    ask: 'What one thing would {name} bring to a desert island?',
    decoys: ['A recliner', 'Hot sauce', 'A really long book about boats'],
  },
];

export const questionById = (id: string) => QUESTIONS.find((q) => q.id === id);

/** The question as the rest of the room sees it. */
export const askAbout = (question: Question, name: string) => question.ask.replace('{name}', name);
