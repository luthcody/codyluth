// The cards for everyone. One card a line. In a prompt, ___ is a blank to fill.
// Every answer is a thing or something somebody does ("a wet sock", "yodeling in the bath"),
// so that any answer fits grammatically into any prompt.

const lines = (text: string) => text.trim().split('\n');

export const PROMPTS_G = lines(`
The secret ingredient in the soup is ___.
Our next family vacation will be all about ___.
The dog has been hiding ___ under the couch.
Breaking news: the mayor has been replaced by ___.
The tooth fairy ran out of money, so she left ___.
Nothing ruins a picnic like ___.
The new school mascot is ___.
I opened the fridge and found ___.
Scientists have finally discovered ___ on the moon.
My superpower is ___.
Every good birthday party needs ___.
The aliens landed, took one look at us, and asked for ___.
For show and tell, I brought ___.
The museum's newest exhibit is ___.
Never leave the house without ___.
The wizard waved his wand and turned the frog into ___.
What's that noise coming from the attic?
What is the dog dreaming about?
What did we forget to pack?
What's stuck in the vacuum cleaner this time?
What is Grandpa building in the garage?
What fell out of the piñata?
Why is the floor sticky?
What's the real reason we were late?
What is at the end of the rainbow?
What's the worst thing to find in your boot?
Today's weather: cloudy with a chance of ___.
The substitute teacher taught us all about ___.
I would do all my chores for a year in exchange for ___.
The new ice cream flavor tastes exactly like ___.
Our team lost the big game because of ___.
The pirates dug up the chest and found ___.
The robot was built for just one thing: ___.
Grandma's purse contains tissues, mints and ___.
The haunted house was not scary until we saw ___.
At the zoo, the longest line is for ___.
The king has declared a national day of ___.
You can't have dessert until you finish ___.
The principal has banned ___ from the cafeteria.
Our car runs on ___.
The first rule of the treehouse club is no ___.
The magician reached into the hat and pulled out ___.
In the year 3000, everyone will travel by ___.
The world record for ___ was broken this morning in our kitchen.
Santa's backup plan, if the reindeer are sick, is ___.
The cat knocked over ___ and felt nothing.
My autobiography is called "My Life With ___."
The recipe says to stir gently, then add ___.
I'm not allowed back at the library because of ___.
The best part of camping is ___.
The worst part of camping is ___.
Doctors recommend eight hours of sleep and ___.
The class hamster escaped using only ___.
The snowman came to life and immediately complained about ___.
The band broke up over ___.
The new Olympic sport is ___.
Before bed, always check the closet for ___.
The submarine was going fine until ___.
Mom's one weakness is ___.
Dad says he can fix anything with ___.
Our neighbors moved away because of ___.
The dragon doesn't guard gold. It guards ___.
The time machine only goes back to ___.
The mystery meat was actually ___.
Congratulations! You have won a lifetime supply of ___.
The world's smallest violin plays a song about ___.
The fortune cookie said, "Beware of ___."
The escape room was easy, except for ___.
The parade was going well until someone released ___.
The big game show prize behind door number three is ___.
The astronaut's only complaint about space was ___.
The elevator music has been replaced with ___.
The secret to staying young is ___.
The school play this year is a musical about ___.
The hotel had a pool, a gym and ___.
The bus driver has one rule: absolutely no ___.
If I were invisible, I would spend all day ___.
The family photo was ruined by ___.
I'm writing a strongly worded letter about ___.
The penguins have formed a committee to discuss ___.
The new playground has swings, a slide and ___.
On the eighth day of vacation, we finally ran out of ___.
Dinosaurs disappeared because of ___.
The talent show ended early because of ___.
There's a perfectly good reason I'm covered in ___.
A balanced breakfast includes toast, juice and ___.
My imaginary friend is afraid of ___.
The lost and found has 40 mittens and ___.
This just in: local goose arrested for ___.
The haircut was supposed to look like a movie star. It looks like ___.
If you listen closely, you can hear ___.
The sandcastle contest was won by ___.
I trained for months, and I'm finally ready for ___.
The baby's first words were about ___.
Grandpa's stories always end with ___.
The best present I ever got was ___.
The self-driving car stopped because it saw ___.
Please keep your hands inside the ride and away from ___.
The detective looked around the room and whispered, "This is the work of ___."
The sign at the beach says: No running, no diving, no ___.
Roses are red, violets are blue, I got you ___.
First came the thunder. Then came ___.
The chef's special tonight is ___ served on a bed of ___.
I traded ___ for ___ and I regret nothing.
In a surprise ending, ___ turned out to be ___ in a trench coat.
Step one: ___. Step two: ___. Step three: run.
The movie was about ___ falling in a puddle with ___.
You bring ___ and I'll bring ___. It'll be a party.
Half the family wants ___. The other half wants ___.
The scariest thing in the ocean isn't sharks. It's ___ holding ___.
My two favorite smells are ___ and ___.
The new superhero has the strength of ___ and the speed of ___.
Tonight on the cooking show: how to turn ___ into ___.
I love ___.
I blame ___.
Who invited ___?
Beware of ___.
Help! It's ___!
Never trust ___.
I smell ___.
More ___, please.
What's for dinner?
What's in the box?
What's under the bed?
My hero: ___.
Next stop: ___!
Today is ruined because of ___.
What makes Grandpa giggle?
Not ___ again!
I dreamed about ___.
Free ___ with every haircut!
The answer is always ___.
No more ___ before bed.
What does the moon smell like?
Everybody loves ___.
One word: ___.
First ___, then ___.
`);

