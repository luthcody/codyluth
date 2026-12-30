// Things to draw. One star is something a six-year-old can draw and guess; three stars
// takes some thought. Keep them family friendly, and easy to type on a phone.

export type Stars = 1 | 2 | 3;

const EASY = `apple, balloon, banana, bed, bee, bike, bird, boat, book, bridge, bus, butterfly, cake, candle, car,
carrot, cat, chair, cheese, cloud, cookie, cow, crown, cup, dog, door, duck, egg, elephant, eye, fish, flower,
fork, frog, ghost, giraffe, guitar, hand, hat, heart, house, ice cream, key, kite, ladder, lamp, leaf, lion,
moon, mouse, mushroom, nose, octopus, pants, pencil, pig, pizza, plane, rabbit, rain, rainbow, robot, rocket,
shark, sheep, shoe, snail, snake, snowman, sock, spider, spoon, star, sun, table, tent, train, tree, truck,
turtle, umbrella, whale, window, worm`;

const MEDIUM = `alarm clock, anchor, backpack, bathtub, beach, birthday, bowling, bunk bed, cactus, camera, campfire,
castle, chimney, compass, couch, cowboy, crab, dentist, dinosaur, dragon, drum, earring, fireworks, fishing,
flashlight, football, fridge, garden, glasses, hamburger, hammer, haircut, helicopter, hot dog, igloo, island,
jellyfish, kangaroo, ketchup, lawn mower, lighthouse, lipstick, mailbox, mermaid, microphone, mountain,
necklace, nest, pancake, parachute, peacock, penguin, piano, pirate, popcorn, pumpkin, puzzle, queen,
remote control, ring, sandwich, scarecrow, scissors, seesaw, skateboard, sled, snorkel, spaghetti, stairs,
suitcase, sunglasses, swing, taco, teapot, telescope, tooth, tornado, tractor, treasure, trumpet, unicorn,
vacuum, volcano, waffle, wagon, watch, waterfall, wheelchair, wizard, zipper`;

const HARD = `airport, allergy, babysitter, bad hair day, bedtime story, blanket fort, brain freeze, camping trip,
car wash, charades, cliffhanger, couch potato, crosswalk, daydream, detective, diving board, dog walker,
drive through, earthquake, elbow, family photo, family reunion, fast food, fire drill, first place, flat tire,
food fight, garage sale, goosebumps, gravity, group hug, haunted house, hide and seek, high five, hiccups,
hitchhiker, homework, honeymoon, jet lag, karaoke, late for school, leftovers, lemonade stand, lost tooth,
magic trick, midnight snack, movie night, nap time, nightmare, password, picnic, pillow fight, pizza delivery,
road trip, roller coaster, sandcastle, scavenger hunt, sleepover, snow day, sunburn, surprise party,
tooth fairy, traffic jam, treehouse, tug of war, video call, wake up call, water balloon, wedding, yard work`;

const list = (text: string) => text.split(',').map((word) => word.trim()).filter(Boolean);

export const WORDS: Record<Stars, string[]> = { 1: list(EASY), 2: list(MEDIUM), 3: list(HARD) };