export const ANSWERS_G = lines(`
a suspiciously warm banana
one single wet sock
a llama in roller skates
400 rubber ducks
yodeling in the bathtub
a squirrel with a business plan
someone else's sandwich
a sneeze that lasted all afternoon
gravy
a very judgmental owl
a trampoline full of pudding
Grandpa's dance moves
a hamster driving a tiny bus
the world's loudest burp
an extremely polite bear
cheese that whispers
falling asleep in the mashed potatoes
a mustache made of spaghetti
three raccoons in a trench coat
an unstoppable case of the giggles
a goose with a grudge
the last slice of pizza
a haunted toaster
running in slow motion for no reason
a bucket of lukewarm soup
socks with sandals
a unicorn who is bad at math
glitter that will never come off
a penguin who thinks he's the boss
an accordion solo
tripping over absolutely nothing
a potato that looks like the president of the PTA
a surprise tuba
forgetting why you walked into the room
a very small horse in a very big hat
a pickle the size of a canoe
crying over a cartoon fish
a jar of mystery buttons
a snail who is late for work
moonwalking through the grocery store
a peanut butter handshake
twelve angry chickens
the smell of an old lunchbox
a cow on the roof
a nap that got out of hand
clapping when the airplane lands
an octopus giving eight high fives
a slice of cake with a bite already gone
an emergency conga line
a frog in a tuxedo
whatever is living in the back of the fridge
a jellyfish jam session
Dad's emergency pants
a parrot who only tells secrets
a grocery cart with one bad wheel
licking the window
a marching band in the hallway
a taco with trust issues
naming every single ant
a blanket fort with a mortgage
the sound of someone chewing cereal
a cactus that wants a hug
a volcano made of ketchup
underwear on the outside
a walrus at the dentist
a belly flop heard around the world
invisible homework
a sock puppet with strong opinions
soup you can wear
a moose stuck in a revolving door
putting googly eyes on everything
a secret tunnel to the snack cupboard
a ninja who is afraid of the dark
an egg balanced on a nose
a broken kazoo
singing the wrong words very confidently
one enormous meatball
a polar bear in a sauna
a skunk with a perfume shop
the neighbor's inflatable flamingo
a sandwich with too many corners
a cloud shaped like a foot
an army of garden gnomes
stepping on a building block in the dark
a pirate who gets seasick
burnt popcorn
a snowball saved in the freezer since last winter
a llama drama
waving back at someone who wasn't waving at you
a duck with a briefcase
a wizard's laundry
a ghost who just wants to chat
a giant hamster wheel for grown-ups
a robot that only makes toast
an alligator in a bow tie
the hiccups
a kangaroo with too many pockets
three hours of knock-knock jokes
a bathtub full of gummy worms
a dramatic slow clap
a crab with a tiny crown
a turtle on a skateboard
Grandma's secret karate skills
moldy cheese with a name tag
a dolphin who won't stop bragging
a banana peel, right where you'd expect it
a sloth in a hurry
an itch you can't reach
one extremely long noodle
a hot dog eating contest with actual dogs
a chicken who knows the truth
doing the splits by accident
a camel in an elevator
a pillow fight that went to court
three wishes, all of them for soup
an ostrich playing hide and seek
a tiny violin and an even tinier violinist
pretending to know the answer
a treasure map drawn on a napkin
a whale of a time
wearing a colander as a helmet
a chair that makes rude noises
the world's worst haircut
a zebra in polka dots
a beaver with a toolbelt
warm lemonade from a stranger's boot
a unibrow drawn on with marker
a bowl of alphabet soup that spells HELP
an unexpected cartwheel
a caterpillar with forty tiny shoes
a clown car full of real estate agents
talking to the houseplants
a goat who ate the instructions
a flying carpet with no brakes
losing a staring contest to a fish
an ice cream cone that fell in the sand
the squeaky stair
a dinosaur with very short arms and very big dreams
a burrito the size of a baby
a librarian who shouts
burping the alphabet
a sheep who can't fall asleep
a spider doing its best
a broccoli costume
a hedgehog in a balloon shop
a stack of pancakes taller than you
a mole with excellent eyesight
an elephant on tiptoes
wearing pajamas to a wedding
a dramatic reading of the cereal box
a bagpipe alarm clock
a crocodile who flosses
bubble wrap
the cat's five-year plan
a bee with a tiny suitcase
a mysterious puddle
a rooster with no sense of time
someone's retainer
a lifetime of coupons
a monkey with the TV remote
a melted snowman
a hippo in a tutu
an unreasonable amount of mayonnaise
a pigeon with a map
yelling "ta-da!" after everything
a bowling ball full of bees
a race between two very slow turtles
a hug that lasted way too long
an onion ring as an engagement ring
the wrong Kevin
a koala with a clipboard
an avalanche of laundry
putting the milk in the cupboard and the cereal in the fridge
a scarecrow who is scared of crows
a doughnut with no hole
a mailman being chased by a chihuahua
a couch made of bread
a selfie with a seagull
a pet rock that ran away
a magic carpet that needs vacuuming
sword fighting with baguettes
a mermaid who can't swim
the longest fart in recorded history
a flock of confused tourists
a bunny with a motorcycle
a haunted bouncy castle
jam hands
a mammoth in the living room
a wig that belongs to nobody
running from a very slow tortoise
an anteater at a picnic
a fish with a driver's license
leftover birthday cake for breakfast
a rubber chicken
an extremely tiny umbrella
a snake who gives terrible hugs
one brave little pea
an itchy sweater from Aunt Somebody
a troll who only wants compliments
a raccoon washing the dishes
the lunch lady's secret identity
a yeti with a sunburn
beans, just beans
a boat with a small hole in it
a gorilla at a tea party
a joke only the dog understood
a lobster playing the maracas
a giant pair of underpants used as a sail
a mountain of unmatched socks
a very fancy worm
an apology from a cat
a shark with a wobbly tooth
a hat full of oatmeal
an echo that talks back
a rhinoceros on a diet
a toddler with a megaphone
a runaway shopping cart
a cricket orchestra
half a crayon
juggling eggs indoors
a door marked "Definitely Not Snacks"
a sleepwalking giraffe
eating a lemon without making a face
a vegetable with a face
the last clean spoon
a kite stuck in the same tree as last year
an armadillo named Susan
wind in the wrong direction
a disco ball in the bathroom
a tap-dancing centipede
an escalator to nowhere
a sneaky second dinner
a dog who thinks he's a cat
a pumpkin that nobody carved
wearing a cape on a Tuesday
a stampede of kittens
a baby with a deep voice
a waterslide into the kitchen
a leaf blower full of confetti
a mummy running out of toilet paper
an empty box that everyone wants to play with
a hotel for lost gloves
the floor being lava
a garden hose with a mind of its own
a lawn mower race
a ferret in a sleeve
staring into the fridge and hoping
an angry swan
a barbershop quartet of frogs
an invisible fence for grandparents
a cheese grater in the sock drawer
two left shoes
a very sweaty snowman
a piano falling down the stairs in tune
too many cooks
a watermelon with a secret
a crumb trail leading straight to you
a tornado of tissue paper
cartoon-style tiptoeing
a seal who claps at everything
a surprise quiz about otters
a banjo at bedtime
a snorkel in the soup
an owl who hoots at the wrong time
a tooth in a jar
a badger with a badge
a cardboard box spaceship
the smell of feet
a lemonade stand with a dress code
a mole hill made into a mountain
a stolen traffic cone
hopping everywhere for a whole week
a slightly haunted sandwich
a sticker that says "Good Effort"
an extremely long goodbye
a karaoke night for crows
a butterfly with a stomach full of people
an old boot with a fish in it
three blind mice and their optometrist
a porcupine looking for a hug
giving the dog a job interview
a bathtub on wheels
an invisible dog on a very visible leash
a wheelbarrow of marshmallows
a monster with a night light
a chipmunk with both cheeks full
a perfectly timed sneeze
being chased by a balloon
an unfinished game of hopscotch
a slippery trophy
a dance battle with a mop
one hundred tiny hats
a scooter with a horn that moos
a submarine sandwich that is also a submarine
a very lost camel
an overconfident hamster
a talking pumpkin with bad advice
an unexplained trombone
a bowl of cold spaghetti in the dark
trying to fold a fitted sheet
an entire watermelon, swallowed whole
a tiny door in the wall
a balloon animal that is hard to identify
a grumpy cupcake
homemade rocket shoes
a beard of bees
a chocolate teapot
an army crawl to the cookie jar
a hula hoop stuck on a horse
a family of ducks crossing the road very slowly
a fire-breathing gerbil
pants
soup
burps
beans on toast
Mondays
wigs
moist socks
sausages
spatulas
more cheese
a big stick
lint
the floor
armpits
kale
goats
turnips
bad breath
my left foot
Dad
Mom's phone voice
Grandpa
naps
cabbage
sand everywhere
drool
earwax
toe jam
belly buttons
a wedgie
tickling
gerbils
a loud turkey
meatloaf
puddles
nostrils
elbows
a mullet
snacks
tuna
stinky cheese
kazoos
warm milk
a cowboy hat
clowns
mud
a sad balloon
eyebrows
pigeons
slippers
extra pickles
bubbles
a yodel
chaos
screaming
vegetables
too much glue
a gong
oatmeal
pudding
one bean
slime
glitter
pajama day
bagpipes
an old potato
a tiny hat
noodles
snoring
a moose
wet bread
nonsense
broccoli
homework
the dog
the cat
lasagna
boogers
dentures
a plunger
sweatpants
a unicycle
interpretive dance
jazz hands
karate
rude geese
squirrels
feet
hairy toes
a fake mustache
mystery meat
expired yogurt
raisins
ointment
a good cry
toilet paper
a leaf blower
spiders
bath time
bedtime
nothing at all
sock puppets
magic beans
a sandwich
a second sandwich
the potty
leftovers
seagulls
a hot potato
ham
free samples
being short
bald eagles
a bald spot
dust bunnies
wiggling
a crumb
fancy cheese
a trombone
bubble gum
mayonnaise
tube socks
butterflies
an egg
two eggs
a dozen hamsters
sprinkles
a sneeze
hot soup
cold soup
sticky fingers
ear hair
nose hair
a llama
the moon
a crumpet
cheese puffs
diapers
prune juice
wobbling
a raw onion
a bucket
a better bucket
corn
corn, again
my nemesis
revenge
quicksand
lava
unlimited breadsticks
a pinecone
marbles
gravel
squishy fruit
a mean parrot
cauliflower
waffles
backwards pants
hiccups
an opera singer
the claw machine
a potato
fish sticks
lunch
a llama's opinion
extreme napping
drama
dirty dishes
a long nap
someone's grandma
loud chewing
a very wet dog
the vacuum
bad karaoke
sideburns
a wild hamster
butter
a swamp
sprouts
flapping
baby carrots
frog legs
kittens
`);
